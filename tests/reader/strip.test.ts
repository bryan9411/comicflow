import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS, type Settings } from '@/src/core/settings-schema'
import type { PageImage } from '@/src/core/types'
import {
  boundaryPage,
  createStripLayout,
  resolveCenterPage,
  UNIFY_HINT_DURATION,
  UNIFY_HINT_FADE,
} from '@/src/reader/layouts/strip'
import { PAGE_CHANGE_EVENT, type Layout, type PageChangeEvent } from '@/src/reader/layouts/types'

const PAGES: PageImage[] = [
  { index: 0, src: 'https://example.com/1.jpg', width: 800, height: 1200 },
  { index: 1, src: 'https://example.com/2.jpg' },
  { index: 2, src: 'https://example.com/3.jpg', width: 1600, height: 1200 },
]

/** jsdom 沒有 IntersectionObserver；記下設定與觀察目標，由測試手動觸發。 */
class FakeObserver {
  static last: FakeObserver | null = null
  targets: Element[] = []
  disconnected = false
  constructor(
    readonly callback: IntersectionObserverCallback,
    readonly options: IntersectionObserverInit,
  ) {
    FakeObserver.last = this
  }
  observe(el: Element): void {
    this.targets.push(el)
  }
  disconnect(): void {
    this.disconnected = true
  }
  /** 模擬某些頁面跨過或離開中線。 */
  fire(changes: Record<number, boolean>): void {
    const entries = Object.entries(changes).map(([index, isIntersecting]) => ({
      target: this.targets[Number(index)]!,
      isIntersecting,
    }))
    this.callback(entries as IntersectionObserverEntry[], this as unknown as IntersectionObserver)
  }
}

let viewport: HTMLElement
let layout: Layout
let changes: number[][]

function setScrollMetrics(scrollTop: number, scrollHeight = 5000, clientHeight = 1000): void {
  Object.defineProperties(viewport, {
    scrollTop: { value: scrollTop, configurable: true },
    scrollHeight: { value: scrollHeight, configurable: true },
    clientHeight: { value: clientHeight, configurable: true },
  })
}

function renderWith(settings: Settings = DEFAULT_SETTINGS): void {
  layout = createStripLayout(viewport)
  layout.render(PAGES, settings)
}

const strip = () => viewport.querySelector<HTMLElement>('.cf-strip')!

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', FakeObserver)
  viewport = document.createElement('div')
  document.body.append(viewport)
  changes = []
  viewport.addEventListener(PAGE_CHANGE_EVENT, (e) =>
    changes.push((e as PageChangeEvent).detail.pages),
  )
  setScrollMetrics(0)
})

afterEach(() => {
  vi.useRealTimers()
  layout.destroy()
  viewport.remove()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('createStripLayout', () => {
  it('render 依序渲染每一頁，外包 .cf-page[data-index]', () => {
    renderWith()
    const pages = [...strip().querySelectorAll<HTMLElement>(':scope > .cf-page')]
    expect(pages).toHaveLength(PAGES.length)
    expect(pages.map((p) => p.dataset.index)).toEqual(['0', '1', '2'])

    const imgs = pages.map((p) => p.querySelector('img')!)
    expect(imgs.map((img) => img.src)).toEqual(PAGES.map((p) => p.src))
    expect(imgs.map((img) => img.alt)).toEqual(['第 1 頁', '第 2 頁', '第 3 頁'])
    expect(imgs.every((img) => img.loading === 'lazy' && img.decoding === 'async')).toBe(true)
  })

  it('已知尺寸的頁面預留比例，未知尺寸的交給 CSS 預設', () => {
    renderWith()
    const imgs = [...strip().querySelectorAll('img')]
    expect(imgs[0]!.getAttribute('width')).toBe('800')
    expect(imgs[0]!.getAttribute('height')).toBe('1200')
    expect(imgs[0]!.style.aspectRatio).toBe('auto 800 / 1200')
    expect(imgs[1]!.hasAttribute('width')).toBe(false)
    expect(imgs[1]!.style.aspectRatio).toBe('')
  })

  it('--cf-strip-width 套用 stripWidth，update 後跟著改', () => {
    renderWith({ ...DEFAULT_SETTINGS, stripWidth: 900 })
    expect(strip().style.getPropertyValue('--cf-strip-width')).toBe('900px')
    layout.update({ ...DEFAULT_SETTINGS, stripWidth: 1200 })
    expect(strip().style.getPropertyValue('--cf-strip-width')).toBe('1200px')
  })

  it('重複 render 取代先前的內容並停止舊的觀察', () => {
    renderWith()
    const first = FakeObserver.last!
    layout.render(PAGES.slice(0, 1), DEFAULT_SETTINGS)
    expect(viewport.querySelectorAll('.cf-strip')).toHaveLength(1)
    expect(viewport.querySelectorAll('.cf-page')).toHaveLength(1)
    expect(first.disconnected).toBe(true)
  })

  it('觀察每一頁，root 為捲動容器、只留中線', () => {
    renderWith()
    const observer = FakeObserver.last!
    expect(observer.options.root).toBe(viewport)
    expect(observer.options.rootMargin).toBe('-50% 0px -50% 0px')
    expect(observer.targets).toEqual([...viewport.querySelectorAll('.cf-page')])
  })

  it('goTo 捲到該頁頂端並更新目前頁，超出範圍時夾回', () => {
    renderWith()
    const scrollTo = vi.fn()
    viewport.scrollTo = scrollTo as typeof viewport.scrollTo
    setScrollMetrics(300)
    const page2 = viewport.querySelectorAll('.cf-page')[2]!
    vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue({ top: 0 } as DOMRect)
    vi.spyOn(page2, 'getBoundingClientRect').mockReturnValue({ top: 1700 } as DOMRect)

    layout.goTo(2)
    expect(scrollTo).toHaveBeenCalledWith({ top: 2000, behavior: 'auto' })
    expect(layout.currentPage()).toEqual([2])

    layout.goTo(99)
    expect(scrollTo).toHaveBeenCalledTimes(2)
    expect(layout.currentPage()).toEqual([2])
  })

  describe('boundaryPage：以視窗頂端找頁面交界', () => {
    const tops = [0, 1000, 2000, 3000]

    it('下一頁：頂端在視窗頂端下方的第一頁（目前頁頂端還在視窗內時先對齊它）', () => {
      expect(boundaryPage(tops, 0, 1)).toBe(1)
      expect(boundaryPage(tops, 800, 1)).toBe(1)
      expect(boundaryPage(tops, 1000, 1)).toBe(2)
      expect(boundaryPage(tops, 1500, 1)).toBe(2)
    })

    it('上一頁：頂端在視窗頂端上方的最後一頁（在頁中間時回到該頁頂端）', () => {
      expect(boundaryPage(tops, 2000, -1)).toBe(1)
      expect(boundaryPage(tops, 1500, -1)).toBe(1)
      expect(boundaryPage(tops, 800, -1)).toBe(0)
    })

    it('容許 1px 誤差；找不到時回傳 -1', () => {
      expect(boundaryPage(tops, 999.5, 1)).toBe(2)
      expect(boundaryPage(tops, 1000.5, -1)).toBe(0)
      expect(boundaryPage(tops, 3000, 1)).toBe(-1)
      expect(boundaryPage(tops, 0, -1)).toBe(-1)
      expect(boundaryPage([], 0, 1)).toBe(-1)
    })
  })

  it('next／prev 捲到頁面交界：不跳過目前頁還沒看到的部分', () => {
    renderWith()
    const scrollTo = vi.fn()
    viewport.scrollTo = scrollTo as typeof viewport.scrollTo
    vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue({ top: 0 } as DOMRect)
    const pages = [...viewport.querySelectorAll<HTMLElement>('.cf-page')]
    // 視窗頂端在 800：第 1 頁頂端（1000）還在視窗內
    setScrollMetrics(800)
    pages.forEach((el, i) =>
      vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({ top: i * 1000 - 800 } as DOMRect),
    )

    layout.next()
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 1000, behavior: 'auto' })
    expect(layout.currentPage()).toEqual([1])

    layout.prev()
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'auto' })
    expect(layout.currentPage()).toEqual([0])
  })

  it('已在第一頁頂端時 prev 停在第一頁，最後一頁之後 next 不動', () => {
    renderWith()
    const scrollTo = vi.fn()
    viewport.scrollTo = scrollTo as typeof viewport.scrollTo
    vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue({ top: 0 } as DOMRect)
    const pages = [...viewport.querySelectorAll<HTMLElement>('.cf-page')]
    setScrollMetrics(0)
    pages.forEach((el, i) =>
      vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({ top: i * 1000 } as DOMRect),
    )
    layout.prev()
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 0, behavior: 'auto' })

    scrollTo.mockClear()
    setScrollMetrics(2000)
    pages.forEach((el, i) =>
      vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({ top: i * 1000 - 2000 } as DOMRect),
    )
    layout.next()
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('跨過中線的頁面成為目前頁，並發出 pagechange', () => {
    renderWith()
    expect(layout.currentPage()).toEqual([0])
    expect(changes).toEqual([[0]])

    setScrollMetrics(1500)
    FakeObserver.last!.fire({ 0: false, 1: true })
    expect(layout.currentPage()).toEqual([1])
    expect(changes).toEqual([[0], [1]])

    // 中線落在頁間空隙：沿用上一頁，不重複發事件
    FakeObserver.last!.fire({ 1: false })
    expect(layout.currentPage()).toEqual([1])
    expect(changes).toHaveLength(2)
  })

  it('捲到底時目前頁是最後一頁，即使它碰不到中線', () => {
    renderWith()
    FakeObserver.last!.fire({ 0: false, 1: true })
    setScrollMetrics(4000, 5000, 1000)
    viewport.dispatchEvent(new Event('scroll'))
    expect(layout.currentPage()).toEqual([2])
  })

  it('destroy 移除內容、停止觀察與監聽', () => {
    renderWith()
    const observer = FakeObserver.last!
    layout.destroy()
    expect(viewport.querySelector('.cf-strip')).toBeNull()
    expect(observer.disconnected).toBe(true)
    expect(layout.currentPage()).toEqual([])

    setScrollMetrics(4000, 5000, 1000)
    viewport.dispatchEvent(new Event('scroll'))
    expect(changes).toEqual([[0]])
  })
})

describe('統一圖片寬度與無縫拼接', () => {
  const OFF: Settings = { ...DEFAULT_SETTINGS, unifyWidth: false }
  const hint = () => viewport.querySelector<HTMLElement>('.cf-hint')

  it('unifyWidth 決定 data-unify，update 後跟著切換', () => {
    renderWith({ ...DEFAULT_SETTINGS, unifyWidth: true })
    expect(strip().hasAttribute('data-unify')).toBe(true)
    layout.update(OFF)
    expect(strip().hasAttribute('data-unify')).toBe(false)
    layout.update(DEFAULT_SETTINGS)
    expect(strip().hasAttribute('data-unify')).toBe(true)
  })

  it('關閉時 render 不帶 data-unify', () => {
    renderWith(OFF)
    expect(strip().hasAttribute('data-unify')).toBe(false)
  })

  it('原始寬度先取已知尺寸，載入後改用 naturalWidth', () => {
    renderWith(OFF)
    const imgs = [...strip().querySelectorAll('img')]
    expect(imgs[0]!.style.getPropertyValue('--cf-natural-width')).toBe('800px')
    expect(imgs[1]!.style.getPropertyValue('--cf-natural-width')).toBe('')

    Object.defineProperty(imgs[1]!, 'naturalWidth', { value: 640 })
    imgs[1]!.dispatchEvent(new Event('load'))
    expect(imgs[1]!.style.getPropertyValue('--cf-natural-width')).toBe('640px')
  })

  it('開啟時進入顯示提示條，2 秒後淡出、再 240ms 移除', () => {
    vi.useFakeTimers()
    renderWith({ ...DEFAULT_SETTINGS, stripWidth: 900 })
    const el = hint()!
    expect(el.getAttribute('role')).toBe('status')
    expect(el.textContent).toBe('統一圖片寬度（900px 置中）· 已消除白縫與大小跳動')
    expect(el.querySelector('.cf-mono')!.textContent).toBe('900px')
    expect(el.querySelector('svg')!.getAttribute('aria-hidden')).toBe('true')

    vi.advanceTimersByTime(UNIFY_HINT_DURATION - 1)
    expect(el.classList.contains('cf-hint--out')).toBe(false)
    vi.advanceTimersByTime(1)
    expect(el.classList.contains('cf-hint--out')).toBe(true)
    expect(hint()).toBe(el)
    vi.advanceTimersByTime(UNIFY_HINT_FADE)
    expect(hint()).toBeNull()
  })

  it('關閉時不顯示提示條；切換開啟或改寬度時重新顯示，關閉時立即移除', () => {
    vi.useFakeTimers()
    renderWith(OFF)
    expect(hint()).toBeNull()

    layout.update(DEFAULT_SETTINGS)
    expect(hint()!.textContent).toContain('760px')

    layout.update({ ...DEFAULT_SETTINGS, stripWidth: 1000 })
    expect(viewport.querySelectorAll('.cf-hint')).toHaveLength(1)
    expect(hint()!.textContent).toContain('1000px')

    // 設定沒變（例如只改了其他模式的設定）不重複提示
    vi.advanceTimersByTime(UNIFY_HINT_DURATION + UNIFY_HINT_FADE)
    layout.update({ ...DEFAULT_SETTINGS, stripWidth: 1000, wideDetect: false })
    expect(hint()).toBeNull()

    layout.update({ ...DEFAULT_SETTINGS, stripWidth: 1000 })
    layout.update(OFF)
    expect(hint()).toBeNull()
  })

  it('沒有頁面時不顯示提示條', () => {
    layout = createStripLayout(viewport)
    layout.render([], DEFAULT_SETTINGS)
    expect(hint()).toBeNull()
  })

  it('destroy 移除提示條並取消計時', () => {
    vi.useFakeTimers()
    renderWith()
    layout.destroy()
    expect(hint()).toBeNull()
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('resolveCenterPage', () => {
  const base = { crossing: new Set<number>(), total: 5, atTop: false, atBottom: false, previous: 2 }

  it('沒有頁面時為 -1', () => {
    expect(resolveCenterPage({ ...base, total: 0 })).toBe(-1)
  })

  it('最頂為第一頁、最底為最後一頁', () => {
    expect(resolveCenterPage({ ...base, crossing: new Set([3]), atTop: true })).toBe(0)
    expect(resolveCenterPage({ ...base, crossing: new Set([3]), atBottom: true })).toBe(4)
  })

  it('同時有兩頁跨過中線（剛好在交界）時取前一頁', () => {
    expect(resolveCenterPage({ ...base, crossing: new Set([3, 2]) })).toBe(2)
  })

  it('沒有頁面跨過中線時沿用上一頁，並夾回範圍內', () => {
    expect(resolveCenterPage(base)).toBe(2)
    expect(resolveCenterPage({ ...base, previous: 9 })).toBe(4)
    expect(resolveCenterPage({ ...base, previous: -1 })).toBe(0)
  })
})
