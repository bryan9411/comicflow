import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'
import { getRule } from '@/src/core/site-registry'
import { DEFAULT_SETTINGS } from '@/src/core/settings-schema'
import type { ChapterData, SiteRule } from '@/src/core/types'
import { CHAPTER_END_HINT_DURATION, createController } from '@/src/reader/controller'
import type { Layout } from '@/src/reader/layouts/types'
import {
  PICKER_HOST_TAG,
  PICKER_MESSAGE,
  PICKER_NO_SRC_MESSAGE,
  PICKER_SAVE_FAILED_MESSAGE,
  pickableImageAt,
  ruleImages,
  startPicker,
  type Picker,
  type PickerOptions,
} from '@/src/reader/picker'

const ORIGIN = 'https://comic.example'
const BASE = `${ORIGIN}/read/5`

/** jsdom 沒有版面：給圖片一個固定的顯示寬度。 */
function sized(img: HTMLImageElement, width: number): HTMLImageElement {
  img.getBoundingClientRect = () =>
    ({ left: 0, top: 0, right: width, bottom: 400, width, height: 400, x: 0, y: 0 }) as DOMRect
  return img
}

function setupPage(): {
  pages: HTMLImageElement[]
  avatar: HTMLImageElement
  link: HTMLAnchorElement
} {
  document.body.innerHTML = `
    <header><img class="logo" src="/logo.png"></header>
    <main id="reader">
      <div class="page-item"><a href="/next"><img src="/p/1.jpg"></a></div>
      <div class="page-item"><img src="/p/2.jpg"></div>
      <div class="page-item"><img src="/p/3.jpg"></div>
    </main>
    <aside><img class="avatar" src="/u.png"></aside>
  `
  const pages = [...document.querySelectorAll<HTMLImageElement>('main img')].map((img) =>
    sized(img, 720),
  )
  const avatar = sized(document.querySelector<HTMLImageElement>('.avatar')!, 48)
  return { pages, avatar, link: document.querySelector('a')! }
}

function hostEl(): HTMLElement | null {
  return document.querySelector(PICKER_HOST_TAG)
}

function messageText(): string {
  return hostEl()?.shadowRoot?.querySelector('.cf-picker-message')?.textContent ?? ''
}

function click(target: Element, button = 0): MouseEvent {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true, composed: true, button })
  target.dispatchEvent(event)
  return event
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

/** 每個測試結束時都要結束 picker，否則殘留的監聽會攔下下一個測試的事件。 */
const started: Picker[] = []

function start(target: () => Element | null, overrides: Partial<PickerOptions> = {}) {
  const onPick = vi.fn()
  const onCancel = vi.fn()
  const picker = startPicker(document, {
    origin: ORIGIN,
    baseUrl: BASE,
    onPick,
    onCancel,
    hitTest: () => {
      const el = target()
      return el ? [el, document.body, document.documentElement] : []
    },
    ...overrides,
  })
  started.push(picker)
  return { picker, onPick, onCancel }
}

beforeEach(() => {
  fakeBrowser.reset()
})

afterEach(() => {
  for (const picker of started.splice(0)) picker.destroy()
  document.body.innerHTML = ''
})

describe('pickableImageAt', () => {
  it('取最上層的 <img>，略過蓋在上面的元素與寬度不足的圖', () => {
    const { pages, avatar } = setupPage()
    const overlay = document.createElement('div')
    expect(pickableImageAt([overlay, pages[1]!, document.body])).toBe(pages[1])
    expect(pickableImageAt([avatar, pages[0]!])).toBe(pages[0])
    expect(pickableImageAt([avatar, overlay])).toBeNull()
  })
})

describe('ruleImages', () => {
  it('依文件順序取回規則選到的圖片元素', () => {
    const { pages } = setupPage()
    const rule: SiteRule = {
      containerSelector: 'main#reader',
      imageSelector: ':scope > div.page-item img',
    }
    expect(ruleImages(document, rule)).toEqual(pages)
  })

  it('選擇器無效時回傳空陣列', () => {
    setupPage()
    expect(ruleImages(document, { containerSelector: '[[', imageSelector: 'img' })).toEqual([])
  })
})

describe('startPicker', () => {
  it('顯示提示條；高亮層不攔截滑鼠', () => {
    setupPage()
    start(() => null)
    const host = hostEl()
    expect(host).not.toBeNull()
    expect(messageText()).toBe(PICKER_MESSAGE)
    expect(host!.shadowRoot!.querySelector('style')!.textContent).toContain('pointer-events: none')
  })

  it('點擊漫畫圖：攔下原站連結、產生並儲存規則，結束並回報張數', async () => {
    const { pages, link } = setupPage()
    const linkClicked = vi.fn()
    link.addEventListener('click', linkClicked)
    const { picker, onPick, onCancel } = start(() => pages[0]!)

    const event = click(pages[0]!)
    expect(event.defaultPrevented).toBe(true)
    expect(linkClicked).not.toHaveBeenCalled()

    await flush()
    const saved = await getRule(ORIGIN)
    expect(saved).toEqual({
      containerSelector: '#reader',
      imageSelector: ':scope > div.page-item img',
    })
    expect(onPick).toHaveBeenCalledWith({ rule: saved, count: 3 })
    expect(onCancel).not.toHaveBeenCalled()
    expect(picker.active).toBe(false)
    expect(hostEl()).toBeNull()
  })

  it('點在小圖或非圖片上不產生規則', async () => {
    const { avatar } = setupPage()
    const save = vi.fn(() => Promise.resolve())
    const { picker, onPick } = start(() => avatar, { save })
    click(avatar)
    await flush()
    expect(save).not.toHaveBeenCalled()
    expect(onPick).not.toHaveBeenCalled()
    expect(picker.active).toBe(true)
  })

  it('右鍵不點選', async () => {
    const { pages } = setupPage()
    const save = vi.fn(() => Promise.resolve())
    start(() => pages[0]!, { save })
    click(pages[0]!, 2)
    await flush()
    expect(save).not.toHaveBeenCalled()
  })

  it('圖片還沒有網址時提示，不儲存', async () => {
    document.body.innerHTML = '<main><div><img data-src=""></div></main>'
    const img = sized(document.querySelector('img')!, 720)
    const save = vi.fn(() => Promise.resolve())
    const { picker } = start(() => img, { save })
    click(img)
    await flush()
    expect(save).not.toHaveBeenCalled()
    expect(messageText()).toBe(PICKER_NO_SRC_MESSAGE)
    expect(picker.active).toBe(true)
  })

  it('儲存失敗時提示，可以再點一次', async () => {
    const { pages } = setupPage()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const save = vi
      .fn<NonNullable<PickerOptions['save']>>()
      .mockRejectedValueOnce(new Error('quota'))
      .mockResolvedValueOnce()
    const { onPick } = start(() => pages[1]!, { save })
    click(pages[1]!)
    await flush()
    expect(messageText()).toBe(PICKER_SAVE_FAILED_MESSAGE)
    expect(onPick).not.toHaveBeenCalled()

    click(pages[1]!)
    await flush()
    expect(onPick).toHaveBeenCalledTimes(1)
  })

  it('Esc 取消：移除所有暫時元素與監聽，不儲存', async () => {
    const { pages, link } = setupPage()
    const save = vi.fn(() => Promise.resolve())
    const { picker, onPick, onCancel } = start(() => pages[0]!, { save })

    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    window.dispatchEvent(esc)
    expect(esc.defaultPrevented).toBe(true)
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(picker.active).toBe(false)
    expect(hostEl()).toBeNull()

    // 監聽已移除：之後的點擊照常傳給原站
    const linkClicked = vi.fn((e: Event) => e.preventDefault())
    link.addEventListener('click', linkClicked)
    click(pages[0]!)
    await flush()
    expect(linkClicked).toHaveBeenCalledTimes(1)
    expect(save).not.toHaveBeenCalled()
    expect(onPick).not.toHaveBeenCalled()

    // 已結束後再按 Esc 不再回報
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('提示條上的「取消」與 Esc 相同', () => {
    setupPage()
    const { onCancel } = start(() => null)
    const cancel = hostEl()!.shadowRoot!.querySelector<HTMLButtonElement>('.cf-picker-cancel')!
    expect(cancel.textContent).toContain('取消')
    cancel.click()
    expect(onCancel).toHaveBeenCalledTimes(1)
    expect(hostEl()).toBeNull()
  })

  it('destroy 結束且不回報', () => {
    setupPage()
    const { picker, onCancel } = start(() => null)
    picker.destroy()
    picker.destroy()
    expect(hostEl()).toBeNull()
    expect(onCancel).not.toHaveBeenCalled()
  })
})

describe('閱讀器改用新規則（controller.replace／notify）', () => {
  const chapter = (n: number): ChapterData => ({
    title: '測試漫畫',
    pages: Array.from({ length: n }, (_, index) => ({ index, src: `${BASE}/${index}.jpg` })),
    source: 'custom',
  })

  function setup() {
    const viewport = document.createElement('div')
    const mount = vi.fn(() => ({ host: {} as HTMLElement, viewport, destroy: vi.fn() }))
    const layout: Layout = {
      render: vi.fn(),
      update: vi.fn(),
      goTo: vi.fn(),
      next: vi.fn(),
      prev: vi.fn(),
      currentPage: vi.fn(() => []),
      destroy: vi.fn(),
    }
    const c = createController(
      { kind: 'images', chapter: { ...chapter(2), source: 'generic' } },
      {
        mount,
        createLayout: () => layout,
        loadSettings: () => Promise.resolve(DEFAULT_SETTINGS),
        subscribeSettings: () => () => {},
        hud: () => ({
          element: document.createElement('nav'),
          visible: true,
          update: vi.fn(),
          reveal: vi.fn(),
          destroy: vi.fn(),
        }),
      },
    )
    return { c, mount, viewport, layout }
  }

  it('replace 先退出，再進入時掛上新結果', () => {
    const { c, mount } = setup()
    c.enter()
    const next = chapter(5)
    c.replace({ kind: 'images', chapter: next })
    expect(c.active).toBe(false)
    expect(c.result).toEqual({ kind: 'images', chapter: next })
    c.enter()
    expect(mount).toHaveBeenLastCalledWith(next, document)
  })

  it('notify 等版面建立後才顯示並取代版面的提示，2 秒後淡出移除；未進入時回傳 false', async () => {
    vi.useFakeTimers()
    try {
      const { c, viewport, layout } = setup()
      // 版面渲染時自己也會放一則頂部提示（例如條漫的統一寬度提示）
      vi.mocked(layout.render).mockImplementation(() => {
        const own = document.createElement('div')
        own.className = 'cf-hint'
        own.textContent = '統一圖片寬度'
        viewport.append(own)
      })
      expect(c.notify('已記住規則：找到 5 張圖片')).toBe(false)
      c.enter()
      expect(c.notify('已記住規則：找到 5 張圖片')).toBe(true)
      expect(viewport.querySelector('.cf-hint')).toBeNull()
      await vi.advanceTimersByTimeAsync(0)
      const hints = viewport.querySelectorAll('.cf-hint')
      expect(hints).toHaveLength(1)
      expect(hints[0]!.textContent).toBe('已記住規則：找到 5 張圖片')
      vi.advanceTimersByTime(CHAPTER_END_HINT_DURATION + 500)
      expect(viewport.querySelector('.cf-hint')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
})
