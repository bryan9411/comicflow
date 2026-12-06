/**
 * 條漫的遠處頁面釋放：只讓視窗附近的頁面掛著 `src`，遠離視窗的頁面改回不帶 `src` 的 `<img>`，
 * 讓瀏覽器釋放解碼後的點陣圖記憶體；捲回來時重新設定 `src`，由瀏覽器 HTTP 快取直接命中。
 *
 * 釋放時保留佔位尺寸（`width`／`height` 屬性與行內 `aspect-ratio`），版面不跳動；
 * 尺寸未知（還沒載入完成、偵測時也沒有尺寸）的頁面不釋放，否則會縮回預設比例造成跳動。
 *
 * 單頁模式與雙頁並排由版面自己處理：DOM 中只保留目前組與前後各 1 組。
 */

/** 每話頁數不超過此數時不做釋放，避免短篇來回捲動時無謂的閃爍。 */
export const RELEASE_MIN_PAGES = 30

/** 視窗上下各延伸 3 個視窗高度：範圍內的頁面掛上 `src`，範圍外的釋放。 */
export const RELEASE_ROOT_MARGIN = '300% 0px'

export function shouldRelease(total: number): boolean {
  return total > RELEASE_MIN_PAGES
}

export interface ReleasablePage {
  /** 交給 IntersectionObserver 觀察的元素（頁面外框）。 */
  target: Element
  img: HTMLImageElement
  src: string
}

/**
 * 把圖片目前的尺寸固定成佔位：已有 `width`／`height` 屬性時直接沿用，
 * 否則用載入完成後的自然尺寸補上。回傳是否有可用的佔位尺寸。
 */
export function lockSize(img: HTMLImageElement): boolean {
  if (img.getAttribute('width') && img.getAttribute('height')) return true
  const { naturalWidth, naturalHeight } = img
  if (!(naturalWidth > 0 && naturalHeight > 0)) return false
  img.width = naturalWidth
  img.height = naturalHeight
  img.style.aspectRatio = `auto ${naturalWidth} / ${naturalHeight}`
  return true
}

/** 移除 `src`（會一併取消尚未完成的下載）；尺寸未知時不動，回傳是否已釋放。 */
export function releaseImage(img: HTMLImageElement): boolean {
  if (!img.hasAttribute('src')) return true
  if (!lockSize(img)) return false
  img.removeAttribute('src')
  return true
}

export function restoreImage(img: HTMLImageElement, src: string): void {
  if (!img.hasAttribute('src')) img.src = src
}

export interface ImageReleaser {
  destroy(): void
}

/**
 * 觀察頁面是否在視窗附近，進入範圍時掛上 `src`、離開時釋放。
 * 頁數未超過 `RELEASE_MIN_PAGES` 時不建立觀察器，所有頁面維持原狀。
 */
export function createImageReleaser(
  root: Element,
  pages: readonly ReleasablePage[],
): ImageReleaser {
  if (!shouldRelease(pages.length)) return { destroy() {} }

  const byTarget = new Map<Element, ReleasablePage>(pages.map((page) => [page.target, page]))
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const page = byTarget.get(entry.target)
        if (!page) continue
        if (entry.isIntersecting) restoreImage(page.img, page.src)
        else releaseImage(page.img)
      }
    },
    { root, rootMargin: RELEASE_ROOT_MARGIN },
  )
  for (const page of pages) observer.observe(page.target)

  return {
    destroy() {
      observer.disconnect()
      byTarget.clear()
    },
  }
}
