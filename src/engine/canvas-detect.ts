/**
 * Canvas 繪製站偵測：漫畫頁畫在 `<canvas>` 上時無法重組，只能降級。
 * 只量測尺寸，不讀取任何像素。
 */

export const CANVAS_MIN_WIDTH = 300
export const CANVAS_MIN_HEIGHT = 400
/** 單一 canvas 佔視窗面積的比例達此值即視為閱讀畫布。 */
export const CANVAS_VIEWPORT_RATIO = 0.4

export interface Viewport {
  width: number
  height: number
}

/** 版面尺寸優先；尚未排版（或測試環境）時退回 width／height 屬性。 */
function canvasSize(canvas: HTMLCanvasElement): { width: number; height: number } {
  const rect = canvas.getBoundingClientRect()
  if (rect.width > 0 && rect.height > 0) return { width: rect.width, height: rect.height }
  return { width: canvas.width, height: canvas.height }
}

function viewportOf(doc: Document): Viewport | null {
  const view = doc.defaultView
  if (!view || view.innerWidth <= 0 || view.innerHeight <= 0) return null
  return { width: view.innerWidth, height: view.innerHeight }
}

/**
 * 頁面中有 ≥ 2 個寬 ≥ 300px、高 ≥ 400px 的 canvas，或單一 canvas 佔視窗面積 ≥ 40%，
 * 且大圖候選 < 2 張時，視為 Canvas 渲染站。
 *
 * @param bigImageCount 大圖候選張數（`collectCandidates` 的結果），避免重複收集。
 * @param viewport 視窗尺寸；省略時取 `doc.defaultView`，取不到則不套用面積規則。
 */
export function isCanvasReader(
  doc: Document,
  bigImageCount: number,
  viewport: Viewport | null = viewportOf(doc),
): boolean {
  if (bigImageCount >= 2) return false

  const sizes = Array.from(doc.querySelectorAll('canvas'), canvasSize)
  const large = sizes.filter((s) => s.width >= CANVAS_MIN_WIDTH && s.height >= CANVAS_MIN_HEIGHT)
  if (large.length >= 2) return true

  if (!viewport) return false
  const viewportArea = viewport.width * viewport.height
  return sizes.some((s) => s.width * s.height >= viewportArea * CANVAS_VIEWPORT_RATIO)
}

/**
 * 頁面上符合閱讀畫布條件的 canvas（寬 ≥ 300px、高 ≥ 400px，或佔視窗面積 ≥ 40%），
 * 降級模式用來保留它們與其祖先元素。只量測尺寸，不讀取像素。
 */
export function readerCanvases(
  doc: Document,
  viewport: Viewport | null = viewportOf(doc),
): HTMLCanvasElement[] {
  const viewportArea = viewport ? viewport.width * viewport.height : Infinity
  return Array.from(doc.querySelectorAll('canvas')).filter((canvas) => {
    const s = canvasSize(canvas)
    return (
      (s.width >= CANVAS_MIN_WIDTH && s.height >= CANVAS_MIN_HEIGHT) ||
      s.width * s.height >= viewportArea * CANVAS_VIEWPORT_RATIO
    )
  })
}
