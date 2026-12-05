/**
 * 設定即時套用到閱讀器：以真實的掛載與版面驗證切換設定後的版面類型、目前頁與背景。
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS, type Settings } from '@/src/core/settings-schema'
import type { ChapterData, PageImage } from '@/src/core/types'
import { createController, type ReaderController } from '@/src/reader/controller'
import { DEGRADED_ATTR } from '@/src/reader/degrade'
import { HOST_TAG, LIGHT_ATTR } from '@/src/reader/mount'

const PAGE_COUNT = 20

const PAGES: PageImage[] = Array.from({ length: PAGE_COUNT }, (_, i) => ({
  index: i,
  src: `https://example.com/${i + 1}.jpg`,
  width: 800,
  height: 1200,
}))

const CHAPTER: ChapterData = { title: '測試漫畫', pages: PAGES, source: 'generic' }

/** jsdom 沒有 IntersectionObserver；條漫的目前頁由 goTo 與捲動決定即可。 */
class NoopObserver {
  observe(): void {}
  disconnect(): void {}
}

/** 可手動觸發的設定訂閱。 */
function fakeSubscription() {
  let listener: ((settings: Settings) => void) | null = null
  const subscribeSettings = vi.fn((cb: (settings: Settings) => void) => {
    listener = cb
    return () => (listener = null)
  })
  return { subscribeSettings, emit: (s: Settings) => listener?.(s) }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

function viewportOf(): HTMLElement {
  const host = document.querySelector(HOST_TAG)!
  return host.shadowRoot!.querySelector<HTMLElement>('.cf-viewport')!
}

let controller: ReaderController | null = null

async function enterWith(initial: Partial<Settings> = {}) {
  const sub = fakeSubscription()
  let settings: Settings = { ...DEFAULT_SETTINGS, ...initial }
  controller = createController(
    { kind: 'images', chapter: CHAPTER },
    { loadSettings: () => Promise.resolve(settings), subscribeSettings: sub.subscribeSettings },
  )
  controller.enter()
  await flush()
  const c = controller
  /** 模擬 Popup 寫入部分設定。 */
  const change = (patch: Partial<Settings>) => {
    settings = { ...settings, ...patch }
    sub.emit(settings)
  }
  return { c, change, viewport: viewportOf() }
}

/** jsdom 的元素沒有 scrollTo／scrollBy。 */
const noScroll = !('scrollTo' in Element.prototype)

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', NoopObserver)
  if (noScroll) Element.prototype.scrollTo = () => {}
})

afterEach(() => {
  controller?.exit()
  controller = null
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  document.body.innerHTML = ''
  if (noScroll) delete (Element.prototype as Partial<Element>).scrollTo
})

describe('切換閱讀模式', () => {
  it('雙頁並排第 9–10 頁那一組切到條漫，停在該組第一頁（第 9 頁）', async () => {
    const { c, change, viewport } = await enterWith({ mode: 'spread', blankOffset: false })
    c.layout!.goTo(9)
    expect(c.layout!.currentPage()).toEqual([8, 9])

    change({ mode: 'strip' })
    expect(viewport.querySelector('.cf-spread')).toBeNull()
    expect(viewport.querySelector('.cf-strip')).not.toBeNull()
    expect(c.layout!.currentPage()).toEqual([8])
    expect(c.settings?.mode).toBe('strip')
  })

  it('條漫第 10 頁切到雙頁並排，顯示包含第 10 頁的那一組', async () => {
    const { c, change, viewport } = await enterWith({ mode: 'strip' })
    c.layout!.goTo(9)

    change({ mode: 'spread' })
    expect(viewport.querySelector('.cf-strip')).toBeNull()
    expect(viewport.querySelectorAll('.cf-spread')).toHaveLength(1)
    expect(c.layout!.currentPage()).toContain(9)
  })

  it('單頁與雙頁並排互換時保留目前頁', async () => {
    const { c, change } = await enterWith({ mode: 'single' })
    c.layout!.goTo(13)
    change({ mode: 'spread' })
    expect(c.layout!.currentPage()).toContain(13)
    change({ mode: 'single' })
    expect(c.layout!.currentPage()).toEqual([12])
  })
})

describe('雙頁並排設定', () => {
  it('重新配對後翻頁，以新的組為準', async () => {
    const { c, change } = await enterWith({ mode: 'spread', blankOffset: false })
    c.layout!.goTo(10)
    change({ blankOffset: true })
    c.layout!.next()
    expect(c.layout!.currentPage()).toEqual([11, 12])
    change({ blankOffset: false })
    expect(c.layout!.currentPage()).toEqual([10, 11])
  })

  it('空白頁對齊補償重新配對，仍顯示包含原頁的組', async () => {
    const { c, change } = await enterWith({ mode: 'spread', blankOffset: false })
    c.layout!.goTo(10)
    expect(c.layout!.currentPage()).toEqual([10, 11])

    change({ blankOffset: true })
    expect(c.layout!.currentPage()).toEqual([9, 10])
    change({ blankOffset: false })
    expect(c.layout!.currentPage()).toEqual([10, 11])
    // 來回切換不會每次往前偏一頁
    change({ blankOffset: true })
    change({ blankOffset: false })
    change({ blankOffset: true })
    change({ blankOffset: false })
    expect(c.layout!.currentPage()).toEqual([10, 11])
  })

  it('翻頁方向只換左右順序，不換組', async () => {
    const { c, change, viewport } = await enterWith({ mode: 'spread', direction: 'rtl' })
    c.layout!.goTo(6)
    const layout = c.layout
    change({ direction: 'ltr' })
    expect(c.layout).toBe(layout)
    expect(viewport.querySelector<HTMLElement>('.cf-spread')!.dataset.direction).toBe('ltr')
    expect(c.layout!.currentPage()).toEqual([6, 7])
  })
})

describe('條漫寬度', () => {
  /**
   * 模擬排版：每頁高度 = 閱讀寬度 × 1.5，頁頂依序相接；視窗頂端在 0。
   * 頁面的位置相對於視窗、隨 scrollTop 移動。
   */
  function fakeGeometry(viewport: HTMLElement) {
    let scrollTop = 0
    Object.defineProperty(viewport, 'scrollTop', {
      configurable: true,
      get: () => scrollTop,
      set: (v: number) => (scrollTop = v),
    })
    viewport.scrollTo = ((options: ScrollToOptions) => {
      scrollTop = options.top ?? scrollTop
    }) as typeof viewport.scrollTo
    const strip = () => viewport.querySelector<HTMLElement>('.cf-strip')!
    const pageHeight = () => parseFloat(strip().style.getPropertyValue('--cf-strip-width')) * 1.5
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      const el = this as HTMLElement
      if (el.classList.contains('cf-page')) {
        const h = pageHeight()
        return { top: Number(el.dataset.index) * h - scrollTop, height: h } as DOMRect
      }
      return { top: 0, height: 0 } as DOMRect
    })
    return {
      get scrollTop() {
        return scrollTop
      },
      pageHeight,
    }
  }

  it('改變閱讀寬度後，視窗頂端停在同一頁的同一比例', async () => {
    const { c, change, viewport } = await enterWith({ mode: 'strip', stripWidth: 800 })
    const geo = fakeGeometry(viewport)
    // 每頁 1200px；捲到第 10 頁（索引 9）的四分之一處
    viewport.scrollTop = 9 * 1200 + 300
    const layout = c.layout

    change({ stripWidth: 1000 })
    expect(c.layout).toBe(layout)
    expect(geo.pageHeight()).toBe(1500)
    expect(geo.scrollTop).toBe(9 * 1500 + 375)
  })

  it('切換統一寬度時也保持位置；在最頂端時維持在頂端', async () => {
    const { change, viewport } = await enterWith({ mode: 'strip', stripWidth: 800 })
    const geo = fakeGeometry(viewport)
    change({ unifyWidth: false })
    expect(geo.scrollTop).toBe(0)
    expect(viewport.querySelector('.cf-strip')!.hasAttribute('data-unify')).toBe(false)
  })
})

describe('護眼深色背景', () => {
  it('讀到設定後套用，之後即時切換；HUD 不受影響', async () => {
    const { change, viewport } = await enterWith({ darkBackground: false })
    expect(viewport.hasAttribute(LIGHT_ATTR)).toBe(true)
    // HUD 與閱讀畫布同層，不在 .cf-viewport 內，背景屬性不影響它
    expect(viewport.querySelector('.cf-hud')).toBeNull()

    change({ darkBackground: true })
    expect(viewport.hasAttribute(LIGHT_ATTR)).toBe(false)
    change({ darkBackground: false })
    expect(viewport.hasAttribute(LIGHT_ATTR)).toBe(true)
  })

  it('只換背景時不重建版面', async () => {
    const { c, change } = await enterWith({ mode: 'spread' })
    c.layout!.goTo(4)
    const layout = c.layout
    change({ darkBackground: false })
    expect(c.layout).toBe(layout)
    expect(c.layout!.currentPage()).toEqual([4, 5])
  })
})

describe('Canvas 降級模式', () => {
  async function enterDegradedWith(initial: Partial<Settings>) {
    document.body.innerHTML = '<main><canvas width="800" height="1150"></canvas></main>'
    const sub = fakeSubscription()
    let settings: Settings = { ...DEFAULT_SETTINGS, ...initial }
    controller = createController(
      { kind: 'canvas', title: 't' },
      { loadSettings: () => Promise.resolve(settings), subscribeSettings: sub.subscribeSettings },
    )
    controller.enter()
    await flush()
    const change = (patch: Partial<Settings>) => {
      settings = { ...settings, ...patch }
      sub.emit(settings)
    }
    return { c: controller, change }
  }

  const bg = () => document.documentElement.getAttribute(DEGRADED_ATTR)

  it('只套用護眼深色背景，其他設定不影響', async () => {
    const { c, change } = await enterDegradedWith({ darkBackground: false })
    expect(bg()).toBe('light')

    change({ darkBackground: true })
    expect(bg()).toBe('dark')
    change({ mode: 'spread', stripWidth: 1200 })
    expect(bg()).toBe('dark')
    expect(c.layout).toBeNull()
  })

  it('退出後還原，之後的變更不再處理', async () => {
    const { c, change } = await enterDegradedWith({ darkBackground: true })
    expect(bg()).toBe('dark')
    c.exit()
    expect(bg()).toBeNull()
    change({ darkBackground: false })
    expect(bg()).toBeNull()
  })
})
