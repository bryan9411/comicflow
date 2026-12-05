import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS, type Settings } from '@/src/core/settings-schema'
import type { PageImage } from '@/src/core/types'
import { clickZoneAction, createSingleLayout } from '@/src/reader/layouts/single'
import { PAGE_CHANGE_EVENT, type Layout, type PageChangeEvent } from '@/src/reader/layouts/types'

const PAGES: PageImage[] = Array.from({ length: 5 }, (_, i) => ({
  index: i,
  src: `https://example.com/${i + 1}.jpg`,
  ...(i === 0 ? { width: 800, height: 1200 } : {}),
}))

let viewport: HTMLElement
let layout: Layout
let changes: number[][]

function renderWith(settings: Partial<Settings> = {}, pages: readonly PageImage[] = PAGES): void {
  layout = createSingleLayout(viewport)
  layout.render(pages, { ...DEFAULT_SETTINGS, mode: 'single', ...settings })
}

/** DOM 中保留的頁面索引與目前可見的那一頁。 */
function domState() {
  const imgs = [...viewport.querySelectorAll<HTMLImageElement>('.cf-single-page')]
  return {
    kept: imgs.map((img) => Number(img.dataset.index)).sort((a, b) => a - b),
    visible: imgs.filter((img) => !img.hidden).map((img) => Number(img.dataset.index)),
  }
}

/** 在 1000px 寬的畫面上點擊指定 x 位置。 */
function clickAt(x: number, button = 0): void {
  viewport.dispatchEvent(new MouseEvent('click', { clientX: x, button, bubbles: true }))
}

beforeEach(() => {
  viewport = document.createElement('div')
  viewport.scrollTo = vi.fn()
  vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue(
    DOMRect.fromRect({ x: 0, y: 0, width: 1000, height: 800 }),
  )
  document.body.append(viewport)
  layout = createSingleLayout(viewport)
  changes = []
  viewport.addEventListener(PAGE_CHANGE_EVENT, (e) =>
    changes.push((e as PageChangeEvent).detail.pages),
  )
})

afterEach(() => {
  layout.destroy()
  viewport.remove()
})

describe('clickZoneAction', () => {
  it('RTL：點左邊是下一頁、右邊是上一頁', () => {
    expect(clickZoneAction(100, 1000, 'rtl')).toBe('next')
    expect(clickZoneAction(900, 1000, 'rtl')).toBe('prev')
  })

  it('LTR：點左邊是上一頁、右邊是下一頁', () => {
    expect(clickZoneAction(100, 1000, 'ltr')).toBe('prev')
    expect(clickZoneAction(900, 1000, 'ltr')).toBe('next')
  })

  it('中間三分之一與無寬度時不翻頁', () => {
    expect(clickZoneAction(500, 1000, 'rtl')).toBeNull()
    expect(clickZoneAction(400, 1000, 'ltr')).toBeNull()
    expect(clickZoneAction(10, 0, 'rtl')).toBeNull()
  })
})

describe('createSingleLayout', () => {
  it('渲染時顯示第一頁，DOM 中只多保留下一頁且隱藏', () => {
    renderWith()
    expect(domState()).toEqual({ kept: [0, 1], visible: [0] })
    expect(layout.currentPage()).toEqual([0])
    expect(changes).toEqual([[0]])

    const first = viewport.querySelector<HTMLImageElement>('[data-index="0"]')!
    expect(first.src).toBe(PAGES[0]!.src)
    expect(first.alt).toBe('第 1 頁')
    expect(first.getAttribute('fetchpriority')).toBe('high')
    expect(viewport.querySelector('[data-index="1"]')!.getAttribute('fetchpriority')).toBe('low')
  })

  it('next／prev 換頁，前後各保留一頁並重設捲動', () => {
    renderWith()
    layout.next()
    expect(domState()).toEqual({ kept: [0, 1, 2], visible: [1] })
    layout.next()
    expect(domState()).toEqual({ kept: [1, 2, 3], visible: [2] })
    layout.prev()
    expect(domState()).toEqual({ kept: [0, 1, 2], visible: [1] })
    expect(changes).toEqual([[0], [1], [2], [1]])
    expect(viewport.scrollTo).toHaveBeenLastCalledWith({ top: 0, left: 0, behavior: 'auto' })
  })

  it('換頁沿用已預先建立的 <img>，不重新載入', () => {
    renderWith()
    const preloaded = viewport.querySelector('[data-index="1"]')
    layout.next()
    expect(viewport.querySelector('[data-index="1"]')).toBe(preloaded)
  })

  it('第一頁 prev、最後一頁 next 不動作', () => {
    renderWith()
    layout.prev()
    expect(layout.currentPage()).toEqual([0])
    layout.goTo(4)
    expect(domState()).toEqual({ kept: [3, 4], visible: [4] })
    layout.next()
    expect(layout.currentPage()).toEqual([4])
    expect(changes).toEqual([[0], [4]])
  })

  it('goTo 夾回範圍內', () => {
    renderWith()
    layout.goTo(99)
    expect(layout.currentPage()).toEqual([4])
    layout.goTo(-3)
    expect(layout.currentPage()).toEqual([0])
  })

  it('RTL 點左邊三分之一是下一頁，點右邊是上一頁', () => {
    renderWith({ direction: 'rtl' })
    clickAt(100)
    clickAt(100)
    expect(layout.currentPage()).toEqual([2])
    clickAt(900)
    expect(layout.currentPage()).toEqual([1])
    clickAt(500)
    expect(layout.currentPage()).toEqual([1])
  })

  it('LTR 點右邊三分之一是下一頁；update 改方向後立即生效', () => {
    renderWith({ direction: 'ltr' })
    clickAt(900)
    expect(layout.currentPage()).toEqual([1])
    layout.update({ ...DEFAULT_SETTINGS, mode: 'single', direction: 'rtl' })
    clickAt(900)
    expect(layout.currentPage()).toEqual([0])
  })

  it('非左鍵點擊不翻頁', () => {
    renderWith()
    clickAt(100, 1)
    expect(layout.currentPage()).toEqual([0])
  })

  it('沒有頁面時不顯示任何頁', () => {
    renderWith({}, [])
    expect(domState()).toEqual({ kept: [], visible: [] })
    expect(layout.currentPage()).toEqual([])
    layout.next()
    expect(changes).toEqual([])
  })

  it('重新渲染取代先前內容；destroy 移除內容與點擊監聽', () => {
    renderWith()
    layout.goTo(3)
    layout.render(PAGES, { ...DEFAULT_SETTINGS, mode: 'single' })
    expect(viewport.querySelectorAll('.cf-single')).toHaveLength(1)
    expect(layout.currentPage()).toEqual([0])

    layout.destroy()
    expect(viewport.querySelector('.cf-single')).toBeNull()
    expect(layout.currentPage()).toEqual([])
    clickAt(100)
    expect(viewport.querySelector('.cf-single')).toBeNull()
  })
})
