import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '@/src/core/settings-schema'
import type { PageImage } from '@/src/core/types'
import { createStripLayout } from '@/src/reader/layouts/strip'
import {
  createImageReleaser,
  lockSize,
  RELEASE_MIN_PAGES,
  RELEASE_ROOT_MARGIN,
  releaseImage,
  restoreImage,
  shouldRelease,
  type ReleasablePage,
} from '@/src/reader/virtualize'

/** jsdom 沒有 IntersectionObserver；記下所有實例，由測試手動觸發。 */
class FakeObserver {
  static all: FakeObserver[] = []
  targets: Element[] = []
  disconnected = false
  constructor(
    readonly callback: IntersectionObserverCallback,
    readonly options: IntersectionObserverInit,
  ) {
    FakeObserver.all.push(this)
  }
  observe(el: Element): void {
    this.targets.push(el)
  }
  disconnect(): void {
    this.disconnected = true
  }
  /** 模擬某些頁面進入或離開範圍。 */
  fire(changes: Record<number, boolean>): void {
    const entries = Object.entries(changes).map(([index, isIntersecting]) => ({
      target: this.targets[Number(index)]!,
      isIntersecting,
    }))
    this.callback(entries as IntersectionObserverEntry[], this as unknown as IntersectionObserver)
  }
}

const releaseObservers = () =>
  FakeObserver.all.filter((o) => o.options.rootMargin === RELEASE_ROOT_MARGIN)

/** 模擬圖片已載入完成的自然尺寸。 */
function setNatural(img: HTMLImageElement, width: number, height: number): void {
  Object.defineProperties(img, {
    naturalWidth: { value: width, configurable: true },
    naturalHeight: { value: height, configurable: true },
  })
}

function makePages(count: number, sized: (index: number) => boolean = () => true) {
  return Array.from({ length: count }, (_, index): ReleasablePage => {
    const target = document.createElement('div')
    const img = document.createElement('img')
    if (sized(index)) {
      img.width = 800
      img.height = 1200
    }
    const src = `https://example.com/${index + 1}.jpg`
    img.src = src
    target.append(img)
    return { target, img, src }
  })
}

let root: HTMLElement

beforeEach(() => {
  FakeObserver.all = []
  vi.stubGlobal('IntersectionObserver', FakeObserver)
  root = document.createElement('div')
  document.body.append(root)
})

afterEach(() => {
  root.remove()
  vi.unstubAllGlobals()
})

describe('shouldRelease', () => {
  it(`超過 ${RELEASE_MIN_PAGES} 頁才釋放`, () => {
    expect(shouldRelease(RELEASE_MIN_PAGES)).toBe(false)
    expect(shouldRelease(RELEASE_MIN_PAGES + 1)).toBe(true)
  })
})

describe('lockSize / releaseImage / restoreImage', () => {
  it('已有寬高屬性時直接釋放，保留佔位尺寸', () => {
    const img = document.createElement('img')
    img.width = 800
    img.height = 1200
    img.src = 'https://example.com/1.jpg'
    expect(releaseImage(img)).toBe(true)
    expect(img.hasAttribute('src')).toBe(false)
    expect(img.getAttribute('width')).toBe('800')
    expect(img.getAttribute('height')).toBe('1200')
  })

  it('尺寸未知時用載入後的自然尺寸補上佔位', () => {
    const img = document.createElement('img')
    img.src = 'https://example.com/1.jpg'
    setNatural(img, 720, 4000)
    expect(lockSize(img)).toBe(true)
    expect(img.getAttribute('width')).toBe('720')
    expect(img.getAttribute('height')).toBe('4000')
    expect(img.style.aspectRatio).toContain('720 / 4000')
  })

  it('尺寸完全未知時不釋放，避免版面跳動', () => {
    const img = document.createElement('img')
    img.src = 'https://example.com/1.jpg'
    expect(releaseImage(img)).toBe(false)
    expect(img.getAttribute('src')).toBe('https://example.com/1.jpg')
  })

  it('還原時重新設定 src；已有 src 時不重設', () => {
    const img = document.createElement('img')
    img.width = 800
    img.height = 1200
    releaseImage(img)
    restoreImage(img, 'https://example.com/1.jpg')
    expect(img.getAttribute('src')).toBe('https://example.com/1.jpg')
    restoreImage(img, 'https://example.com/other.jpg')
    expect(img.getAttribute('src')).toBe('https://example.com/1.jpg')
  })
})

describe('createImageReleaser', () => {
  it(`不超過 ${RELEASE_MIN_PAGES} 頁時不建立觀察器`, () => {
    const pages = makePages(RELEASE_MIN_PAGES)
    createImageReleaser(root, pages).destroy()
    expect(FakeObserver.all).toHaveLength(0)
    expect(pages.every((p) => p.img.hasAttribute('src'))).toBe(true)
  })

  it('以視窗上下各 3 倍高度為範圍觀察所有頁面', () => {
    const pages = makePages(40)
    createImageReleaser(root, pages)
    const [observer] = FakeObserver.all
    expect(observer!.options).toMatchObject({ root, rootMargin: '300% 0px' })
    expect(observer!.targets).toEqual(pages.map((p) => p.target))
  })

  it('離開範圍移除 src、回到範圍重新掛上', () => {
    const pages = makePages(40)
    createImageReleaser(root, pages)
    const observer = FakeObserver.all[0]!
    observer.fire({ 0: false, 1: false, 35: true })
    expect(pages[0]!.img.hasAttribute('src')).toBe(false)
    expect(pages[1]!.img.hasAttribute('src')).toBe(false)
    expect(pages[35]!.img.getAttribute('src')).toBe(pages[35]!.src)

    observer.fire({ 0: true })
    expect(pages[0]!.img.getAttribute('src')).toBe(pages[0]!.src)
    expect(pages[1]!.img.hasAttribute('src')).toBe(false)
  })

  it('尺寸未知且未載入的頁面離開範圍時保留 src', () => {
    const pages = makePages(40, (index) => index !== 2)
    createImageReleaser(root, pages)
    FakeObserver.all[0]!.fire({ 2: false, 3: false })
    expect(pages[2]!.img.getAttribute('src')).toBe(pages[2]!.src)
    expect(pages[3]!.img.hasAttribute('src')).toBe(false)
  })

  it('銷毀後中斷觀察', () => {
    const releaser = createImageReleaser(root, makePages(40))
    releaser.destroy()
    expect(FakeObserver.all[0]!.disconnected).toBe(true)
  })
})

describe('條漫模式整合', () => {
  const pagesOf = (count: number): PageImage[] =>
    Array.from({ length: count }, (_, index) => ({
      index,
      src: `https://example.com/${index + 1}.jpg`,
      width: 800,
      height: 1200,
    }))

  it('長篇條漫：遠處頁面釋放後保留佔位，捲回來重新載入；重新渲染與銷毀時中斷觀察', () => {
    const layout = createStripLayout(root)
    layout.render(pagesOf(40), DEFAULT_SETTINGS)
    const imgs = [...root.querySelectorAll<HTMLImageElement>('.cf-page > img')]
    const [observer] = releaseObservers()
    expect(observer!.targets).toHaveLength(40)

    observer!.fire({ 0: false })
    expect(imgs[0]!.hasAttribute('src')).toBe(false)
    expect(imgs[0]!.style.aspectRatio).toContain('800 / 1200')
    observer!.fire({ 0: true })
    expect(imgs[0]!.getAttribute('src')).toBe('https://example.com/1.jpg')

    layout.render(pagesOf(40), DEFAULT_SETTINGS)
    expect(observer!.disconnected).toBe(true)
    const second = releaseObservers()[1]!
    layout.destroy()
    expect(second.disconnected).toBe(true)
  })

  it(`短篇條漫（${RELEASE_MIN_PAGES} 頁以下）不做釋放`, () => {
    const layout = createStripLayout(root)
    layout.render(pagesOf(RELEASE_MIN_PAGES), DEFAULT_SETTINGS)
    expect(releaseObservers()).toHaveLength(0)
    layout.destroy()
  })
})
