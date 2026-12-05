/**
 * 閱讀器控制器：持有偵測結果與「是否在純淨沉浸模式中」。
 *
 * 退出時只卸下覆蓋層（還原原站），保留偵測結果；再次進入直接重新掛載，不重新偵測。
 */

import type { ActionResponse } from '@/src/core/messages'
import type { DetectResult } from '@/src/core/types'
import type { Keyboard } from './keyboard'
import { mountReader, type ReaderHandle } from './mount'

export interface ReaderController {
  readonly result: DetectResult
  readonly active: boolean
  enter(): ActionResponse
  exit(): ActionResponse
  toggle(): ActionResponse
}

export function createController(
  result: DetectResult,
  mount: typeof mountReader = mountReader,
): ReaderController {
  let reader: ReaderHandle | null = null

  const controller: ReaderController = {
    result,
    get active() {
      return reader !== null
    },
    enter() {
      if (reader) return { ok: true }
      switch (result.kind) {
        case 'images':
          reader = mount(result.chapter)
          return { ok: true }
        case 'canvas':
          // Canvas 站的降級模式在 3-1-03 接上
          return { ok: false, reason: 'canvas' }
        case 'none':
          return { ok: false, reason: 'not-detected' }
      }
    },
    exit() {
      reader?.destroy()
      reader = null
      return { ok: true }
    },
    toggle() {
      return reader ? controller.exit() : controller.enter()
    },
  }
  return controller
}

/** v／V 進入、Esc 退出；Esc 只在沉浸模式中攔截，否則交還給網頁。 */
export function bindImmersiveKeys(keyboard: Keyboard, controller: ReaderController): () => void {
  const unbindEnter = keyboard.bind(['v', 'V'], () => {
    if (controller.active) return false
    return controller.enter().ok
  })
  const unbindExit = keyboard.bind('Escape', () => {
    if (!controller.active) return false
    controller.exit()
    return true
  })
  return () => {
    unbindEnter()
    unbindExit()
  }
}
