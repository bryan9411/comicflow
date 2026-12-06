/**
 * 節制型圖片預載佇列。
 *
 * 呼叫端以 `setWindow()` 傳入「目前頁之後」的圖片網址（依閱讀順序），佇列只預載前 `max` 張：
 * 以記憶體中的 `new Image()` 載入並解碼，交給瀏覽器的記憶體／HTTP 快取，
 * 不寫入 Cache Storage、IndexedDB 或 `chrome.storage`。
 *
 * - 同時進行的請求不會超過 `max`（視窗本身只有 `max` 張）。
 * - 移出視窗的進行中請求設 `img.src = ''` 取消；完成的圖片保留參考直到移出視窗才釋放。
 * - 載入成功時以 `onLoad` 回報自然尺寸（雙頁並排可提早知道哪些是跨頁寬圖）。
 */

export interface ImageSize {
  width: number
  height: number
}

export interface PreloadQueueOptions {
  /** 預載張數上限（`preloadCount`）。 */
  max: number
  /** 載入並解碼成功時回報自然尺寸。 */
  onLoad?: (src: string, size: ImageSize) => void
  /** 測試用替換：預設為記憶體中的 `new Image()`。 */
  createImage?: () => HTMLImageElement
}

export interface PreloadQueue {
  /** 換上新的預載視窗：目前頁之後的圖片網址，依閱讀順序；只取前 `max` 張。 */
  setWindow(urls: readonly string[]): void
  /** 變更預載張數上限，並依目前視窗增減預載。 */
  setMax(max: number): void
  /** 進行中的請求數。 */
  readonly pending: number
  /** 取消所有進行中的請求並釋放全部參考。 */
  destroy(): void
}

interface Entry {
  img: HTMLImageElement
  done: boolean
}

function normalizeMax(max: number): number {
  return Number.isFinite(max) ? Math.max(0, Math.trunc(max)) : 0
}

/** 等待圖片解碼；不支援 `decode()` 時改等 load／error 事件。 */
function settled(img: HTMLImageElement): Promise<void> {
  if (typeof img.decode === 'function') return img.decode()
  return new Promise((resolve, reject) => {
    img.addEventListener('load', () => resolve(), { once: true })
    img.addEventListener('error', () => reject(new Error('image error')), { once: true })
  })
}

export function createPreloadQueue({
  max,
  onLoad,
  createImage = () => new Image(),
}: PreloadQueueOptions): PreloadQueue {
  let limit = normalizeMax(max)
  let wanted: string[] = []
  const entries = new Map<string, Entry>()

  function release(src: string, entry: Entry): void {
    if (!entry.done) entry.img.src = '' // 取消進行中的請求
    entries.delete(src)
  }

  function start(src: string): void {
    const img = createImage()
    img.decoding = 'async'
    const entry: Entry = { img, done: false }
    entries.set(src, entry)
    img.src = src
    const finish = (ok: boolean) => {
      if (entries.get(src) !== entry) return // 已取消或已被新的請求取代
      entry.done = true
      if (ok && img.naturalWidth > 0 && img.naturalHeight > 0) {
        onLoad?.(src, { width: img.naturalWidth, height: img.naturalHeight })
      }
    }
    settled(img).then(
      () => finish(true),
      () => finish(false), // 失敗也算完成：留在視窗內不重試，交給頁面上的 <img> 自己載入
    )
  }

  function sync(): void {
    const inWindow = new Set(wanted.slice(0, limit))
    for (const [src, entry] of entries) {
      if (!inWindow.has(src)) release(src, entry)
    }
    for (const src of inWindow) {
      if (!entries.has(src)) start(src)
    }
  }

  return {
    setWindow(urls) {
      // 去除空網址與重複網址，保留閱讀順序
      wanted = [...new Set(urls.filter((url) => url.length > 0))]
      sync()
    },
    setMax(next) {
      const normalized = normalizeMax(next)
      if (normalized === limit) return
      limit = normalized
      sync()
    },
    get pending() {
      let count = 0
      for (const entry of entries.values()) if (!entry.done) count++
      return count
    },
    destroy() {
      wanted = []
      for (const [src, entry] of entries) release(src, entry)
    },
  }
}
