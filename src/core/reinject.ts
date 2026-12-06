/**
 * 換話後重新注入（背景腳本用，見 docs/design/001 第 1 節）。
 *
 * 內容腳本換話前送 `CHAPTER_SWITCH`：
 * - 已記住的網站（已記住且有網站權限）由註冊的內容腳本自行進入，不做事；
 * - 未記住的網站把 `{ tabId, origin, at }` 存進 `chrome.storage.session`
 *   （service worker 可能在跳轉期間被終止，不能只放記憶體），
 *   該分頁下一次 `status: 'complete'` 時移除紀錄並用與 Popup 相同的 `injectReader` 注入。
 * 超過 60 秒的紀錄直接丟棄；注入失敗（跨網域、activeTab 已收回）靜默放棄，使用者再點一次圖示即可。
 * 這不違反「不主動讀取網頁」：只在使用者點擊圖示啟動過、且由使用者觸發換話的同一分頁內延續。
 */

import { browser, type Browser } from 'wxt/browser'
import { injectReader, type InjectResult } from './inject'
import { isBackgroundRequest, type BackgroundResponseMap } from './messages'
import { hasSitePermission, siteOriginOf } from './permissions'
import { getSite } from './site-registry'

export const REINJECT_KEY = 'reinject'
/** 換話後等新頁面載入完成的上限（ms）；超過就不再重新注入。 */
export const REINJECT_TTL = 60_000

export interface ReinjectRecord {
  tabId: number
  /** 下一話的網站來源。 */
  origin: string
  /** 收到 `CHAPTER_SWITCH` 的時間（`Date.now()`）。 */
  at: number
}

/** 以分頁 id 為鍵。 */
type ReinjectRecords = Record<string, ReinjectRecord>

export interface ReinjectOptions {
  /** 測試用替換。 */
  inject?: (tabId: number) => Promise<InjectResult>
  now?: () => number
}

async function readRecords(): Promise<ReinjectRecords> {
  const result = await browser.storage.session.get(REINJECT_KEY)
  return (result[REINJECT_KEY] as ReinjectRecords | undefined) ?? {}
}

async function writeRecords(records: ReinjectRecords): Promise<void> {
  if (Object.keys(records).length === 0) await browser.storage.session.remove(REINJECT_KEY)
  else await browser.storage.session.set({ [REINJECT_KEY]: records })
}

let queue: Promise<unknown> = Promise.resolve()

/** 紀錄的讀改寫依序執行，避免 `CHAPTER_SWITCH` 與 `complete` 同時到達時互相覆蓋。 */
function serial<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task)
  queue = run.catch(() => {})
  return run
}

function isExpired(record: ReinjectRecord, now: number): boolean {
  const age = now - record.at
  return age < 0 || age > REINJECT_TTL
}

/** 註冊的內容腳本是否會自行進入：已記住且仍有網站權限（與 `syncContentScripts` 的條件相同）。 */
async function isRegistered(origin: string): Promise<boolean> {
  return (await getSite(origin))?.remembered === true && (await hasSitePermission(origin))
}

/** 收到 `CHAPTER_SWITCH`：未記住的網站登記這個分頁，回傳是否會重新注入。 */
export function handleChapterSwitch(
  tabId: number,
  url: string,
  { now = Date.now }: ReinjectOptions = {},
): Promise<BackgroundResponseMap['CHAPTER_SWITCH']> {
  return serial(async () => {
    const origin = siteOriginOf(url)
    const records = await readRecords()
    const at = now()
    for (const [key, record] of Object.entries(records)) {
      if (isExpired(record, at)) delete records[key]
    }
    const reinject = origin !== null && !(await isRegistered(origin))
    if (reinject) records[tabId] = { tabId, origin, at }
    else delete records[tabId]
    await writeRecords(records)
    return { reinject }
  })
}

/**
 * 分頁載入完成：有 60 秒內的紀錄就移除並注入，回傳是否注入成功。
 * `url` 可取得（activeTab 仍有效）且與紀錄的來源不同時不注入。
 */
export async function handleTabComplete(
  tabId: number,
  url: string | undefined,
  { inject = injectReader, now = Date.now }: ReinjectOptions = {},
): Promise<boolean> {
  const record = await serial(async () => {
    const records = await readRecords()
    const found = records[tabId]
    if (!found) return null
    delete records[tabId]
    await writeRecords(records)
    return found
  })
  if (!record || isExpired(record, now())) return false
  if (url !== undefined && siteOriginOf(url) !== record.origin) {
    console.info('[ComicFlow] 換話後已離開原網站，不重新注入')
    return false
  }
  const result = await inject(tabId)
  if (!result.ok)
    console.info(`[ComicFlow] 換話後重新注入失敗（${result.reason}），等待使用者再次點擊`)
  return result.ok
}

/** 分頁關閉時移除紀錄。 */
export function handleTabRemoved(tabId: number): Promise<void> {
  return serial(async () => {
    const records = await readRecords()
    if (!(tabId in records)) return
    delete records[tabId]
    await writeRecords(records)
  })
}

/** 在背景腳本頂層呼叫：接上 `CHAPTER_SWITCH`、`tabs.onUpdated`、`tabs.onRemoved`。回傳取消函式。 */
export function listenReinject(options: ReinjectOptions = {}): () => void {
  const onMessage = (
    msg: unknown,
    sender: Browser.runtime.MessageSender,
    sendResponse: (response: unknown) => void,
  ): true | undefined => {
    if (!isBackgroundRequest(msg)) return undefined
    const tabId = sender.tab?.id
    if (tabId === undefined) {
      sendResponse({ reinject: false } satisfies BackgroundResponseMap['CHAPTER_SWITCH'])
      return true
    }
    handleChapterSwitch(tabId, msg.url, options).then(sendResponse, (error: unknown) => {
      console.error('[ComicFlow] 登記換話失敗', error)
      sendResponse({ reinject: false } satisfies BackgroundResponseMap['CHAPTER_SWITCH'])
    })
    // 回傳 true 讓 Chrome 保留回應通道等非同步處理完成。
    return true
  }
  const onUpdated = (
    tabId: number,
    changeInfo: Browser.tabs.OnUpdatedInfo,
    tab: Browser.tabs.Tab,
  ): void => {
    if (changeInfo.status !== 'complete') return
    handleTabComplete(tabId, tab.url, options).catch((error: unknown) =>
      console.error('[ComicFlow] 換話後重新注入失敗', error),
    )
  }
  const onRemoved = (tabId: number): void => {
    handleTabRemoved(tabId).catch((error: unknown) =>
      console.error('[ComicFlow] 移除換話紀錄失敗', error),
    )
  }
  browser.runtime.onMessage.addListener(onMessage)
  browser.tabs.onUpdated.addListener(onUpdated)
  browser.tabs.onRemoved.addListener(onRemoved)
  return () => {
    browser.runtime.onMessage.removeListener(onMessage)
    browser.tabs.onUpdated.removeListener(onUpdated)
    browser.tabs.onRemoved.removeListener(onRemoved)
  }
}
