/**
 * 閱讀器控制器：持有偵測結果與「是否在純淨沉浸模式中」。
 *
 * 偵測到圖片時掛上閱讀器覆蓋層；偵測到 Canvas 站時改走降級模式（不掛覆蓋層）。
 * 退出時只卸下（還原原站），保留偵測結果；再次進入直接重來，不重新偵測。
 */

import type { ActionResponse } from '@/src/core/messages'
import type { DetectResult } from '@/src/core/types'
import { readerCanvases } from '@/src/engine/canvas-detect'
import { enterDegraded } from './degrade'
import type { Keyboard } from './keyboard'
import { mountReader } from './mount'

export interface ReaderController {
  readonly result: DetectResult
  readonly active: boolean
  /** 目前是否為 Canvas 站的降級模式。 */
  readonly degraded: boolean
  enter(): ActionResponse
  exit(): ActionResponse
  toggle(): ActionResponse
}

export interface ControllerOptions {
  /** 適配器額外要隱藏的原站元素（降級模式使用）。 */
  purifySelectors?: readonly string[]
  doc?: Document
  /** 測試用替換。 */
  mount?: typeof mountReader
  degrade?: typeof enterDegraded
}

export function createController(
  result: DetectResult,
  {
    purifySelectors = [],
    doc = document,
    mount = mountReader,
    degrade = enterDegraded,
  }: ControllerOptions = {},
): ReaderController {
  /** 目前的沉浸狀態；`end` 卸下並還原原站。 */
  let session: { degraded: boolean; end(): void } | null = null

  const controller: ReaderController = {
    result,
    get active() {
      return session !== null
    },
    get degraded() {
      return session?.degraded ?? false
    },
    enter() {
      if (session) return { ok: true }
      switch (result.kind) {
        case 'images': {
          const reader = mount(result.chapter, doc)
          session = { degraded: false, end: () => reader.destroy() }
          return { ok: true }
        }
        case 'canvas': {
          // 進入時才找畫布：網站可能在偵測後重新產生 canvas
          const handle = degrade(doc, { canvases: readerCanvases(doc), purifySelectors })
          session = { degraded: true, end: () => handle.exit() }
          return { ok: true }
        }
        case 'none':
          return { ok: false, reason: 'not-detected' }
      }
    },
    exit() {
      session?.end()
      session = null
      return { ok: true }
    },
    toggle() {
      return session ? controller.exit() : controller.enter()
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
