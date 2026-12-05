/**
 * Alt＋滾輪局部放大：倍率 1–4、每格 ×1.15，以游標位置為中心；放大時可按住滑鼠拖曳平移。
 * `Alt+0`、雙擊（以及控制器在翻頁、換版面時呼叫 `reset()`）還原為 1 倍。
 *
 * 縮放只用 `transform`，不改變版面寬高，翻頁計算不受影響。
 * 變形套在版面根元素（`.cf-viewport` 的直接子元素，提示條除外）的「子元素」上，
 * 根元素本身不變形並裁掉溢出：放大後的內容不會撐大捲動容器的捲動範圍。
 * 每個子元素依自己在根元素中的位移補償，合起來等同把整個根元素以同一個變換縮放。
 */

import { isEditableTarget } from './keyboard'

export const ZOOM_MIN = 1
export const ZOOM_MAX = 4
/** 每一格滾輪的倍率。 */
export const ZOOM_STEP = 1.15
/**
 * 一格滾輪約多少像素：macOS 的滑鼠一格約 40px、Windows 約 100px，都算一整格；
 * 觸控板的細碎捲動按比例換算成小於一格，才不會一滑就放到最大。
 */
export const WHEEL_NOTCH_PX = 40

/** 根元素座標中的變換：內容點 `p` 顯示在 `translate + scale * p`。 */
export interface ZoomState {
  scale: number
  x: number
  y: number
}

export interface Point {
  x: number
  y: number
}

/** 根元素未變形時的位置與尺寸（client 座標）。 */
export interface ZoomRect {
  left: number
  top: number
  width: number
  height: number
}

export const IDENTITY: ZoomState = { scale: 1, x: 0, y: 0 }

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max)

/** 讓放大後的內容始終蓋滿根元素：位移限制在 `[尺寸 × (1 − 倍率), 0]`。 */
function clampTranslate(scale: number, x: number, y: number, rect: ZoomRect): ZoomState {
  if (scale <= ZOOM_MIN) return IDENTITY
  return {
    scale,
    x: clamp(x, rect.width * (1 - scale), 0),
    y: clamp(y, rect.height * (1 - scale), 0),
  }
}

/**
 * 依滾輪捲動量（像素，向下為正＝縮小）計算新的縮放狀態，游標下的內容點保持不動。
 */
export function computeZoom(
  prev: ZoomState,
  deltaY: number,
  cursor: Point,
  rect: ZoomRect,
): ZoomState {
  const notches = clamp(-deltaY / WHEEL_NOTCH_PX, -1, 1)
  const scale = clamp(prev.scale * ZOOM_STEP ** notches, ZOOM_MIN, ZOOM_MAX)
  if (scale === prev.scale) return prev
  // 游標在根元素中的位置 p：新位移 t' 讓 (p − t) / s 這個內容點仍落在 p
  const px = cursor.x - rect.left
  const py = cursor.y - rect.top
  const ratio = scale / prev.scale
  return clampTranslate(scale, px - (px - prev.x) * ratio, py - (py - prev.y) * ratio, rect)
}

/** 拖曳平移 `(dx, dy)` 像素後的縮放狀態。 */
export function panZoom(prev: ZoomState, dx: number, dy: number, rect: ZoomRect): ZoomState {
  return clampTranslate(prev.scale, prev.x + dx, prev.y + dy, rect)
}

/** 把滾輪事件的捲動量換成像素。 */
export function wheelPixels(event: WheelEvent, pageHeight: number): number {
  switch (event.deltaMode) {
    case WheelEvent.DOM_DELTA_LINE:
      // 一般設定一格捲 3 行，換算成一整格
      return (event.deltaY * WHEEL_NOTCH_PX) / 3
    case WheelEvent.DOM_DELTA_PAGE:
      return event.deltaY * pageHeight
    default:
      return event.deltaY
  }
}

/** 版面根元素：`.cf-viewport` 的直接子元素，提示條除外。 */
const ROOT_SELECTOR = ':scope > :not(.cf-hint)'
/** 拖曳超過這個距離（px）才算平移，之後的 click 不交給版面翻頁。 */
const DRAG_THRESHOLD = 3

export interface Zoom {
  readonly state: ZoomState
  /** 還原為 1 倍。 */
  reset(): void
  /** 移除所有監聽並還原。 */
  destroy(): void
}

export function createZoom(viewport: HTMLElement): Zoom {
  const doc = viewport.ownerDocument
  const win = doc.defaultView
  let state = IDENTITY
  /** 目前套用變形的根元素（版面重建後會換成新的）。 */
  let root: HTMLElement | null = null
  let drag: { id: number; x: number; y: number; moved: boolean } | null = null

  function findRoot(): HTMLElement | null {
    return viewport.querySelector<HTMLElement>(ROOT_SELECTOR)
  }

  function rectOf(el: HTMLElement): ZoomRect {
    const { left, top, width, height } = el.getBoundingClientRect()
    return { left, top, width, height }
  }

  function clearTransforms(el: HTMLElement): void {
    for (const child of el.children) {
      if (!(child instanceof HTMLElement)) continue
      child.style.removeProperty('transform')
      child.style.removeProperty('transform-origin')
    }
  }

  /** 子元素在根元素中的位移（根元素未定位時兩者的 offsetParent 相同）。 */
  function offsetIn(child: HTMLElement, parent: HTMLElement): Point {
    if (child.offsetParent === parent) return { x: child.offsetLeft, y: child.offsetTop }
    return { x: child.offsetLeft - parent.offsetLeft, y: child.offsetTop - parent.offsetTop }
  }

  function render(): void {
    if (state.scale === ZOOM_MIN) {
      if (root) clearTransforms(root)
      root = null
      viewport.removeAttribute('data-cf-zoomed')
      return
    }
    const target = findRoot()
    if (root && root !== target) clearTransforms(root)
    root = target
    viewport.setAttribute('data-cf-zoomed', '')
    if (!root) return
    const { scale, x, y } = state
    for (const child of root.children) {
      if (!(child instanceof HTMLElement)) continue
      // 子元素座標 u 對應根元素座標 o + u：t + s(o + u) = o + [t + (s − 1)o] + s·u
      const o = offsetIn(child, root)
      child.style.transformOrigin = '0 0'
      child.style.transform = `translate(${x + (scale - 1) * o.x}px, ${y + (scale - 1) * o.y}px) scale(${scale})`
    }
  }

  function set(next: ZoomState): void {
    if (next === state) return
    state = next
    render()
  }

  function reset(): void {
    endDrag()
    set(IDENTITY)
  }

  /** 未變形的根元素位置：根元素本身不變形，直接量即可。 */
  function currentRect(): ZoomRect | null {
    const el = root ?? findRoot()
    return el ? rectOf(el) : null
  }

  function onWheel(event: WheelEvent): void {
    // 只攔 Alt＋滾輪；Ctrl／Cmd＋滾輪（含觸控板捏合）交還給瀏覽器縮放
    if (!event.altKey || event.ctrlKey || event.metaKey || event.deltaY === 0) return
    const rect = currentRect()
    if (!rect) return
    event.preventDefault()
    const delta = wheelPixels(event, viewport.clientHeight)
    set(computeZoom(state, delta, { x: event.clientX, y: event.clientY }, rect))
  }

  function endDrag(): void {
    if (!drag) return
    if (viewport.hasPointerCapture?.(drag.id)) viewport.releasePointerCapture(drag.id)
    drag = null
    viewport.removeAttribute('data-cf-panning')
  }

  function onPointerDown(event: PointerEvent): void {
    if (state.scale === ZOOM_MIN || event.button !== 0 || !event.isPrimary) return
    // 捲軸上的按下交給瀏覽器拖曳捲軸
    const box = viewport.getBoundingClientRect()
    if (event.clientX - box.left >= viewport.clientWidth) return
    event.preventDefault() // 不拖出圖片、不選取文字
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false }
    viewport.setPointerCapture?.(event.pointerId)
  }

  function onPointerMove(event: PointerEvent): void {
    if (!drag || event.pointerId !== drag.id) return
    const dx = event.clientX - drag.x
    const dy = event.clientY - drag.y
    if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return
    if (!drag.moved) viewport.setAttribute('data-cf-panning', '')
    drag.moved = true
    drag.x = event.clientX
    drag.y = event.clientY
    const rect = currentRect()
    if (rect) set(panZoom(state, dx, dy, rect))
  }

  function onPointerUp(event: PointerEvent): void {
    if (drag && event.pointerId === drag.id) endDrag()
  }

  /** 放大時點擊只用來拖曳，不交給版面翻頁（單頁／雙頁點左右半邊翻頁）。 */
  function onClick(event: MouseEvent): void {
    if (state.scale === ZOOM_MIN) return
    event.stopPropagation()
    event.preventDefault()
  }

  function onDoubleClick(event: MouseEvent): void {
    if (state.scale === ZOOM_MIN) return
    event.preventDefault()
    reset()
  }

  function onDragStart(event: DragEvent): void {
    if (state.scale > ZOOM_MIN) event.preventDefault()
  }

  /** Alt+0 還原；用 `code` 判斷，macOS 的 Option+0 的 `key` 是「º」。 */
  function onKeyDown(event: KeyboardEvent): void {
    if (state.scale === ZOOM_MIN || !event.altKey || event.ctrlKey || event.metaKey) return
    if (event.code !== 'Digit0' && event.code !== 'Numpad0') return
    if (isEditableTarget(event.composedPath()[0] ?? event.target)) return
    event.preventDefault()
    reset()
  }

  /** 延遲載入的圖片撐開後，子元素位移改變，要重新套用。 */
  function onLoad(): void {
    if (state.scale > ZOOM_MIN) render()
  }

  viewport.addEventListener('wheel', onWheel, { passive: false })
  viewport.addEventListener('pointerdown', onPointerDown)
  viewport.addEventListener('pointermove', onPointerMove)
  viewport.addEventListener('pointerup', onPointerUp)
  viewport.addEventListener('pointercancel', onPointerUp)
  viewport.addEventListener('click', onClick, { capture: true })
  viewport.addEventListener('dblclick', onDoubleClick)
  viewport.addEventListener('dragstart', onDragStart)
  viewport.addEventListener('load', onLoad, { capture: true })
  win?.addEventListener('keydown', onKeyDown, { capture: true })
  win?.addEventListener('resize', reset)

  return {
    get state() {
      return state
    },
    reset,
    destroy() {
      reset()
      viewport.removeEventListener('wheel', onWheel)
      viewport.removeEventListener('pointerdown', onPointerDown)
      viewport.removeEventListener('pointermove', onPointerMove)
      viewport.removeEventListener('pointerup', onPointerUp)
      viewport.removeEventListener('pointercancel', onPointerUp)
      viewport.removeEventListener('click', onClick, { capture: true })
      viewport.removeEventListener('dblclick', onDoubleClick)
      viewport.removeEventListener('dragstart', onDragStart)
      viewport.removeEventListener('load', onLoad, { capture: true })
      win?.removeEventListener('keydown', onKeyDown, { capture: true })
      win?.removeEventListener('resize', reset)
    },
  }
}
