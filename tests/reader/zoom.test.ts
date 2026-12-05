import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  IDENTITY,
  ZOOM_MAX,
  ZOOM_STEP,
  computeZoom,
  createZoom,
  panZoom,
  wheelPixels,
  type Zoom,
  type ZoomRect,
} from '@/src/reader/zoom'

const RECT: ZoomRect = { left: 100, top: 50, width: 800, height: 600 }
/** 一格滾輪（向上＝放大）。 */
const UP = -100
const DOWN = 100

/** 游標下的內容點（根元素座標）。 */
function contentAt(state: { scale: number; x: number; y: number }, cursor: { x: number; y: number }) {
  return {
    x: (cursor.x - RECT.left - state.x) / state.scale,
    y: (cursor.y - RECT.top - state.y) / state.scale,
  }
}

describe('computeZoom', () => {
  it('每格放大 ×1.15，向下捲縮小', () => {
    const cursor = { x: 500, y: 350 }
    const zoomed = computeZoom(IDENTITY, UP, cursor, RECT)
    expect(zoomed.scale).toBeCloseTo(ZOOM_STEP)
    const back = computeZoom(zoomed, DOWN, cursor, RECT)
    expect(back.scale).toBeCloseTo(1)
  })

  it('倍率上限 4、下限 1：到頂後不再改變', () => {
    let state = IDENTITY
    for (let i = 0; i < 30; i++) state = computeZoom(state, UP, { x: 500, y: 350 }, RECT)
    expect(state.scale).toBe(ZOOM_MAX)
    expect(computeZoom(state, UP, { x: 500, y: 350 }, RECT)).toBe(state)

    for (let i = 0; i < 30; i++) state = computeZoom(state, DOWN, { x: 500, y: 350 }, RECT)
    expect(state).toEqual(IDENTITY)
    expect(computeZoom(IDENTITY, DOWN, { x: 500, y: 350 }, RECT)).toBe(IDENTITY)
  })

  it('一次捲很多（Windows 一格 100px 以上）也只算一格；觸控板的小量按比例', () => {
    expect(computeZoom(IDENTITY, -500, { x: 500, y: 350 }, RECT).scale).toBeCloseTo(ZOOM_STEP)
    const small = computeZoom(IDENTITY, -4, { x: 500, y: 350 }, RECT).scale
    expect(small).toBeGreaterThan(1)
    expect(small).toBeLessThan(1.02)
  })

  it('以游標為中心：放大前後游標下是同一個內容點', () => {
    const cursor = { x: 300, y: 200 }
    let state = IDENTITY
    for (let i = 0; i < 5; i++) {
      const before = contentAt(state, cursor)
      state = computeZoom(state, UP, cursor, RECT)
      const after = contentAt(state, cursor)
      expect(after.x).toBeCloseTo(before.x)
      expect(after.y).toBeCloseTo(before.y)
    }
    // 游標在左上 1/4 處：位移為負且不超出邊界
    expect(state.x).toBeLessThan(0)
    expect(state.y).toBeLessThan(0)
  })

  it('游標移動後縮放，以新的游標位置為中心', () => {
    const first = computeZoom(IDENTITY, UP, { x: 200, y: 100 }, RECT)
    const second = { x: 700, y: 500 }
    const before = contentAt(first, second)
    const state = computeZoom(first, UP, second, RECT)
    const after = contentAt(state, second)
    expect(after.x).toBeCloseTo(before.x)
    expect(after.y).toBeCloseTo(before.y)
  })

  it('縮小時位移限制在內容蓋滿根元素的範圍內', () => {
    // 先在右下角放大到 4 倍，再到左上角縮小
    let state = IDENTITY
    for (let i = 0; i < 12; i++) state = computeZoom(state, UP, { x: 900, y: 650 }, RECT)
    state = computeZoom(state, DOWN, { x: 100, y: 50 }, RECT)
    expect(state.x).toBeLessThanOrEqual(0)
    expect(state.x).toBeGreaterThanOrEqual(RECT.width * (1 - state.scale))
    expect(state.y).toBeLessThanOrEqual(0)
    expect(state.y).toBeGreaterThanOrEqual(RECT.height * (1 - state.scale))
  })

  it('游標在根元素以外（條漫兩側）時位移仍不超出邊界', () => {
    const state = computeZoom(IDENTITY, UP, { x: 0, y: 0 }, RECT)
    expect(state).toEqual({ scale: ZOOM_STEP, x: 0, y: 0 })
  })
})

describe('panZoom', () => {
  const zoomed = { scale: 2, x: -400, y: -300 }

  it('依拖曳量移動', () => {
    expect(panZoom(zoomed, 50, -20, RECT)).toEqual({ scale: 2, x: -350, y: -320 })
  })

  it('不能拖出邊界', () => {
    expect(panZoom(zoomed, 1000, 1000, RECT)).toEqual({ scale: 2, x: 0, y: 0 })
    expect(panZoom(zoomed, -1000, -1000, RECT)).toEqual({ scale: 2, x: -800, y: -600 })
  })

  it('1 倍時不能平移', () => {
    expect(panZoom(IDENTITY, 50, 50, RECT)).toBe(IDENTITY)
  })
})

describe('wheelPixels', () => {
  it('像素、行、頁換成像素', () => {
    expect(wheelPixels(new WheelEvent('wheel', { deltaY: 53 }), 800)).toBe(53)
    expect(
      wheelPixels(new WheelEvent('wheel', { deltaY: 3, deltaMode: WheelEvent.DOM_DELTA_LINE }), 800),
    ).toBe(40)
    expect(
      wheelPixels(new WheelEvent('wheel', { deltaY: 1, deltaMode: WheelEvent.DOM_DELTA_PAGE }), 800),
    ).toBe(800)
  })
})

/** 讀出 `translate(Xpx, Ypx) scale(S)` 的三個數字（瀏覽器序列化時會四捨五入）。 */
function transformOf(el: HTMLElement): number[] {
  const match = /^translate\((\S+)px, (\S+)px\) scale\((\S+)\)$/.exec(el.style.transform)
  return match ? match.slice(1).map(Number) : []
}

const approx = (values: number[]) => values.map((v) => expect.closeTo(v, 4))

describe('createZoom', () => {
  let viewport: HTMLElement
  let root: HTMLElement
  let pages: HTMLElement[]
  let hint: HTMLElement
  let zoom: Zoom

  function wheel(init: WheelEventInit) {
    const event = new WheelEvent('wheel', {
      bubbles: true,
      cancelable: true,
      clientX: 500,
      clientY: 350,
      deltaY: UP,
      ...init,
    })
    pages[0]!.dispatchEvent(event)
    return event
  }

  function zoomIn(times = 5) {
    for (let i = 0; i < times; i++) wheel({ altKey: true })
  }

  beforeEach(() => {
    viewport = document.createElement('div')
    Object.defineProperty(viewport, 'clientWidth', { value: 1000 })
    root = document.createElement('div')
    pages = [0, 1].map((i) => {
      const el = document.createElement('div')
      Object.defineProperty(el, 'offsetParent', { value: viewport })
      Object.defineProperty(el, 'offsetLeft', { value: 0 })
      Object.defineProperty(el, 'offsetTop', { value: i * 300 })
      return el
    })
    Object.defineProperty(root, 'offsetLeft', { value: 0 })
    Object.defineProperty(root, 'offsetTop', { value: 0 })
    root.getBoundingClientRect = () => DOMRect.fromRect({ x: 100, y: 50, width: 800, height: 600 })
    root.append(...pages)
    hint = document.createElement('div')
    hint.className = 'cf-hint'
    viewport.append(hint, root)
    document.body.append(viewport)
    zoom = createZoom(viewport)
  })

  afterEach(() => {
    zoom.destroy()
    viewport.remove()
  })

  it('一般滾輪與 Ctrl／Cmd＋滾輪不攔截、不縮放', () => {
    expect(wheel({}).defaultPrevented).toBe(false)
    expect(wheel({ altKey: true, ctrlKey: true }).defaultPrevented).toBe(false)
    expect(wheel({ altKey: true, metaKey: true }).defaultPrevented).toBe(false)
    expect(zoom.state).toEqual(IDENTITY)
    expect(viewport.hasAttribute('data-cf-zoomed')).toBe(false)
  })

  it('Alt＋滾輪放大：變形套在根元素的子元素上，依位移補償，提示條不動', () => {
    expect(wheel({ altKey: true }).defaultPrevented).toBe(true)
    const { scale, x, y } = zoom.state
    expect(scale).toBeCloseTo(ZOOM_STEP)
    expect(viewport.hasAttribute('data-cf-zoomed')).toBe(true)
    expect(root.style.transform).toBe('')
    expect(hint.style.transform).toBe('')
    expect(pages[0]!.style.transformOrigin).toMatch(/^0(px)? 0(px)?$/)
    expect(transformOf(pages[0]!)).toEqual(approx([x, y, scale]))
    expect(transformOf(pages[1]!)).toEqual(approx([x, y + (scale - 1) * 300, scale]))
  })

  it('縮回 1 倍時清掉變形', () => {
    zoomIn(1)
    wheel({ altKey: true, deltaY: DOWN })
    expect(zoom.state).toEqual(IDENTITY)
    expect(pages[0]!.style.transform).toBe('')
    expect(viewport.hasAttribute('data-cf-zoomed')).toBe(false)
  })

  it('Alt+0（macOS 的 Option+0 key 為 º）還原為 1 倍', () => {
    zoomIn()
    const event = new KeyboardEvent('keydown', {
      key: 'º',
      code: 'Digit0',
      altKey: true,
      bubbles: true,
      cancelable: true,
    })
    document.body.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
    expect(zoom.state).toEqual(IDENTITY)
    expect(pages[0]!.style.transform).toBe('')
  })

  it('Alt+0 在 1 倍時與焦點在輸入框時不攔截', () => {
    const init = { code: 'Digit0', altKey: true, bubbles: true, cancelable: true }
    const atOne = new KeyboardEvent('keydown', init)
    document.body.dispatchEvent(atOne)
    expect(atOne.defaultPrevented).toBe(false)

    zoomIn()
    const input = document.createElement('input')
    document.body.append(input)
    const inInput = new KeyboardEvent('keydown', init)
    input.dispatchEvent(inInput)
    expect(inInput.defaultPrevented).toBe(false)
    expect(zoom.state.scale).toBeGreaterThan(1)
    input.remove()
  })

  it('雙擊還原為 1 倍', () => {
    zoomIn()
    pages[0]!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }))
    expect(zoom.state).toEqual(IDENTITY)
  })

  it('放大時點擊不交給版面翻頁；1 倍時照常', () => {
    const onClick = vi.fn()
    viewport.addEventListener('click', onClick)
    pages[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(onClick).toHaveBeenCalledTimes(1)

    zoomIn()
    pages[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('放大時按住拖曳平移', () => {
    zoomIn()
    const before = zoom.state
    const pointer = (type: string, x: number, y: number) =>
      pages[0]!.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          isPrimary: true,
          button: 0,
          clientX: x,
          clientY: y,
        }),
      )
    pointer('pointerdown', 500, 350)
    pointer('pointermove', 480, 330)
    expect(viewport.hasAttribute('data-cf-panning')).toBe(true)
    expect(zoom.state).toEqual(panZoom(before, -20, -20, RECT))
    pointer('pointerup', 480, 330)
    expect(viewport.hasAttribute('data-cf-panning')).toBe(false)
    pointer('pointermove', 400, 300)
    expect(zoom.state).toEqual(panZoom(before, -20, -20, RECT))
  })

  it('reset() 還原；destroy() 後不再處理 Alt＋滾輪', () => {
    zoomIn()
    zoom.reset()
    expect(zoom.state).toEqual(IDENTITY)
    expect(pages[1]!.style.transform).toBe('')

    zoom.destroy()
    expect(wheel({ altKey: true }).defaultPrevented).toBe(false)
    expect(zoom.state).toEqual(IDENTITY)
  })
})
