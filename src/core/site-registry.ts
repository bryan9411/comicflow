import { browser, type Browser } from 'wxt/browser'
import {
  hasSitePermission,
  originPattern,
  removeSitePermission,
  requestSitePermission,
} from './permissions'
import type { SiteRule } from './types'

export interface SiteRecord {
  remembered: boolean
  /** 記住網站的時間；只存了自訂規則、從未記住時為 0。 */
  rememberedAt: number
  /** 「指給我看」產生的自訂規則。 */
  rule?: SiteRule
}

export type SiteRecords = Record<string, SiteRecord>

export const SITES_KEY = 'sites'
export const READER_SCRIPT_ID = 'comicflow-reader'
export const READER_SCRIPT_FILE = '/content-scripts/reader.js'

async function readSites(): Promise<SiteRecords> {
  const result = await browser.storage.local.get(SITES_KEY)
  return (result[SITES_KEY] as SiteRecords | undefined) ?? {}
}

async function writeSites(sites: SiteRecords): Promise<void> {
  await browser.storage.local.set({ [SITES_KEY]: sites })
}

export async function getSite(origin: string): Promise<SiteRecord | undefined> {
  const sites = await readSites()
  return sites[origin]
}

export async function rememberSite(origin: string, now: number = Date.now()): Promise<void> {
  const sites = await readSites()
  sites[origin] = { ...sites[origin], remembered: true, rememberedAt: now }
  await writeSites(sites)
}

/** 保留紀錄（含自訂規則），只把 remembered 設為 false。 */
export async function forgetSite(origin: string): Promise<void> {
  const sites = await readSites()
  const site = sites[origin]
  if (!site) return
  sites[origin] = { ...site, remembered: false }
  await writeSites(sites)
}

/** 儲存網站的自訂規則；不影響是否記住該網站。 */
export async function saveRule(origin: string, rule: SiteRule): Promise<void> {
  const sites = await readSites()
  sites[origin] = { remembered: false, rememberedAt: 0, ...sites[origin], rule }
  await writeSites(sites)
}

export async function clearRule(origin: string): Promise<void> {
  const sites = await readSites()
  const site = sites[origin]
  if (!site?.rule) return
  delete site.rule
  await writeSites(sites)
}

export async function getRule(origin: string): Promise<SiteRule | undefined> {
  return (await getSite(origin))?.rule
}

export async function listRememberedSites(): Promise<string[]> {
  const sites = await readSites()
  return Object.entries(sites)
    .filter(([, site]) => site.remembered)
    .map(([origin]) => origin)
}

/** 把多個網站一次設為未記住（保留紀錄與自訂規則）。 */
async function forgetSites(origins: string[]): Promise<void> {
  if (origins.length === 0) return
  const sites = await readSites()
  for (const origin of origins) {
    const site = sites[origin]
    if (site) sites[origin] = { ...site, remembered: false }
  }
  await writeSites(sites)
}

/**
 * 以實際權限為準讀出是否記住此網站：`remembered: true` 但沒有網站權限
 * （例如權限對話框期間 Popup 被關閉、或使用者從 Chrome 設定移除）時修正為未記住。
 */
export async function readRemembered(origin: string): Promise<boolean> {
  const site = await getSite(origin)
  if (!site?.remembered) return false
  if (await hasSitePermission(origin)) return true
  await forgetSite(origin)
  return false
}

export interface RememberResult {
  /** 操作後的實際狀態（與網站權限一致）。 */
  remembered: boolean
  /** `denied`：未取得網站權限；`remove-failed`：網站權限移除失敗。 */
  error?: 'denied' | 'remove-failed'
}

/**
 * 記住此網站。必須在點擊事件中同步呼叫：權限請求在任何 await 之前發出，
 * 紀錄同時先寫入 `remembered: true`——Popup 若在對話框期間被關閉，
 * 背景腳本仍能在 `permissions.onAdded` 時依紀錄註冊內容腳本。
 */
export function rememberSiteWithPermission(
  origin: string,
  now: number = Date.now(),
): Promise<RememberResult> {
  const request = requestSitePermission(origin)
  const written = rememberSite(origin, now)
  return (async () => {
    await written
    let granted = false
    try {
      granted = await request
    } catch (error) {
      console.error('[ComicFlow] 請求網站權限失敗', error)
    }
    if (granted) return { remembered: true }
    await forgetSite(origin)
    return { remembered: false, error: 'denied' }
  })()
}

/**
 * 不再記住此網站：先移除網站權限再更新紀錄。權限移除失敗時，
 * 紀錄維持與實際權限一致（權限還在就仍是記住）。自訂規則不在這裡清除。
 */
export async function forgetSiteWithPermission(origin: string): Promise<RememberResult> {
  try {
    await removeSitePermission(origin)
  } catch (error) {
    console.error('[ComicFlow] 移除網站權限失敗', error)
  }
  if (await hasSitePermission(origin)) {
    if (!(await getSite(origin))?.remembered) await rememberSite(origin)
    return { remembered: true, error: 'remove-failed' }
  }
  await forgetSite(origin)
  return { remembered: false }
}

async function applyContentScripts(reconcile: boolean): Promise<void> {
  const origins = await listRememberedSites()
  const granted: string[] = []
  const stale: string[] = []
  for (const origin of origins) {
    if (await hasSitePermission(origin)) granted.push(origin)
    else stale.push(origin)
  }
  if (reconcile) await forgetSites(stale)
  const matches = [...new Set(granted.map(originPattern))]

  const existing = await browser.scripting.getRegisteredContentScripts({
    ids: [READER_SCRIPT_ID],
  })

  if (matches.length === 0) {
    if (existing.length > 0) {
      await browser.scripting.unregisterContentScripts({ ids: [READER_SCRIPT_ID] })
    }
    return
  }

  const script: Browser.scripting.RegisteredContentScript = {
    id: READER_SCRIPT_ID,
    js: [READER_SCRIPT_FILE],
    matches,
    runAt: 'document_idle',
    persistAcrossSessions: true,
  }
  if (existing.length > 0) {
    await browser.scripting.updateContentScripts([script])
  } else {
    await browser.scripting.registerContentScripts([script])
  }
}

let syncQueue: Promise<void> = Promise.resolve()

export interface SyncOptions {
  /**
   * 同時把「已記住但沒有權限」的紀錄修正為未記住。只在不可能有權限對話框
   * 進行中的時機使用（安裝、啟動、權限被移除）；紀錄變更與權限新增時不修正，
   * 否則會把 Popup 先寫入、正在等對話框的 `remembered: true` 清掉。
   */
  reconcile?: boolean
}

/**
 * 依「已記住且仍有權限」的網站來源註冊、更新或移除閱讀器內容腳本。
 * 多個事件可能同時觸發，依序執行以免重複註冊同一個 id。
 */
export function syncContentScripts({ reconcile = false }: SyncOptions = {}): Promise<void> {
  const run = syncQueue.then(() => applyContentScripts(reconcile))
  syncQueue = run.catch((error: unknown) => {
    console.error('[ComicFlow] 同步內容腳本失敗', error)
  })
  return run
}
