/**
 * 閱讀器快捷鍵分派表：在 `window` 以 capture 階段監聽 `keydown`，依 `event.key` 找處理函式。
 *
 * 焦點在輸入元件，或按著 Ctrl／Cmd／Alt 時一律不處理，交還給網頁與瀏覽器。
 * 處理函式回傳 `true` 表示已處理，才 `preventDefault()`；回傳 `false` 時按鍵照常傳給網頁。
 */

import type { ReaderController } from './controller'
import { NAVIGATION_KEYS, resolveAction } from './navigation'

export type KeyHandler = (event: KeyboardEvent) => boolean

export interface Keyboard {
  /** 為一個或多個 `event.key` 註冊處理函式（同一鍵後註冊者覆蓋先註冊者）；回傳取消註冊函式。 */
  bind(keys: string | readonly string[], handler: KeyHandler): () => void
  /** 移除監聽與所有註冊。 */
  dispose(): void
}

const EDITABLE = 'input, textarea, select, [contenteditable]:not([contenteditable="false" i])'

/** 實際收到按鍵的元素：Shadow DOM 內的元素會被重新指向 host，所以取 composedPath 的第一個。 */
function originalTarget(event: KeyboardEvent): EventTarget | null {
  return event.composedPath()[0] ?? event.target
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  if (target instanceof HTMLElement && target.isContentEditable) return true
  return target.closest(EDITABLE) !== null
}

/** 修飾鍵組合（Ctrl／Cmd／Alt）、輸入法組字中、或焦點在輸入元件時不處理。 */
export function shouldIgnore(event: KeyboardEvent): boolean {
  return (
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    event.isComposing ||
    isEditableTarget(originalTarget(event))
  )
}

export function createKeyboard(target: Window = window): Keyboard {
  const handlers = new Map<string, KeyHandler>()

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || shouldIgnore(event)) return
    const handler = handlers.get(event.key)
    if (handler?.(event)) event.preventDefault()
  }
  target.addEventListener('keydown', onKeyDown, { capture: true })

  return {
    bind(keys, handler) {
      const list = typeof keys === 'string' ? [keys] : keys
      for (const key of list) handlers.set(key, handler)
      return () => {
        for (const key of list) if (handlers.get(key) === handler) handlers.delete(key)
      }
    },
    dispose() {
      handlers.clear()
      target.removeEventListener('keydown', onKeyDown, { capture: true })
    },
  }
}

/**
 * 註冊翻頁與捲動快捷鍵（方向鍵、WASD、空白鍵）。
 * 只在閱讀版面就緒時處理；未進入、降級模式或讀取設定中時交還給網頁。
 */
export function bindNavigationKeys(
  keyboard: Keyboard,
  controller: Pick<ReaderController, 'active' | 'settings' | 'navigate'>,
): () => void {
  return keyboard.bind(NAVIGATION_KEYS, (event) => {
    const settings = controller.settings
    if (!controller.active || !settings) return false
    const action = resolveAction(event.key, {
      mode: settings.mode,
      direction: settings.direction,
      shift: event.shiftKey,
    })
    if (!action) return false
    return controller.navigate(action, { repeat: event.repeat })
  })
}
