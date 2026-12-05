import { browser, type Browser } from 'wxt/browser'
import { hasSitePermission, originPattern } from './permissions'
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

async function applyContentScripts(): Promise<void> {
  const origins = await listRememberedSites()
  const granted: string[] = []
  for (const origin of origins) {
    if (await hasSitePermission(origin)) granted.push(origin)
  }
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

/**
 * 依「已記住且仍有權限」的網站來源註冊、更新或移除閱讀器內容腳本。
 * 多個事件可能同時觸發，依序執行以免重複註冊同一個 id。
 */
export function syncContentScripts(): Promise<void> {
  const run = syncQueue.then(applyContentScripts)
  syncQueue = run.catch((error: unknown) => {
    console.error('[ComicFlow] 同步內容腳本失敗', error)
  })
  return run
}
