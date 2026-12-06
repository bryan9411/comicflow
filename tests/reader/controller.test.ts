import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS, type Settings } from '@/src/core/settings-schema'
import type { ChapterData, DetectResult } from '@/src/core/types'
import { createController, createLayoutFor, type ControllerOptions } from '@/src/reader/controller'
import {
  NEXT_CHAPTER_EVENT,
  type NextChapterOptions,
  type NextChapterStatus,
} from '@/src/preload/next-chapter'
import type { DegradeHandle, DegradeOptions } from '@/src/reader/degrade'
import { PAGE_CHANGE_EVENT, type Layout } from '@/src/reader/layouts/types'
import type { ReaderHandle } from '@/src/reader/mount'

const CHAPTER: ChapterData = {
  title: '測試漫畫',
  pages: [{ index: 0, src: 'https://example.com/1.jpg' }],
  source: 'generic',
}

const viewport = document.createElement('div')

function fakeMount() {
  const destroy = vi.fn()
  const mount = vi.fn<(chapter: ChapterData) => ReaderHandle>(() => ({
    host: {} as HTMLElement,
    viewport,
    destroy,
  }))
  return { mount, destroy }
}

function fakeLayout(): Layout {
  return {
    render: vi.fn(),
    update: vi.fn(),
    goTo: vi.fn(),
    next: vi.fn(),
    prev: vi.fn(),
    currentPage: vi.fn(() => []),
    destroy: vi.fn(),
  }
}

/** 測試用的設定讀取與版面建立；預設立即讀到預設設定。 */
function layoutOptions(settings: Promise<Settings> = Promise.resolve(DEFAULT_SETTINGS)) {
  const layout = fakeLayout()
  const createLayout = vi.fn<NonNullable<ControllerOptions['createLayout']>>(() => layout)
  return { layout, createLayout, loadSettings: () => settings }
}

/** 可手動觸發的設定訂閱。 */
function fakeSubscription() {
  let listener: ((settings: Settings) => void) | null = null
  const unsubscribe = vi.fn(() => (listener = null))
  const subscribeSettings = vi.fn((cb: (settings: Settings) => void) => {
    listener = cb
    return unsubscribe
  })
  return { subscribeSettings, unsubscribe, emit: (s: Settings) => listener?.(s) }
}

/** 等待讀取設定的 promise 鏈完成。 */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('createController', () => {
  it('enter 掛載、exit 卸下，active 跟著變', () => {
    const { mount, destroy } = fakeMount()
    const c = createController({ kind: 'images', chapter: CHAPTER }, { mount, ...layoutOptions() })
    expect(c.active).toBe(false)

    expect(c.enter()).toEqual({ ok: true })
    expect(c.active).toBe(true)
    expect(mount).toHaveBeenCalledWith(CHAPTER, document)

    expect(c.exit()).toEqual({ ok: true })
    expect(c.active).toBe(false)
    expect(destroy).toHaveBeenCalledTimes(1)
  })

  it('重複 enter 不重複掛載；未進入時 exit 不出錯', () => {
    const { mount, destroy } = fakeMount()
    const c = createController({ kind: 'images', chapter: CHAPTER }, { mount, ...layoutOptions() })
    expect(c.exit()).toEqual({ ok: true })
    c.enter()
    c.enter()
    expect(mount).toHaveBeenCalledTimes(1)
    expect(destroy).not.toHaveBeenCalled()
  })

  it('退出後再次進入沿用同一份偵測結果', () => {
    const { mount } = fakeMount()
    const result: DetectResult = { kind: 'images', chapter: CHAPTER }
    const c = createController(result, { mount, ...layoutOptions() })
    c.enter()
    c.exit()
    c.enter()
    expect(mount).toHaveBeenCalledTimes(2)
    expect(mount.mock.calls[1]![0]).toBe(CHAPTER)
    expect(c.result).toBe(result)
  })

  it('toggle 在進入與退出間切換', () => {
    const { mount, destroy } = fakeMount()
    const c = createController({ kind: 'images', chapter: CHAPTER }, { mount, ...layoutOptions() })
    c.toggle()
    expect(c.active).toBe(true)
    c.toggle()
    expect(c.active).toBe(false)
    expect(destroy).toHaveBeenCalledTimes(1)
  })

  it('沒有偵測到內容時不掛載', () => {
    const { mount } = fakeMount()
    const degrade = vi.fn()
    const c = createController({ kind: 'none' }, { mount, degrade, ...layoutOptions() })
    expect(c.enter()).toEqual({ ok: false, reason: 'not-detected' })
    expect(c.active).toBe(false)
    expect(mount).not.toHaveBeenCalled()
    expect(degrade).not.toHaveBeenCalled()
  })
})

describe('閱讀版面', () => {
  it('讀到設定後依模式建立版面並渲染整話頁面；退出時銷毀版面', async () => {
    const { mount } = fakeMount()
    const settings: Settings = { ...DEFAULT_SETTINGS, stripWidth: 900 }
    const opts = layoutOptions(Promise.resolve(settings))
    const c = createController({ kind: 'images', chapter: CHAPTER }, { mount, ...opts })

    c.enter()
    expect(c.layout).toBeNull()
    await flush()
    expect(opts.createLayout).toHaveBeenCalledWith('strip', viewport)
    expect(c.layout).toBe(opts.layout)
    expect(opts.layout.render).toHaveBeenCalledWith(CHAPTER.pages, settings)

    c.exit()
    expect(opts.layout.destroy).toHaveBeenCalledTimes(1)
    expect(c.layout).toBeNull()
  })

  it('設定讀到前就退出時不建立版面', async () => {
    const { mount } = fakeMount()
    let resolveSettings!: (s: Settings) => void
    const opts = layoutOptions(new Promise((resolve) => (resolveSettings = resolve)))
    const c = createController({ kind: 'images', chapter: CHAPTER }, { mount, ...opts })

    c.enter()
    c.exit()
    resolveSettings(DEFAULT_SETTINGS)
    await flush()
    expect(opts.createLayout).not.toHaveBeenCalled()
  })

  it('讀取設定失敗時改用預設設定', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { mount } = fakeMount()
    const opts = layoutOptions(Promise.reject(new Error('storage')))
    const c = createController({ kind: 'images', chapter: CHAPTER }, { mount, ...opts })

    c.enter()
    await flush()
    expect(opts.layout.render).toHaveBeenCalledWith(CHAPTER.pages, DEFAULT_SETTINGS)
    vi.restoreAllMocks()
  })
})

describe('Canvas 站', () => {
  it('進入降級模式而不掛覆蓋層，帶上適配器的 purifySelectors 與閱讀畫布', () => {
    document.body.innerHTML = `<main><canvas width="800" height="1150"></canvas><canvas width="20" height="20"></canvas></main>`
    const { mount } = fakeMount()
    const exit = vi.fn()
    const degrade = vi.fn<(doc: Document, options: DegradeOptions) => DegradeHandle>(() => ({
      exit,
      setDarkBackground: vi.fn(),
    }))
    const c = createController(
      { kind: 'canvas', title: 't' },
      { mount, degrade, purifySelectors: ['.site-bar'], ...layoutOptions() },
    )

    expect(c.enter()).toEqual({ ok: true })
    expect(c.active).toBe(true)
    expect(c.degraded).toBe(true)
    expect(mount).not.toHaveBeenCalled()
    const options = degrade.mock.calls[0]![1]
    expect(options.purifySelectors).toEqual(['.site-bar'])
    expect(options.canvases).toEqual([document.querySelector('canvas')])

    c.toggle()
    expect(exit).toHaveBeenCalledTimes(1)
    expect(c.active).toBe(false)
    expect(c.degraded).toBe(false)
  })
})

describe('createLayoutFor', () => {
  it('依模式建立對應的版面', () => {
    // jsdom 沒有 IntersectionObserver（條漫模式用）
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe() {}
        disconnect() {}
      },
    )
    const el = document.createElement('div')
    el.scrollTo = vi.fn()
    for (const [mode, cls] of [
      ['strip', 'cf-strip'],
      ['single', 'cf-single'],
      ['spread', 'cf-spread'],
    ] as const) {
      const layout = createLayoutFor(mode, el)
      layout.render(CHAPTER.pages, { ...DEFAULT_SETTINGS, mode })
      expect(el.firstElementChild?.className).toBe(cls)
      layout.destroy()
    }
    vi.unstubAllGlobals()
  })
})

describe('設定變更', () => {
  function setup(initial: Settings = DEFAULT_SETTINGS) {
    const { mount } = fakeMount()
    const sub = fakeSubscription()
    const layouts: Layout[] = []
    const createLayout = vi.fn<NonNullable<ControllerOptions['createLayout']>>(() => {
      const layout = fakeLayout()
      layouts.push(layout)
      return layout
    })
    const c = createController(
      { kind: 'images', chapter: CHAPTER },
      { mount, createLayout, loadSettings: () => Promise.resolve(initial), ...sub },
    )
    return { c, sub, layouts, createLayout }
  }

  it('切換閱讀模式時重建版面並跳回目前頁', async () => {
    const { c, sub, layouts, createLayout } = setup()
    c.enter()
    await flush()
    vi.mocked(layouts[0]!.currentPage).mockReturnValue([7])

    const single: Settings = { ...DEFAULT_SETTINGS, mode: 'single' }
    sub.emit(single)
    expect(layouts[0]!.destroy).toHaveBeenCalledTimes(1)
    expect(createLayout).toHaveBeenLastCalledWith('single', viewport)
    expect(layouts[1]!.render).toHaveBeenCalledWith(CHAPTER.pages, single)
    expect(layouts[1]!.goTo).toHaveBeenCalledWith(7)
    expect(c.layout).toBe(layouts[1])
  })

  it('模式不變時只套用設定，不重建版面', async () => {
    const { c, sub, layouts, createLayout } = setup()
    c.enter()
    await flush()
    const wider: Settings = { ...DEFAULT_SETTINGS, stripWidth: 1000 }
    sub.emit(wider)
    expect(createLayout).toHaveBeenCalledTimes(1)
    expect(layouts[0]!.update).toHaveBeenCalledWith(wider)
  })

  it('讀取設定期間收到的變更優先於讀到的舊設定', async () => {
    const { c, sub, layouts, createLayout } = setup()
    c.enter()
    const single: Settings = { ...DEFAULT_SETTINGS, mode: 'single' }
    sub.emit(single)
    await flush()
    expect(createLayout).toHaveBeenCalledTimes(1)
    expect(createLayout).toHaveBeenCalledWith('single', viewport)
    expect(layouts[0]!.render).toHaveBeenCalledWith(CHAPTER.pages, single)
    expect(layouts[0]!.goTo).not.toHaveBeenCalled()
  })

  it('退出時取消訂閱，之後的變更不再處理', async () => {
    const { c, sub, createLayout } = setup()
    c.enter()
    await flush()
    c.exit()
    expect(sub.unsubscribe).toHaveBeenCalledTimes(1)
    sub.emit({ ...DEFAULT_SETTINGS, mode: 'single' })
    expect(createLayout).toHaveBeenCalledTimes(1)
  })
})

describe('局部放大', () => {
  async function setup() {
    const { mount } = fakeMount()
    const sub = fakeSubscription()
    const zoom = { state: { scale: 2, x: 0, y: 0 }, reset: vi.fn(), destroy: vi.fn() }
    const createZoom = vi.fn(() => zoom)
    const { layout, createLayout, loadSettings } = layoutOptions()
    vi.mocked(layout.currentPage).mockReturnValue([0, 1])
    const c = createController(
      { kind: 'images', chapter: { ...CHAPTER, pages: [...CHAPTER.pages, ...CHAPTER.pages] } },
      { mount, createLayout, loadSettings, zoom: createZoom, ...sub },
    )
    c.enter()
    await flush()
    zoom.reset.mockClear()
    return { c, sub, zoom, createZoom, layout }
  }

  it('進入時在閱讀器容器上建立，退出時移除', async () => {
    const { c, zoom, createZoom } = await setup()
    expect(createZoom).toHaveBeenCalledWith(viewport)
    c.exit()
    expect(zoom.destroy).toHaveBeenCalledTimes(1)
  })

  it('翻頁前還原為 1 倍；捲動快捷鍵不還原', async () => {
    const { c, zoom, layout } = await setup()
    Object.defineProperty(viewport, 'clientHeight', { value: 800, configurable: true })
    viewport.scrollBy = vi.fn()
    c.navigate('scrollDown')
    expect(viewport.scrollBy).toHaveBeenCalled()
    expect(zoom.reset).not.toHaveBeenCalled()
    Reflect.deleteProperty(viewport, 'clientHeight')
    Reflect.deleteProperty(viewport, 'scrollBy')
    c.navigate('prev')
    expect(zoom.reset).toHaveBeenCalledTimes(1)
    expect(zoom.reset.mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(layout.goTo).mock.invocationCallOrder[0] ?? Infinity,
    )
  })

  it('套用設定與切換模式時還原為 1 倍', async () => {
    const { sub, zoom } = await setup()
    sub.emit({ ...DEFAULT_SETTINGS, stripWidth: 1000 })
    expect(zoom.reset).toHaveBeenCalledTimes(1)
    sub.emit({ ...DEFAULT_SETTINGS, mode: 'single' })
    expect(zoom.reset).toHaveBeenCalledTimes(3)
  })
})

describe('底部 HUD', () => {
  async function setup() {
    const { mount } = fakeMount()
    const sub = fakeSubscription()
    const hud = {
      element: document.createElement('nav'),
      visible: true,
      update: vi.fn(),
      reveal: vi.fn(),
      destroy: vi.fn(),
    }
    const createHud = vi.fn<NonNullable<ControllerOptions['hud']>>(() => hud)
    const { layout, createLayout, loadSettings } = layoutOptions()
    vi.mocked(layout.currentPage).mockReturnValue([0])
    const c = createController(
      { kind: 'images', chapter: { ...CHAPTER, pages: [...CHAPTER.pages, ...CHAPTER.pages] } },
      { mount, createLayout, loadSettings, hud: createHud, ...sub },
    )
    c.enter()
    await flush()
    return { c, sub, hud, createHud, layout }
  }

  it('版面建立時以目前設定掛上，退出時移除', async () => {
    const { c, hud, createHud } = await setup()
    expect(createHud).toHaveBeenCalledTimes(1)
    expect(createHud.mock.calls[0]![0]).toBe(viewport)
    expect(createHud.mock.calls[0]![2]).toEqual(DEFAULT_SETTINGS)
    c.exit()
    expect(hud.destroy).toHaveBeenCalledTimes(1)
  })

  it('設定變更時更新，切換模式不重建 HUD', async () => {
    const { sub, hud, createHud } = await setup()
    const single: Settings = { ...DEFAULT_SETTINGS, mode: 'single' }
    sub.emit(single)
    const ltr: Settings = { ...single, direction: 'ltr' }
    sub.emit(ltr)
    expect(createHud).toHaveBeenCalledTimes(1)
    expect(hud.update).toHaveBeenNthCalledWith(1, single)
    expect(hud.update).toHaveBeenNthCalledWith(2, ltr)
  })

  it('翻頁與捲動時淡入', async () => {
    const { c, hud, layout } = await setup()
    c.navigate('next')
    expect(hud.reveal).toHaveBeenCalledTimes(1)
    expect(layout.next).toHaveBeenCalledTimes(1)
  })

  it('HUD 的翻頁按鈕走同一套翻頁邏輯', async () => {
    const { createHud, layout } = await setup()
    createHud.mock.calls[0]![3].onNavigate('next')
    expect(layout.next).toHaveBeenCalledTimes(1)
  })
})

describe('節制預載', () => {
  const PAGES = Array.from({ length: 6 }, (_, index) => ({
    index,
    src: `https://example.com/${index + 1}.jpg`,
  }))

  async function setup() {
    const { mount } = fakeMount()
    const sub = fakeSubscription()
    const queue = { setWindow: vi.fn(), setMax: vi.fn(), destroy: vi.fn(), pending: 0 }
    const preload = vi.fn<NonNullable<ControllerOptions['preload']>>(() => queue)
    const { layout, createLayout, loadSettings } = layoutOptions()
    const c = createController(
      { kind: 'images', chapter: { ...CHAPTER, pages: PAGES } },
      { mount, createLayout, loadSettings, preload, ...sub },
    )
    c.enter()
    await flush()
    const pageChange = (pages: number[]) =>
      viewport.dispatchEvent(new CustomEvent(PAGE_CHANGE_EVENT, { detail: { pages } }))
    return { c, sub, queue, preload, createLayout, layout, pageChange }
  }

  it('依讀到的設定設定上限，翻頁時預載目前頁之後的圖片', async () => {
    const { queue, pageChange } = await setup()
    expect(queue.setMax).toHaveBeenLastCalledWith(DEFAULT_SETTINGS.preloadCount)

    pageChange([0])
    expect(queue.setWindow).toHaveBeenLastCalledWith(PAGES.slice(1, 4).map((p) => p.src))

    // 雙頁並排：從這組較後面的那一頁之後開始；配對完成前（空陣列）不更新
    pageChange([2, 3])
    expect(queue.setWindow).toHaveBeenLastCalledWith(PAGES.slice(4, 6).map((p) => p.src))
    queue.setWindow.mockClear()
    pageChange([])
    expect(queue.setWindow).not.toHaveBeenCalled()
  })

  it('preloadCount 變更時更新上限', async () => {
    const { queue, sub } = await setup()
    sub.emit({ ...DEFAULT_SETTINGS, preloadCount: 3 })
    expect(queue.setMax).toHaveBeenLastCalledWith(3)
  })

  it('預載取得的尺寸在重建版面時帶入，不改動偵測結果', async () => {
    const { c, sub, preload, layout } = await setup()
    preload.mock.calls[0]![0].onLoad!(PAGES[2]!.src, { width: 1600, height: 1200 })
    sub.emit({ ...DEFAULT_SETTINGS, mode: 'spread' })
    const rendered = vi.mocked(layout.render).mock.lastCall![0]
    expect(rendered[2]).toEqual({ ...PAGES[2], width: 1600, height: 1200 })
    expect(c.result.kind === 'images' && c.result.chapter.pages[2]!.width).toBeUndefined()
  })

  it('退出時釋放預載並停止監聽翻頁', async () => {
    const { c, queue, pageChange } = await setup()
    c.exit()
    expect(queue.destroy).toHaveBeenCalledTimes(1)
    queue.setWindow.mockClear()
    pageChange([0])
    expect(queue.setWindow).not.toHaveBeenCalled()
  })
})

describe('下一話預取', () => {
  const PAGES = Array.from({ length: 10 }, (_, index) => ({
    index,
    src: `https://example.com/${index + 1}.jpg`,
  }))
  const NEXT = 'https://example.com/book/6.html'

  function fakePrefetcher() {
    let options: NextChapterOptions | null = null
    const prefetcher = {
      status: { url: NEXT, state: 'idle' } as NextChapterStatus | null,
      prefetch: vi.fn(),
      destroy: vi.fn(),
    }
    const nextChapter = vi.fn<NonNullable<ControllerOptions['nextChapter']>>((o) => {
      options = o
      return prefetcher
    })
    return { prefetcher, nextChapter, options: () => options! }
  }

  async function setup(settings: Settings = { ...DEFAULT_SETTINGS, mode: 'single' }) {
    const { mount } = fakeMount()
    const fake = fakePrefetcher()
    const { layout, createLayout } = layoutOptions()
    const c = createController(
      { kind: 'images', chapter: { ...CHAPTER, pages: PAGES, nextUrl: NEXT } },
      {
        mount,
        createLayout,
        loadSettings: () => Promise.resolve(settings),
        url: 'https://example.com/book/5.html',
        nextChapter: fake.nextChapter,
        adapter: { preloadReferrer: 'next-chapter' },
      },
    )
    c.enter()
    await flush()
    const pageChange = (pages: number[]) =>
      viewport.dispatchEvent(new CustomEvent(PAGE_CHANGE_EVENT, { detail: { pages } }))
    return { c, layout, pageChange, ...fake }
  }

  it('以偵測結果的下一話、目前頁網址與適配器宣告建立預取器', async () => {
    const { c, options } = await setup()
    expect(options()).toMatchObject({
      currentUrl: 'https://example.com/book/5.html',
      nextUrl: NEXT,
      preloadReferrer: 'next-chapter',
    })
    expect(c.nextChapter).toEqual({ url: NEXT, state: 'idle' })
    c.exit()
  })

  it('分頁模式進入最後 3 頁時以 preloadCount 預取', async () => {
    const { c, pageChange, prefetcher } = await setup({
      ...DEFAULT_SETTINGS,
      mode: 'single',
      preloadCount: 3,
    })
    pageChange([6])
    expect(prefetcher.prefetch).not.toHaveBeenCalled()
    pageChange([7])
    expect(prefetcher.prefetch).toHaveBeenCalledWith(3)
    c.exit()
  })

  it('條漫捲動進度 ≥ 80% 時預取', async () => {
    const { c, prefetcher } = await setup({ ...DEFAULT_SETTINGS, mode: 'strip' })
    Object.defineProperties(viewport, {
      scrollHeight: { value: 10000, configurable: true },
      clientHeight: { value: 1000, configurable: true },
      scrollTop: { value: 6000, configurable: true, writable: true },
    })
    viewport.dispatchEvent(new Event('scroll'))
    expect(prefetcher.prefetch).not.toHaveBeenCalled()
    viewport.scrollTop = 7000
    viewport.dispatchEvent(new Event('scroll'))
    expect(prefetcher.prefetch).toHaveBeenCalledWith(DEFAULT_SETTINGS.preloadCount)
    c.exit()
    for (const key of ['scrollHeight', 'clientHeight', 'scrollTop']) {
      Reflect.deleteProperty(viewport, key)
    }
  })

  it('狀態改變時在閱讀器上發出 nextchapterchange；退出後不再發出', async () => {
    const { c, options } = await setup()
    const events: NextChapterStatus[] = []
    const listener = (e: Event) => events.push((e as CustomEvent<NextChapterStatus>).detail)
    viewport.addEventListener(NEXT_CHAPTER_EVENT, listener)
    const ready: NextChapterStatus = { url: NEXT, label: '第 6 話', state: 'ready' }
    options().onChange!(ready)
    expect(events).toEqual([ready])
    c.exit()
    options().onChange!(ready)
    expect(events).toHaveLength(1)
    viewport.removeEventListener(NEXT_CHAPTER_EVENT, listener)
  })

  it('退出再進入沿用同一個預取器；換上新的偵測結果時重建', async () => {
    const { c, nextChapter, prefetcher } = await setup()
    c.exit()
    c.enter()
    expect(nextChapter).toHaveBeenCalledTimes(1)
    c.replace({ kind: 'images', chapter: { ...CHAPTER, pages: PAGES } })
    expect(prefetcher.destroy).toHaveBeenCalledTimes(1)
    expect(nextChapter).toHaveBeenCalledTimes(2)
  })
})
