import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS, type Settings } from '@/src/core/settings-schema'
import type { ChapterData, Direction, ReaderMode } from '@/src/core/types'
import {
  CHAPTER_END_HINT_DURATION,
  createController,
  type ControllerOptions,
  type ReaderController,
} from '@/src/reader/controller'
import { bindNavigationKeys, createKeyboard, type Keyboard } from '@/src/reader/keyboard'
import type { Layout } from '@/src/reader/layouts/types'
import type { ReaderHandle } from '@/src/reader/mount'
import {
  CHAPTER_END_EVENT,
  isLastPage,
  resolveAction,
  scrollDelta,
  type NavAction,
} from '@/src/reader/navigation'

describe('resolveAction', () => {
  type Row = [keys: string[], shift: boolean, strip: NavAction, ltr: NavAction, rtl: NavAction]
  const TABLE: Row[] = [
    [['ArrowRight', 'd', 'D'], false, 'next', 'next', 'prev'],
    [['ArrowLeft', 'a', 'A'], false, 'prev', 'prev', 'next'],
    [['ArrowDown', 's', 'S'], false, 'scrollDown', 'next', 'next'],
    [['ArrowUp', 'w', 'W'], false, 'scrollUp', 'prev', 'prev'],
    [[' '], false, 'pageDown', 'next', 'next'],
    [[' '], true, 'pageUp', 'prev', 'prev'],
  ]

  for (const [keys, shift, strip, ltr, rtl] of TABLE) {
    for (const key of keys) {
      const label = `${shift ? 'Shift+' : ''}${key === ' ' ? 'Space' : key}`

      it(`${label}：條漫為 ${strip}（方向不影響）`, () => {
        for (const direction of ['ltr', 'rtl'] as Direction[]) {
          expect(resolveAction(key, { mode: 'strip', direction, shift })).toBe(strip)
        }
      })

      it(`${label}：單頁／雙頁 LTR 為 ${ltr}、RTL 為 ${rtl}`, () => {
        for (const mode of ['single', 'spread'] as ReaderMode[]) {
          expect(resolveAction(key, { mode, direction: 'ltr', shift })).toBe(ltr)
          expect(resolveAction(key, { mode, direction: 'rtl', shift })).toBe(rtl)
        }
      })
    }
  }

  it('Shift 只影響空白鍵', () => {
    expect(resolveAction('D', { mode: 'strip', direction: 'rtl', shift: true })).toBe('next')
    expect(resolveAction('ArrowDown', { mode: 'single', direction: 'ltr', shift: true })).toBe(
      'next',
    )
  })

  it('其他按鍵回傳 null', () => {
    for (const key of ['v', 'Escape', 'Enter', 'PageDown', 'x', 'Spacebar']) {
      expect(resolveAction(key, { mode: 'strip', direction: 'rtl' })).toBeNull()
      expect(resolveAction(key, { mode: 'single', direction: 'ltr' })).toBeNull()
    }
  })
})

describe('scrollDelta', () => {
  it('↓↑ 為 15% 視窗高、空白鍵為 85%，翻頁動作為 0', () => {
    expect(scrollDelta('scrollDown', 1000)).toBe(150)
    expect(scrollDelta('scrollUp', 1000)).toBe(-150)
    expect(scrollDelta('pageDown', 1000)).toBe(850)
    expect(scrollDelta('pageUp', 1000)).toBe(-850)
    expect(scrollDelta('next', 1000)).toBe(0)
    expect(scrollDelta('prev', 1000)).toBe(0)
  })
})

describe('isLastPage', () => {
  it('可見頁包含最後一頁時為 true', () => {
    expect(isLastPage([9], 10)).toBe(true)
    expect(isLastPage([8, 9], 10)).toBe(true)
    expect(isLastPage([7, 8], 10)).toBe(false)
    expect(isLastPage([], 10)).toBe(false)
    expect(isLastPage([0], 0)).toBe(false)
  })
})

// ---- 控制器與按鍵分派 ----

const CHAPTER: ChapterData = {
  title: '測試漫畫',
  pages: Array.from({ length: 5 }, (_, index) => ({
    index,
    src: `https://example.com/${index}.jpg`,
  })),
  source: 'generic',
}

let viewport: HTMLElement
let layout: Layout & { visible: number[] }
let keyboard: Keyboard
let controller: ReaderController

function setScroll(top: number, client = 1000, height = 5000): void {
  Object.defineProperties(viewport, {
    scrollTop: { configurable: true, value: top },
    clientHeight: { configurable: true, value: client },
    scrollHeight: { configurable: true, value: height },
  })
}

function fakeLayout(): Layout & { visible: number[] } {
  const l = {
    visible: [0],
    render: vi.fn(),
    update: vi.fn(),
    goTo: vi.fn(),
    next: vi.fn(),
    prev: vi.fn(),
    currentPage: vi.fn(() => l.visible),
    destroy: vi.fn(),
  }
  return l
}

async function enter(
  settings: Partial<Settings>,
  { chapter = CHAPTER, ...options }: Partial<ControllerOptions> & { chapter?: ChapterData } = {},
): Promise<void> {
  controller = createController(
    { kind: 'images', chapter },
    {
      ...options,
      mount: () => ({ host: {} as HTMLElement, viewport, destroy: vi.fn() }) as ReaderHandle,
      loadSettings: () => Promise.resolve({ ...DEFAULT_SETTINGS, ...settings }),
      subscribeSettings: () => () => {},
      createLayout: () => layout,
    },
  )
  bindNavigationKeys(keyboard, controller)
  controller.enter()
  await vi.waitFor(() => expect(controller.settings).not.toBeNull())
}

function press(key: string, init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  document.body.dispatchEvent(event)
  return { prevented: event.defaultPrevented }
}

beforeEach(() => {
  viewport = document.createElement('div')
  document.body.append(viewport)
  viewport.scrollBy = vi.fn() as unknown as HTMLElement['scrollBy']
  viewport.scrollTo = vi.fn() as unknown as HTMLElement['scrollTo']
  setScroll(0)
  layout = fakeLayout()
  keyboard = createKeyboard()
})

afterEach(() => {
  controller?.exit()
  keyboard.dispose()
  viewport.remove()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('bindNavigationKeys', () => {
  it('未進入沉浸模式時不處理，按鍵交還給網頁', () => {
    controller = createController({ kind: 'images', chapter: CHAPTER })
    bindNavigationKeys(keyboard, controller)
    expect(press('ArrowRight').prevented).toBe(false)
    expect(press(' ').prevented).toBe(false)
  })

  it('Ctrl／Cmd 組合與輸入框中不處理', async () => {
    await enter({ mode: 'single', direction: 'ltr' })
    expect(press('d', { ctrlKey: true }).prevented).toBe(false)
    expect(press('ArrowRight', { metaKey: true }).prevented).toBe(false)
    const input = document.createElement('input')
    document.body.append(input)
    const event = new KeyboardEvent('keydown', { key: 'd', bubbles: true, cancelable: true })
    input.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
    input.remove()
    expect(layout.next).not.toHaveBeenCalled()
  })

  it('單頁 RTL：← 下一頁、→ 上一頁、空白鍵下一頁', async () => {
    await enter({ mode: 'single', direction: 'rtl' })
    layout.visible = [2]
    expect(press('ArrowLeft').prevented).toBe(true)
    expect(layout.next).toHaveBeenCalledTimes(1)
    press('ArrowRight')
    expect(layout.prev).toHaveBeenCalledTimes(1)
    press(' ')
    expect(layout.next).toHaveBeenCalledTimes(2)
    press(' ', { shiftKey: true })
    expect(layout.prev).toHaveBeenCalledTimes(2)
  })

  it('雙頁 LTR：→／S 下一頁、←／W 上一頁', async () => {
    await enter({ mode: 'spread', direction: 'ltr' })
    layout.visible = [1, 2]
    press('ArrowRight')
    press('s')
    expect(layout.next).toHaveBeenCalledTimes(2)
    press('ArrowLeft')
    press('W')
    expect(layout.prev).toHaveBeenCalledTimes(2)
  })

  it('條漫：→／← 交給版面的 next／prev（捲到頁面交界）', async () => {
    await enter({ mode: 'strip' })
    layout.visible = [2]
    press('d')
    expect(layout.next).toHaveBeenCalledTimes(1)
    press('a')
    expect(layout.prev).toHaveBeenCalledTimes(1)
    expect(layout.goTo).not.toHaveBeenCalled()
  })

  it('條漫：↓↑ 捲動 15%、空白鍵平滑捲動 85%；長按時不做平滑動畫', async () => {
    await enter({ mode: 'strip' })
    press('ArrowDown')
    expect(viewport.scrollBy).toHaveBeenLastCalledWith({ top: 150, behavior: 'smooth' })
    press('w')
    expect(viewport.scrollBy).toHaveBeenLastCalledWith({ top: -150, behavior: 'smooth' })
    press(' ')
    expect(viewport.scrollBy).toHaveBeenLastCalledWith({ top: 850, behavior: 'smooth' })
    press(' ', { shiftKey: true })
    expect(viewport.scrollBy).toHaveBeenLastCalledWith({ top: -850, behavior: 'smooth' })
    press('s', { repeat: true })
    press('s', { repeat: true })
    expect(viewport.scrollBy).toHaveBeenLastCalledWith({ top: 150, behavior: 'auto' })
    expect(viewport.scrollBy).toHaveBeenCalledTimes(6)
  })

  it('設定讀到前（版面未建立）不處理', () => {
    controller = createController(
      { kind: 'images', chapter: CHAPTER },
      {
        mount: () => ({ host: {} as HTMLElement, viewport, destroy: vi.fn() }) as ReaderHandle,
        loadSettings: () => new Promise(() => {}),
        subscribeSettings: () => () => {},
        createLayout: () => layout,
      },
    )
    bindNavigationKeys(keyboard, controller)
    controller.enter()
    expect(press('ArrowRight').prevented).toBe(false)
  })
})

describe('本話最後一頁', () => {
  it('單頁在最後一頁按下一頁：發出 chapterend 並提示，2 秒後淡出移除', async () => {
    await enter({ mode: 'single', direction: 'ltr' })
    vi.useFakeTimers()
    layout.visible = [4]
    const onEnd = vi.fn()
    viewport.addEventListener(CHAPTER_END_EVENT, onEnd)

    expect(press('ArrowRight').prevented).toBe(true)
    expect(layout.next).not.toHaveBeenCalled()
    expect(onEnd).toHaveBeenCalledTimes(1)
    const hint = viewport.querySelector('.cf-hint')
    expect(hint?.textContent).toBe('已是最新一話')

    vi.advanceTimersByTime(CHAPTER_END_HINT_DURATION)
    expect(hint?.classList.contains('cf-hint--out')).toBe(true)
    vi.advanceTimersByTime(500)
    expect(viewport.querySelector('.cf-hint')).toBeNull()
  })

  it('連按不疊加提示；長按的重複按鍵不發出 chapterend', async () => {
    await enter({ mode: 'spread', direction: 'rtl' })
    layout.visible = [3, 4]
    const onEnd = vi.fn()
    viewport.addEventListener(CHAPTER_END_EVENT, onEnd)
    press('ArrowLeft')
    press('ArrowLeft')
    press('ArrowLeft', { repeat: true })
    expect(onEnd).toHaveBeenCalledTimes(2)
    expect(viewport.querySelectorAll('.cf-hint')).toHaveLength(1)
  })

  it('退出時移除提示', async () => {
    await enter({ mode: 'single' })
    layout.visible = [4]
    press(' ')
    expect(viewport.querySelector('.cf-hint')).not.toBeNull()
    controller.exit()
    expect(viewport.querySelector('.cf-hint')).toBeNull()
  })

  it('條漫最後一頁未到底時先捲到底，到底後才發出 chapterend', async () => {
    await enter({ mode: 'strip' })
    layout.visible = [4]
    const onEnd = vi.fn()
    viewport.addEventListener(CHAPTER_END_EVENT, onEnd)
    setScroll(3500)
    press('ArrowRight')
    expect(viewport.scrollTo).toHaveBeenCalledWith({ top: 5000, behavior: 'auto' })
    expect(onEnd).not.toHaveBeenCalled()

    setScroll(4000)
    press('ArrowRight')
    expect(onEnd).toHaveBeenCalledTimes(1)
  })

  it('有下一話時在最後一頁按下一頁就換話，帶目前的閱讀模式；換話中再按不重複觸發', async () => {
    const switchChapter = vi.fn(() => new Promise<never>(() => {}))
    await enter(
      { mode: 'single', direction: 'ltr' },
      { chapter: { ...CHAPTER, nextUrl: 'https://example.com/6.html' }, switchChapter },
    )
    layout.visible = [4]
    const onEnd = vi.fn()
    viewport.addEventListener(CHAPTER_END_EVENT, onEnd)

    press('ArrowRight')
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(switchChapter).toHaveBeenCalledExactlyOnceWith('https://example.com/6.html', 'single')
    expect(viewport.querySelector('.cf-hint')?.textContent).toBe('前往下一話')

    press('ArrowRight')
    press('ArrowRight', { repeat: true })
    expect(controller.goToNextChapter()).toEqual({ ok: true })
    expect(switchChapter).toHaveBeenCalledTimes(1)
  })

  it('換話失敗後可以再試；長按的重複按鍵不換話', async () => {
    const switchChapter = vi.fn(() => Promise.resolve({ ok: false, reason: 'error' }))
    await enter(
      { mode: 'strip' },
      { chapter: { ...CHAPTER, nextUrl: 'https://example.com/6.html' }, switchChapter },
    )
    layout.visible = [4]
    setScroll(4000)
    press(' ', { repeat: true })
    expect(switchChapter).not.toHaveBeenCalled()
    press(' ')
    expect(switchChapter).toHaveBeenCalledWith('https://example.com/6.html', 'strip')
    await Promise.resolve() // 等換話結果回來
    expect(controller.goToNextChapter()).toEqual({ ok: true })
    expect(switchChapter).toHaveBeenCalledTimes(2)
  })

  it('沒有下一話時 goToNextChapter 回傳 no-next-chapter', async () => {
    const switchChapter = vi.fn()
    await enter({ mode: 'single' }, { switchChapter })
    expect(controller.goToNextChapter()).toEqual({ ok: false, reason: 'no-next-chapter' })
    expect(switchChapter).not.toHaveBeenCalled()
  })

  it('條漫捲到底後按空白鍵發出 chapterend，不再捲動', async () => {
    await enter({ mode: 'strip' })
    layout.visible = [4]
    const onEnd = vi.fn()
    viewport.addEventListener(CHAPTER_END_EVENT, onEnd)
    setScroll(4000)
    press(' ')
    expect(onEnd).toHaveBeenCalledTimes(1)
    expect(viewport.scrollBy).not.toHaveBeenCalled()
  })
})
