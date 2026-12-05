/**
 * 技術驗證探勘（1-2-03）：比較兩種下一話預取方式，跳轉後檢查是否命中瀏覽器快取，
 * 並檢查未記住網站在跳轉後 activeTab 授權是否還在。1-3-02 刪除。
 *
 * - A：插入 `<link rel="prefetch" href="下一話">`。
 * - B：`fetch(下一話, { credentials: 'include' })`，從 HTML 的打包腳本解出前 3 張圖網址後 `new Image()` 預載。
 *
 * 跨頁面的測試紀錄放在網站的 `sessionStorage`（分頁獨立、同源跳轉後仍在），報告後立即刪除。
 */
import { browser } from 'wxt/browser'
import { hasSitePermission } from '@/src/core/permissions'
import {
  redactUrl,
  resolveScriptHref,
  testImageLoad,
  type ImageLoadResult,
} from './manhuaren-probe'

export type PrefetchMethod = 'A' | 'B'

export const WATCH_REINJECT_MESSAGE = 'comicflow:spike:watch-reinject'
const MARKER_KEY = 'comicflow-spike-prefetch'
const PRELOAD_COUNT = 3
const NEXT_TEXT = /下一[话話章回]|next\s*(chapter|episode)?/i

interface PrefetchMarker {
  method: PrefetchMethod
  from: string
  to: string
  at: number
  /** B 預載過的圖片網址（未遮蔽，跳轉後與新頁面的 `newImgs` 比對）。 */
  preloaded: string[]
}

// ---------------------------------------------------------------------------
// 純函式：解開 `eval(function(p,a,c,k,e,d){…}('…',62,123,'…'.split('|'),0,{}))`

const PACKER_ARGS =
  /}\(\s*'((?:[^'\\]|\\.)*)'\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*'((?:[^'\\]|\\.)*)'\.split\(\s*'\|'\s*\)/

function unescapeJsString(s: string): string {
  return s.replace(/\\(.)/g, '$1')
}

/** 與打包腳本中的 `e(c)` 相同：以 radix 進位編碼，36 以上用 `String.fromCharCode(c + 29)`。 */
function encodeToken(c: number, radix: number): string {
  const head = c < radix ? '' : encodeToken(Math.floor(c / radix), radix)
  const rest = c % radix
  return head + (rest > 35 ? String.fromCharCode(rest + 29) : rest.toString(36))
}

/** 不執行 `eval`，只做字串替換，解出打包前的程式碼；找不到打包腳本時回傳 null。 */
export function unpackPacker(source: string): string | null {
  const match = PACKER_ARGS.exec(source)
  if (!match) return null
  const [, rawPayload = '', radixText = '0', countText = '0', rawWords = ''] = match
  const radix = Number(radixText)
  const count = Number(countText)
  const words = unescapeJsString(rawWords).split('|')
  const dict = new Map<string, string>()
  for (let c = 0; c < count; c++) {
    const token = encodeToken(c, radix)
    dict.set(token, words[c] || token)
  }
  return unescapeJsString(rawPayload).replace(/\b\w+\b/g, (token) => dict.get(token) ?? token)
}

/** 從章節 HTML 中解出 `newImgs` 圖片清單。 */
export function extractImageUrls(html: string): string[] {
  const code = unpackPacker(html)
  if (!code) return []
  const array = /newImgs\s*=\s*\[([^\]]*)\]/.exec(code)?.[1]
  if (array === undefined) return []
  return Array.from(array.matchAll(/'([^']*)'|"([^"]*)"/g), (m) => m[1] ?? m[2] ?? '').filter(
    Boolean,
  )
}

/** 漫畫人的「下一章」在 `.view-bottom-bar`；找不到時退回任何文字符合「下一話／Next」的連結。 */
export function findNextChapterUrl(doc: Document = document): string | null {
  const links = Array.from(doc.querySelectorAll('a'))
  const preferred = links.filter((a) => a.closest('.view-bottom-bar'))
  for (const a of [...preferred, ...links]) {
    if (!NEXT_TEXT.test(a.textContent ?? '') && !NEXT_TEXT.test(a.title)) continue
    const resolved = resolveScriptHref(a.getAttribute('href') ?? '', doc.baseURI)
    if (resolved) return resolved
  }
  return null
}

function samePage(a: string, b: string): boolean {
  const strip = (url: string) => url.replace(/#.*$/, '').replace(/\/$/, '')
  return strip(a) === strip(b)
}

// ---------------------------------------------------------------------------
// 內容腳本：預取、跳轉、抵達後報告

function readMarker(): PrefetchMarker | null {
  try {
    const raw = sessionStorage.getItem(MARKER_KEY)
    return raw ? (JSON.parse(raw) as PrefetchMarker) : null
  } catch {
    return null
  }
}

function prefetchWithLink(url: string): Promise<{ event: string; ms: number }> {
  const started = performance.now()
  return new Promise((resolve) => {
    const link = document.createElement('link')
    link.rel = 'prefetch'
    link.href = url
    link.setAttribute('data-comicflow', 'spike-prefetch')
    const done = (event: string) => resolve({ event, ms: Math.round(performance.now() - started) })
    link.onload = () => done('load')
    link.onerror = () => done('error')
    document.head.append(link)
  })
}

const REPORTED_HEADERS = ['cache-control', 'pragma', 'expires', 'last-modified', 'etag', 'vary']

async function prefetchWithFetch(url: string): Promise<{
  status: number
  ms: number
  bytes: number
  headers: Record<string, string | null>
  imageCount: number
  preloaded: string[]
  imageLoad: ImageLoadResult[]
}> {
  const started = performance.now()
  const response = await fetch(url, { credentials: 'include' })
  const html = await response.text()
  const ms = Math.round(performance.now() - started)
  const headers: Record<string, string | null> = {}
  for (const name of REPORTED_HEADERS) headers[name] = response.headers.get(name)

  const urls = extractImageUrls(html)
  const preloaded = urls.slice(0, PRELOAD_COUNT)
  const imageLoad = await Promise.all(preloaded.map((u) => testImageLoad(u)))
  return {
    status: response.status,
    ms,
    bytes: html.length,
    headers,
    imageCount: urls.length,
    preloaded,
    imageLoad,
  }
}

/** Console 指令 `__comicflowSpike.prefetch('A' | 'B', 網址?)`。 */
export async function prefetchNext(method: PrefetchMethod, url?: string): Promise<void> {
  const to = url ?? findNextChapterUrl()
  if (!to) {
    console.warn('[ComicFlow spike] 找不到下一話連結，請改用 prefetch(方式, 網址)')
    return
  }
  if (/-end\/?$/.test(new URL(to).pathname)) {
    console.warn(`[ComicFlow spike] 下一話是「已完结」頁（${to}），這一話是最新一話`)
  }

  let result: unknown
  let preloaded: string[] = []
  if (method === 'A') {
    result = await prefetchWithLink(to)
  } else {
    const fetched = await prefetchWithFetch(to)
    preloaded = fetched.preloaded
    result = { ...fetched, preloaded: fetched.preloaded.map(redactUrl) }
  }

  const marker: PrefetchMarker = { method, from: location.href, to, at: Date.now(), preloaded }
  sessionStorage.setItem(MARKER_KEY, JSON.stringify(marker))
  console.info(
    `[ComicFlow spike] 1-2-03 prefetch ${method} → ${to}\n` +
      JSON.stringify(result, null, 2) +
      '\n接著執行 __comicflowSpike.go()',
  )
}

/** Console 指令 `__comicflowSpike.go(網址?)`：請背景腳本留意跳轉後能否注入，再用 `location.assign` 跳轉。 */
export async function goNext(url?: string): Promise<void> {
  const to = url ?? readMarker()?.to ?? findNextChapterUrl()
  if (!to) {
    console.warn('[ComicFlow spike] 找不到下一話連結，請改用 go(網址)')
    return
  }
  await browser.runtime.sendMessage({ type: WATCH_REINJECT_MESSAGE, from: location.href })
  location.assign(to)
}

function pickTiming(entry: PerformanceResourceTiming | undefined) {
  if (!entry) return null
  return {
    transferSize: entry.transferSize,
    encodedBodySize: entry.encodedBodySize,
    decodedBodySize: entry.decodedBodySize,
    deliveryType: (entry as PerformanceResourceTiming & { deliveryType?: string }).deliveryType,
    duration: Math.round(entry.duration),
  }
}

/**
 * 內容腳本載入時呼叫：若這一頁是預取後跳轉過來的，印出文件與圖片的載入時間資訊。
 * `pageImageUrls` 是主世界讀到的 `newImgs`，用來檢查預載的網址（含 `key=`）與實際網址是否相同。
 */
export function reportArrival(pageImageUrls: string[]): void {
  const marker = readMarker()
  if (!marker || !samePage(marker.to, location.href)) return
  sessionStorage.removeItem(MARKER_KEY)

  const nav = performance.getEntriesByType('navigation')[0] as
    PerformanceNavigationTiming | undefined
  const preloaded = marker.preloaded.map((url, index) => ({
    url: redactUrl(url),
    sameAsPage: pageImageUrls[index] === url,
    timing: pickTiming(
      performance.getEntriesByName(url, 'resource')[0] as PerformanceResourceTiming | undefined,
    ),
  }))
  const report = {
    method: marker.method,
    from: marker.from,
    to: location.href,
    secondsSincePrefetch: Math.round((Date.now() - marker.at) / 1000),
    // transferSize 為 0 且 decodedBodySize 大於 0 代表文件來自快取；deliveryType 為 'cache' 也是。
    document: nav ? { type: nav.type, ...pickTiming(nav) } : null,
    firstPageImages: pageImageUrls.slice(0, PRELOAD_COUNT).map((url) => ({
      url: redactUrl(url),
      // 跨網域圖片沒有 Timing-Allow-Origin 時大小都是 0，請以 Network 面板的 Size 欄為準。
      timing: pickTiming(
        performance.getEntriesByName(url, 'resource')[0] as PerformanceResourceTiming | undefined,
      ),
    })),
    preloaded,
  }
  console.info('[ComicFlow spike] 1-2-03 arrival\n' + JSON.stringify(report, null, 2))
}

// ---------------------------------------------------------------------------
// 背景腳本：跳轉後嘗試注入，檢查 activeTab 授權是否被收回

const watchedTabs = new Map<number, string>()

function logInPage(from: string, remembered: boolean): string {
  console.info(
    `[ComicFlow spike] 1-2-03 背景腳本在跳轉後成功注入（${remembered ? '已記住網站，有網站權限' : '未記住網站，activeTab 仍有效'}）\nfrom ${from}\nto   ${location.href}`,
  )
  return location.href
}

/** 背景腳本呼叫。`go()` 前內容腳本登記分頁，該分頁下一次載入完成時試著注入一段只印 Console 的程式。 */
export function registerReinjectWatchHandler(): void {
  browser.runtime.onMessage.addListener((message: unknown, sender) => {
    const msg = message as { type?: string; from?: string } | null
    if (msg?.type !== WATCH_REINJECT_MESSAGE || typeof msg.from !== 'string') return undefined
    const tabId = sender.tab?.id
    if (tabId === undefined) return undefined
    watchedTabs.set(tabId, msg.from)
    return Promise.resolve(true)
  })

  browser.tabs.onUpdated.addListener((tabId, changeInfo) => {
    const from = watchedTabs.get(tabId)
    if (from === undefined || changeInfo.status !== 'complete') return
    watchedTabs.delete(tabId)
    void (async () => {
      const remembered = await hasSitePermission(from).catch(() => false)
      try {
        const [injection] = await browser.scripting.executeScript({
          target: { tabId },
          func: logInPage,
          args: [from, remembered],
        })
        console.info('[ComicFlow spike] 1-2-03 跳轉後注入成功', {
          from,
          to: injection?.result,
          remembered,
        })
      } catch (error) {
        console.warn('[ComicFlow spike] 1-2-03 跳轉後注入失敗（activeTab 已收回）', {
          from,
          remembered,
          error: String(error),
        })
      }
    })()
  })
}
