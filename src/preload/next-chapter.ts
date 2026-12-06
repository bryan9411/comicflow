/**
 * 下一話資源預取（見 docs/design/001 第 3 節）。
 *
 * 讀到本話尾聲時（分頁模式進入最後 3 頁、條漫捲動進度 ≥ 80%）觸發一次：
 * 1. `fetch(nextUrl, { credentials: 'include' })` 取下一話 HTML，只為解析頁面清單；
 *    章節 HTML 不會被快取重用，所以**不**插入 `<link rel="prefetch">`。
 * 2. 預載前 `preloadCount` 張圖，只留在瀏覽器的 HTTP 快取：
 *    - 適配器宣告 `preloadReferrer: 'next-chapter'`：`fetch(圖, { mode: 'no-cors', referrer: nextUrl })`，
 *      回應是 opaque，不讀取內容、不自行儲存；
 *    - 其他：記憶體中的 `new Image()`。失敗就放棄，不重試、不改 Referer。
 *
 * 狀態 `idle → prefetching → ready | failed`；至少一張圖預載成功才是 `ready`。
 * `failed` 時仍保留 `url`，換話照常可用（只是不保證秒開）。
 * 下一話與目前頁不同源時不預取，維持 `idle`。
 */

import type { ChapterData, ReaderMode } from '@/src/core/types'

/** 預取狀態改變時，閱讀器在 `.cf-viewport` 發出的事件；`detail` 為 `NextChapterStatus`。 */
export const NEXT_CHAPTER_EVENT = 'nextchapterchange'

export type NextChapterState = 'idle' | 'prefetching' | 'ready' | 'failed'

export interface NextChapterStatus {
  url: string
  /** 下一話的話數，例如「第 353 話」；由適配器解析下一話 HTML 後取得。 */
  label?: string
  state: NextChapterState
}

/** 分頁模式：目前頁進入最後幾頁時開始預取。 */
export const PREFETCH_LAST_PAGES = 3
/** 條漫：視窗底端捲到整話的這個比例時開始預取。 */
export const PREFETCH_STRIP_PROGRESS = 0.8

export interface PrefetchTriggerInput {
  mode: ReaderMode
  /** 目前可見頁的索引。 */
  shown: readonly number[]
  total: number
  /** 條漫捲動進度：視窗底端在整話中的比例（0～1）。 */
  progress: number
}

/** 是否已讀到本話尾聲、該預取下一話。 */
export function shouldPrefetch({ mode, shown, total, progress }: PrefetchTriggerInput): boolean {
  if (total === 0) return false
  if (mode === 'strip') return progress >= PREFETCH_STRIP_PROGRESS
  if (shown.length === 0) return false
  return Math.max(...shown) >= total - PREFETCH_LAST_PAGES
}

/** 條漫捲動進度：視窗底端在捲動內容中的比例；內容不足一屏時為 1。 */
export function scrollProgress({
  scrollTop,
  clientHeight,
  scrollHeight,
}: Pick<HTMLElement, 'scrollTop' | 'clientHeight' | 'scrollHeight'>): number {
  if (scrollHeight <= 0) return 0
  return Math.min((scrollTop + clientHeight) / scrollHeight, 1)
}

export function isSameOrigin(a: string, b: string): boolean {
  try {
    return new URL(a).origin === new URL(b).origin
  } catch {
    return false
  }
}

export interface PreloadImageOptions {
  /** 帶這個同源網址當 Referer，以 `fetch(no-cors)` 預載（只限宣告 `preloadReferrer` 的適配器）。 */
  referrer?: string
  signal?: AbortSignal
  /** 測試用替換。 */
  fetch?: typeof fetch
  createImage?: () => HTMLImageElement
}

/** 預載一張圖，只留在瀏覽器 HTTP 快取；成功回傳 true，失敗回傳 false（不重試）。 */
export async function preloadImage(
  url: string,
  options: PreloadImageOptions = {},
): Promise<boolean> {
  const { referrer, signal, fetch: fetchFn = fetch, createImage = () => new Image() } = options
  if (referrer) {
    try {
      // opaque 回應：不讀取內容、不自行儲存
      await fetchFn(url, { mode: 'no-cors', referrer, signal })
      return true
    } catch {
      return false
    }
  }
  const img = createImage()
  img.decoding = 'async'
  const onAbort = () => {
    img.src = '' // 取消進行中的請求
  }
  signal?.addEventListener('abort', onAbort, { once: true })
  img.src = url
  try {
    await img.decode()
    return !signal?.aborted
  } catch {
    return false
  } finally {
    signal?.removeEventListener('abort', onAbort)
  }
}

export type ParseChapterHtml = (
  html: string,
  url: URL,
) => Promise<Pick<ChapterData, 'pages' | 'nextUrl' | 'chapterLabel'> | null>

export interface NextChapterOptions {
  /** 目前頁網址；下一話必須與它同源才預取。 */
  currentUrl: string
  nextUrl?: string
  /** 從下一話 HTML 解出頁面清單（適配器的 `parseChapterHtml`，沒有時用通用引擎）。 */
  parse: ParseChapterHtml
  preloadReferrer?: 'next-chapter'
  onChange?: (status: NextChapterStatus) => void
  /** 測試用替換。 */
  fetch?: typeof fetch
  preloadImage?: typeof preloadImage
}

export interface NextChapterPrefetcher {
  /** 沒有下一話時為 null。 */
  readonly status: NextChapterStatus | null
  /** 開始預取並預載前 `count` 張圖；每話只會執行一次，之後的呼叫不做事。 */
  prefetch(count: number): void
  /** 中止進行中的請求，之後不再回報狀態。 */
  destroy(): void
}

export function createNextChapterPrefetcher({
  currentUrl,
  nextUrl,
  parse,
  preloadReferrer,
  onChange,
  fetch: fetchFn = (...args) => fetch(...args),
  preloadImage: preload = preloadImage,
}: NextChapterOptions): NextChapterPrefetcher {
  let status: NextChapterStatus | null = nextUrl ? { url: nextUrl, state: 'idle' } : null
  let started = false
  const abort = new AbortController()

  function set(next: Partial<NextChapterStatus>): void {
    if (!status || abort.signal.aborted) return
    status = { ...status, ...next }
    onChange?.(status)
  }

  async function run(url: string, count: number): Promise<void> {
    set({ state: 'prefetching' })
    const response = await fetchFn(url, { credentials: 'include', signal: abort.signal })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const html = await response.text()
    const chapter = await parse(html, new URL(url))
    const urls = (chapter?.pages ?? []).slice(0, count).map((page) => page.src)
    if (chapter?.chapterLabel) set({ label: chapter.chapterLabel })
    if (urls.length === 0) {
      set({ state: 'failed' })
      return
    }
    const referrer = preloadReferrer === 'next-chapter' ? url : undefined
    const results = await Promise.all(
      urls.map((src) => preload(src, { ...(referrer && { referrer }), signal: abort.signal })),
    )
    set({ state: results.some(Boolean) ? 'ready' : 'failed' })
  }

  return {
    get status() {
      return status
    },
    prefetch(count) {
      if (started || !status || abort.signal.aborted) return
      started = true
      if (!isSameOrigin(status.url, currentUrl)) return
      run(status.url, Math.max(1, Math.trunc(count))).catch((error: unknown) => {
        if (abort.signal.aborted) return
        console.info('[ComicFlow] 預取下一話失敗', error)
        set({ state: 'failed' })
      })
    },
    destroy() {
      abort.abort()
    },
  }
}
