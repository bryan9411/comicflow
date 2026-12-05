import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChapterData } from '@/src/core/types'
import { HOST_TAG, mountReader, type ReaderHandle } from '@/src/reader/mount'
import { ACTIVE_ATTR, isPageLocked } from '@/src/reader/page-lock'

const CHAPTER: ChapterData = {
  title: '測試漫畫',
  chapterLabel: '第 5 話',
  pages: [
    { index: 0, src: 'https://example.com/1.jpg', width: 800, height: 1200 },
    { index: 1, src: 'https://example.com/2.jpg' },
    { index: 2, src: 'https://example.com/3.jpg', width: 1600, height: 1200 },
  ],
  source: 'generic',
}

let handle: ReaderHandle | null = null
let scrollTo: ReturnType<typeof vi.spyOn>

function setScroll(x: number, y: number): void {
  Object.defineProperty(window, 'scrollX', { value: x, configurable: true })
  Object.defineProperty(window, 'scrollY', { value: y, configurable: true })
}

function lockStyles(): Element[] {
  return [...document.querySelectorAll('style[data-comicflow]')]
}

beforeEach(() => {
  document.head.innerHTML = '<title>原站</title><style>body { margin: 8px }</style>'
  document.body.innerHTML = '<header>原站導覽</header><main><img src="a.jpg"></main>'
  scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  setScroll(0, 0)
})

afterEach(() => {
  handle?.destroy()
  handle = null
  vi.restoreAllMocks()
})

describe('mountReader', () => {
  it('在 <html> 末端掛上帶 open Shadow Root 的 host', () => {
    handle = mountReader(CHAPTER)
    const host = document.documentElement.lastElementChild
    expect(host?.tagName.toLowerCase()).toBe(HOST_TAG)
    expect(host).toBe(handle.host)
    expect(handle.host.shadowRoot).not.toBeNull()
  })

  it('Shadow 內有樣式、捲動容器，並依序渲染每一頁', () => {
    handle = mountReader(CHAPTER)
    const shadow = handle.host.shadowRoot!
    expect(shadow.querySelector('style')?.textContent).toContain('#121215')
    const viewport = shadow.querySelector('.cf-viewport')
    expect(viewport?.querySelector('.cf-pages')).not.toBeNull()

    const imgs = [...shadow.querySelectorAll<HTMLImageElement>('.cf-pages > img.cf-page')]
    expect(imgs.map((img) => img.src)).toEqual(CHAPTER.pages.map((p) => p.src))
    expect(imgs.every((img) => img.loading === 'lazy' && img.decoding === 'async')).toBe(true)
    expect(imgs.map((img) => img.alt)).toEqual(['第 1 頁', '第 2 頁', '第 3 頁'])
  })

  it('已知尺寸的頁面預留比例，未知尺寸的交給 CSS 預設', () => {
    handle = mountReader(CHAPTER)
    const imgs = [...handle.host.shadowRoot!.querySelectorAll<HTMLImageElement>('img')]
    expect(imgs[0]!.getAttribute('width')).toBe('800')
    expect(imgs[0]!.getAttribute('height')).toBe('1200')
    expect(imgs[1]!.hasAttribute('width')).toBe(false)
    expect(imgs[1]!.style.aspectRatio).toBe('')
  })

  it('鎖住原站：<html> 加屬性、插入一支 data-comicflow 樣式，原站 DOM 不動', () => {
    const before = document.body.innerHTML
    handle = mountReader(CHAPTER)
    expect(document.documentElement.hasAttribute(ACTIVE_ATTR)).toBe(true)
    expect(lockStyles()).toHaveLength(1)
    expect(lockStyles()[0]!.textContent).toMatch(/overflow:\s*hidden\s*!important/)
    expect(document.body.innerHTML).toBe(before)
    expect(isPageLocked()).toBe(true)
  })

  it('焦點落在捲動容器，鍵盤可直接捲動', () => {
    handle = mountReader(CHAPTER)
    const viewport = handle.host.shadowRoot!.querySelector('.cf-viewport')
    expect(handle.host.shadowRoot!.activeElement).toBe(viewport)
  })
})

describe('reader.css', () => {
  it('host 蓋住整個視窗、在最上層，閱讀畫布零陰影', () => {
    handle = mountReader(CHAPTER)
    const css = handle.host.shadowRoot!.querySelector('style')!.textContent!
    expect(css).toMatch(/:host\s*{[^}]*all: initial !important/)
    expect(css).toMatch(/position: fixed !important/)
    expect(css).toMatch(/z-index: 2147483647 !important/)
    expect(css).not.toMatch(/box-shadow/)
  })
})

describe('ReaderHandle.destroy', () => {
  it('移除 host、屬性與樣式，並還原原站捲動位置', () => {
    setScroll(40, 1234)
    const before = document.documentElement.outerHTML
    handle = mountReader(CHAPTER)
    setScroll(0, 0)

    handle.destroy()
    expect(document.querySelector(HOST_TAG)).toBeNull()
    expect(document.documentElement.hasAttribute(ACTIVE_ATTR)).toBe(false)
    expect(lockStyles()).toHaveLength(0)
    expect(isPageLocked()).toBe(false)
    expect(document.documentElement.outerHTML).toBe(before)
    expect(scrollTo).toHaveBeenCalledWith({ left: 40, top: 1234, behavior: 'instant' })
  })

  it('重複呼叫不出錯，也不重複捲動', () => {
    handle = mountReader(CHAPTER)
    handle.destroy()
    handle.destroy()
    expect(scrollTo).toHaveBeenCalledTimes(1)
  })

  it('可再次掛載', () => {
    mountReader(CHAPTER).destroy()
    handle = mountReader(CHAPTER)
    expect(document.querySelectorAll(HOST_TAG)).toHaveLength(1)
    expect(lockStyles()).toHaveLength(1)
  })
})
