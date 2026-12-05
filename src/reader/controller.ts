/**
 * 閱讀器控制器：持有偵測結果與「是否在純淨沉浸模式中」。
 *
 * 偵測到圖片時掛上閱讀器覆蓋層，讀到設定後依閱讀模式建立版面並渲染頁面；
 * 偵測到 Canvas 站時改走降級模式（不掛覆蓋層）。
 * 退出時只卸下（還原原站），保留偵測結果；再次進入直接重來，不重新偵測。
 */

import type { ActionResponse } from '@/src/core/messages'
import { DEFAULT_SETTINGS, type Settings } from '@/src/core/settings-schema'
import { loadSettings as loadStoredSettings } from '@/src/core/settings-store'
import type { DetectResult, ReaderMode } from '@/src/core/types'
import { readerCanvases } from '@/src/engine/canvas-detect'
import { enterDegraded } from './degrade'
import type { Keyboard } from './keyboard'
import { createStripLayout } from './layouts/strip'
import type { Layout } from './layouts/types'
import { mountReader } from './mount'

export interface ReaderController {
  readonly result: DetectResult
  readonly active: boolean
  /** 目前是否為 Canvas 站的降級模式。 */
  readonly degraded: boolean
  /** 目前的閱讀版面；讀取設定完成前與降級模式中為 null。 */
  readonly layout: Layout | null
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
  loadSettings?: () => Promise<Settings>
  createLayout?: (mode: ReaderMode, viewport: HTMLElement) => Layout
}

/** 依閱讀模式建立版面。單頁模式與雙頁並排在 slice-3-3 加入，在那之前都用條漫模式。 */
export function createLayoutFor(_mode: ReaderMode, viewport: HTMLElement): Layout {
  return createStripLayout(viewport)
}

async function settingsOrDefault(load: () => Promise<Settings>): Promise<Settings> {
  try {
    return await load()
  } catch (error) {
    console.warn('[ComicFlow] 讀取設定失敗，改用預設值', error)
    return DEFAULT_SETTINGS
  }
}

export function createController(
  result: DetectResult,
  {
    purifySelectors = [],
    doc = document,
    mount = mountReader,
    degrade = enterDegraded,
    loadSettings = loadStoredSettings,
    createLayout = createLayoutFor,
  }: ControllerOptions = {},
): ReaderController {
  interface Session {
    degraded: boolean
    layout: Layout | null
    /** 卸下並還原原站。 */
    end(): void
  }
  /** 目前的沉浸狀態。 */
  let session: Session | null = null

  const controller: ReaderController = {
    result,
    get active() {
      return session !== null
    },
    get degraded() {
      return session?.degraded ?? false
    },
    get layout() {
      return session?.layout ?? null
    },
    enter() {
      if (session) return { ok: true }
      switch (result.kind) {
        case 'images': {
          // 先同步蓋上深色外框，設定讀到後才渲染頁面，避免閱讀寬度先錯再跳
          const reader = mount(result.chapter, doc)
          const current: Session = {
            degraded: false,
            layout: null,
            end() {
              current.layout?.destroy()
              current.layout = null
              reader.destroy()
            },
          }
          session = current
          void settingsOrDefault(loadSettings)
            .then((settings) => {
              if (session !== current) return // 設定讀到前已退出
              current.layout = createLayout(settings.mode, reader.viewport)
              current.layout.render(result.chapter.pages, settings)
            })
            .catch((error: unknown) => console.error('[ComicFlow] 版面渲染失敗', error))
          return { ok: true }
        }
        case 'canvas': {
          // 進入時才找畫布：網站可能在偵測後重新產生 canvas
          const handle = degrade(doc, { canvases: readerCanvases(doc), purifySelectors })
          session = { degraded: true, layout: null, end: () => handle.exit() }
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
