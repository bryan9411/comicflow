import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChapterData } from '@/src/core/types'
import { bindImmersiveKeys, createController, type ReaderController } from '@/src/reader/controller'
import { createKeyboard, isEditableTarget, type Keyboard } from '@/src/reader/keyboard'
import { HOST_TAG } from '@/src/reader/mount'

const CHAPTER: ChapterData = {
  title: '測試漫畫',
  pages: [{ index: 0, src: 'https://example.com/1.jpg' }],
  source: 'generic',
}

let keyboard: Keyboard
let controller: ReaderController

/** 從 `target` 派送 keydown，回傳是否被 preventDefault。 */
function press(key: string, init: KeyboardEventInit = {}, target: EventTarget = document.body) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  target.dispatchEvent(event)
  return { prevented: event.defaultPrevented }
}

beforeEach(() => {
  document.body.innerHTML = `
    <input id="text"><textarea id="area"></textarea><select id="sel"><option>1</option></select>
    <div contenteditable="true"><p id="rich">可編輯</p></div>
    <div contenteditable="false"><p id="readonly">不可編輯</p></div>`
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  keyboard = createKeyboard()
  // 這裡只測快捷鍵：設定永遠不回來，不建立閱讀版面
  controller = createController(
    { kind: 'images', chapter: CHAPTER },
    { loadSettings: () => new Promise(() => {}) },
  )
  bindImmersiveKeys(keyboard, controller)
})

afterEach(() => {
  controller.exit()
  keyboard.dispose()
  vi.restoreAllMocks()
})

describe('v／Esc 進出沉浸模式', () => {
  it('v 進入並 preventDefault，Esc 退出並 preventDefault', () => {
    expect(press('v').prevented).toBe(true)
    expect(controller.active).toBe(true)
    expect(document.querySelector(HOST_TAG)).not.toBeNull()

    expect(press('Escape').prevented).toBe(true)
    expect(controller.active).toBe(false)
    expect(document.querySelector(HOST_TAG)).toBeNull()
  })

  it('大寫 V（Caps Lock 或 Shift）也能進入', () => {
    press('V', { shiftKey: true })
    expect(controller.active).toBe(true)
  })

  it('Esc 只在沉浸模式中攔截，否則交還給網頁', () => {
    expect(press('Escape').prevented).toBe(false)
    press('v')
    expect(press('Escape').prevented).toBe(true)
  })

  it('已在沉浸模式中按 v 不重複掛載、不攔截', () => {
    press('v')
    expect(press('v').prevented).toBe(false)
    expect(document.querySelectorAll(HOST_TAG)).toHaveLength(1)
  })

  it('焦點在沉浸模式的 Shadow DOM 內時 Esc 仍可退出', () => {
    press('v')
    const viewport = document.querySelector(HOST_TAG)!.shadowRoot!.querySelector('.cf-viewport')!
    expect(press('Escape', { composed: true }, viewport).prevented).toBe(true)
    expect(controller.active).toBe(false)
  })

  it.each(['#text', '#area', '#sel', '#rich'])('焦點在 %s 時按 v 不觸發', (selector) => {
    const { prevented } = press('v', {}, document.querySelector(selector)!)
    expect(prevented).toBe(false)
    expect(controller.active).toBe(false)
  })

  it('焦點在輸入框時 Esc 不退出', () => {
    press('v')
    expect(press('Escape', {}, document.querySelector('#text')!).prevented).toBe(false)
    expect(controller.active).toBe(true)
  })

  it.each([{ ctrlKey: true }, { metaKey: true }, { altKey: true }])('%o + v 不觸發', (modifier) => {
    expect(press('v', modifier).prevented).toBe(false)
    expect(controller.active).toBe(false)
  })

  it('輸入法組字中不處理', () => {
    press('v', { isComposing: true })
    expect(controller.active).toBe(false)
  })
})

describe('createKeyboard', () => {
  it('處理函式回傳 false 時不 preventDefault', () => {
    keyboard.bind('x', () => false)
    expect(press('x').prevented).toBe(false)
  })

  it('取消註冊後不再處理；dispose 移除監聽', () => {
    const handler = vi.fn(() => true)
    const unbind = keyboard.bind(['a', 'ArrowLeft'], handler)
    press('a')
    unbind()
    press('a')
    press('ArrowLeft')
    expect(handler).toHaveBeenCalledTimes(1)

    keyboard.bind('b', handler)
    keyboard.dispose()
    press('b')
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('在 capture 階段處理，網頁的 stopPropagation 擋不住', () => {
    const handler = vi.fn(() => true)
    keyboard.bind('n', handler)
    document.body.addEventListener('keydown', (e) => e.stopPropagation())
    press('n')
    expect(handler).toHaveBeenCalledTimes(1)
  })
})

describe('isEditableTarget', () => {
  it('辨識輸入元件與可編輯區塊', () => {
    for (const id of ['text', 'area', 'sel', 'rich']) {
      expect(isEditableTarget(document.getElementById(id))).toBe(true)
    }
    expect(isEditableTarget(document.getElementById('readonly'))).toBe(false)
    expect(isEditableTarget(document.body)).toBe(false)
    expect(isEditableTarget(window)).toBe(false)
  })
})
