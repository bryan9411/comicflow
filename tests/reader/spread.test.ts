import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS, type Settings } from '@/src/core/settings-schema'
import type { PageImage } from '@/src/core/types'
import {
  createSpreadLayout,
  WIDE_HINT_DURATION,
  type Measure,
  type Size,
} from '@/src/reader/layouts/spread'
import { PAGE_CHANGE_EVENT, type Layout, type PageChangeEvent } from '@/src/reader/layouts/types'

const TALL = { width: 800, height: 1200 }
const WIDE = { width: 1600, height: 1200 }

/** 建立已知尺寸的頁面；`wide` 列出寬圖的索引。 */
function makePages(count: number, wide: number[] = []): PageImage[] {
  return Array.from({ length: count }, (_, i) => ({
    index: i,
    src: `https://example.com/${i + 1}.jpg`,
    ...(wide.includes(i) ? WIDE : TALL),
  }))
}

let viewport: HTMLElement
let layout: Layout
let changes: number[][]

function settingsWith(settings: Partial<Settings> = {}): Settings {
  return {
    ...DEFAULT_SETTINGS,
    mode: 'spread',
    direction: 'rtl',
    wideDetect: true,
    blankOffset: false,
    ...settings,
  }
}

function renderWith(
  settings: Partial<Settings> = {},
  pages: readonly PageImage[] = makePages(6),
  measure?: Measure,
): void {
  layout.destroy()
  layout = createSpreadLayout(viewport, measure ? { measure } : {})
  layout.render(pages, settingsWith(settings))
}

/** 目前可見那一組的內容（DOM 順序，空白佔位以 'blank' 表示）。 */
function visibleGroup() {
  const group = viewport.querySelector<HTMLElement>('.cf-spread-group:not([hidden])')
  if (!group) return null
  return {
    kind: group.dataset.kind,
    slots: [...group.children].map((el) =>
      el.classList.contains('cf-spread-blank') ? 'blank' : Number((el as HTMLElement).dataset.index),
    ),
  }
}

function groupKeys(): string[] {
  return [...viewport.querySelectorAll<HTMLElement>('.cf-spread-group')].map((g) => g.dataset.key!)
}

function clickAt(x: number): void {
  viewport.dispatchEvent(new MouseEvent('click', { clientX: x, button: 0, bubbles: true }))
}

/** 模擬頁面圖片載入完成並帶有原始尺寸。 */
function loadImage(index: number, size: Size): void {
  const img = viewport.querySelector<HTMLImageElement>(`img[data-index="${index}"]`)!
  Object.defineProperty(img, 'naturalWidth', { value: size.width, configurable: true })
  Object.defineProperty(img, 'naturalHeight', { value: size.height, configurable: true })
  img.dispatchEvent(new Event('load'))
}

beforeEach(() => {
  viewport = document.createElement('div')
  viewport.scrollTo = vi.fn()
  vi.spyOn(viewport, 'getBoundingClientRect').mockReturnValue(
    DOMRect.fromRect({ x: 0, y: 0, width: 1000, height: 800 }),
  )
  document.body.append(viewport)
  layout = createSpreadLayout(viewport)
  changes = []
  viewport.addEventListener(PAGE_CHANGE_EVENT, (e) =>
    changes.push((e as PageChangeEvent).detail.pages),
  )
})

afterEach(() => {
  layout.destroy()
  viewport.remove()
  vi.useRealTimers()
})

describe('createSpreadLayout', () => {
  it('顯示第一組兩頁，DOM 依閱讀順序，前後組隱藏保留', () => {
    renderWith()
    expect(visibleGroup()).toEqual({ kind: 'pair', slots: [0, 1] })
    expect(groupKeys()).toEqual(['pair:0:1', 'pair:2:3'])
    expect(layout.currentPage()).toEqual([0, 1])
    expect(changes).toEqual([[0, 1]])
  })

  it('RTL／LTR 由舞台的 data-direction 決定左右（RTL 以 row-reverse 讓第一頁在右）', () => {
    renderWith({ direction: 'rtl' })
    const stage = viewport.querySelector<HTMLElement>('.cf-spread')!
    expect(stage.dataset.direction).toBe('rtl')

    layout.update(settingsWith({ direction: 'ltr' }))
    expect(stage.dataset.direction).toBe('ltr')
    // 方向只影響版面，不重新配對、DOM 仍依閱讀順序
    expect(visibleGroup()).toEqual({ kind: 'pair', slots: [0, 1] })
    expect(changes).toHaveLength(1)
  })

  it('空白補償：第一組是透明佔位＋第 1 頁，佔位沿用該頁比例', () => {
    renderWith({ blankOffset: true })
    expect(visibleGroup()).toEqual({ kind: 'pair', slots: ['blank', 0] })
    expect(layout.currentPage()).toEqual([0])
    const blank = viewport.querySelector<HTMLElement>('.cf-spread-blank')!
    expect(blank.getAttribute('aria-hidden')).toBe('true')
    expect(blank.style.aspectRatio).toBe('800 / 1200')

    layout.next()
    expect(visibleGroup()).toEqual({ kind: 'pair', slots: [1, 2] })
  })

  it('next／prev 以組為單位並停在兩端', () => {
    renderWith({}, makePages(5))
    layout.prev()
    expect(layout.currentPage()).toEqual([0, 1])
    layout.next()
    layout.next()
    expect(layout.currentPage()).toEqual([4])
    expect(visibleGroup()).toEqual({ kind: 'single', slots: [4] })
    layout.next()
    expect(changes).toEqual([[0, 1], [2, 3], [4]])
    expect(viewport.scrollTo).toHaveBeenCalledTimes(3)
  })

  it('goTo 跳到包含該頁的那一組', () => {
    renderWith()
    layout.goTo(3)
    expect(layout.currentPage()).toEqual([2, 3])
    expect(groupKeys()).toEqual(['pair:0:1', 'pair:2:3', 'pair:4:5'])
  })

  it('寬圖單獨一組並顯示 2 秒提示，之後淡出移除', () => {
    vi.useFakeTimers()
    renderWith({}, makePages(6, [3]))
    layout.goTo(2)
    expect(visibleGroup()).toEqual({ kind: 'single', slots: [2] })
    expect(viewport.querySelector('.cf-hint')).toBeNull()

    layout.next()
    expect(visibleGroup()).toEqual({ kind: 'wide', slots: [3] })
    expect(layout.currentPage()).toEqual([3])
    const hint = viewport.querySelector('.cf-hint--wide')!
    expect(hint.textContent).toBe('偵測到雙頁大跨頁 · 已自動單獨置中顯示')
    expect(hint.getAttribute('role')).toBe('status')

    vi.advanceTimersByTime(WIDE_HINT_DURATION)
    expect(hint.classList.contains('cf-hint--out')).toBe(true)
    vi.advanceTimersByTime(1000)
    expect(viewport.querySelector('.cf-hint')).toBeNull()

    layout.next()
    expect(visibleGroup()).toEqual({ kind: 'pair', slots: [4, 5] })
  })

  it('2 秒內離開寬圖時提示立即消失', () => {
    vi.useFakeTimers()
    renderWith({}, makePages(6, [2]))
    layout.next()
    expect(viewport.querySelector('.cf-hint--wide')).not.toBeNull()
    layout.next()
    expect(viewport.querySelector('.cf-hint')).toBeNull()
  })

  it('點擊左右三分之一翻頁，方向依閱讀方向', () => {
    renderWith({ direction: 'rtl' })
    clickAt(100)
    expect(layout.currentPage()).toEqual([2, 3])
    clickAt(900)
    expect(layout.currentPage()).toEqual([0, 1])

    layout.update(settingsWith({ direction: 'ltr' }))
    clickAt(900)
    expect(layout.currentPage()).toEqual([2, 3])
    clickAt(500)
    expect(layout.currentPage()).toEqual([2, 3])
  })

  it('切換空白補償或寬圖偵測時重新配對並保持目前頁', () => {
    renderWith({}, makePages(8, [5]))
    layout.goTo(3)
    expect(layout.currentPage()).toEqual([2, 3])

    // 以目前組的第一頁（第 3 頁）為錨點：blank+0、1+2、3+4、wide 5、6+7
    layout.update(settingsWith({ blankOffset: true }))
    expect(visibleGroup()).toEqual({ kind: 'pair', slots: [1, 2] })

    // 寬圖也參與配對：blank+0、1+2、3+4、5+6、single 7
    layout.update(settingsWith({ blankOffset: true, wideDetect: false }))
    expect(visibleGroup()).toEqual({ kind: 'pair', slots: [1, 2] })
    layout.next()
    layout.next()
    expect(visibleGroup()).toEqual({ kind: 'pair', slots: [5, 6] })
  })

  it('尺寸未知時先解碼前幾頁再配對，配對前的 goTo 會保留', async () => {
    const pages = makePages(6).map(({ index, src }) => ({ index, src }))
    let resolveAll!: () => void
    const ready = new Promise<void>((r) => (resolveAll = r))
    const measure = vi.fn<Measure>(async (src) => {
      await ready
      return src.endsWith('/1.jpg') ? WIDE : TALL
    })
    renderWith({}, pages, measure)
    expect(measure).toHaveBeenCalledTimes(4)
    expect(visibleGroup()).toBeNull()
    expect(layout.currentPage()).toEqual([])
    layout.goTo(2)

    resolveAll()
    await vi.waitFor(() => expect(visibleGroup()).not.toBeNull())
    // 第 1 頁是寬圖：wide(0)、pair(1,2)、pair(3,4)、single(5)
    expect(visibleGroup()).toEqual({ kind: 'pair', slots: [1, 2] })
  })

  it('載入後發現新的寬圖時重新配對並保持目前頁可見', async () => {
    const pages = makePages(6).map(({ index, src }) => ({ index, src }))
    renderWith({}, pages, async () => TALL)
    await vi.waitFor(() => expect(visibleGroup()).not.toBeNull())
    layout.next()
    expect(layout.currentPage()).toEqual([2, 3])
    expect(groupKeys()).toEqual(['pair:0:1', 'pair:2:3', 'pair:4:5'])

    // 下一組的第 5 頁其實是寬圖
    loadImage(4, WIDE)
    expect(layout.currentPage()).toEqual([2, 3])
    expect(groupKeys()).toEqual(['pair:0:1', 'pair:2:3', 'wide:4'])

    // 目前這組的第 4 頁是寬圖：第 3 頁落單，仍然可見
    loadImage(3, WIDE)
    expect(layout.currentPage()).toEqual([2])
    expect(visibleGroup()).toEqual({ kind: 'single', slots: [2] })
  })

  it('解碼逾時就用已知尺寸先配對', async () => {
    vi.useFakeTimers()
    const pages = makePages(4).map(({ index, src }) => ({ index, src }))
    layout.destroy()
    layout = createSpreadLayout(viewport, {
      measure: () => new Promise(() => {}),
      probeTimeout: 500,
    })
    layout.render(pages, settingsWith())
    await vi.advanceTimersByTimeAsync(500)
    expect(visibleGroup()).toEqual({ kind: 'pair', slots: [0, 1] })
  })

  it('destroy 移除舞台與提示，之後不再回應點擊', () => {
    renderWith({}, makePages(4, [0]))
    expect(viewport.querySelector('.cf-hint')).not.toBeNull()
    layout.destroy()
    expect(viewport.children).toHaveLength(0)
    clickAt(100)
    expect(layout.currentPage()).toEqual([])
  })
})
