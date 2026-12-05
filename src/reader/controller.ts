/**
 * 閱讀器控制器：持有偵測結果與「是否在純淨沉浸模式中」。
 *
 * 偵測到圖片時掛上閱讀器覆蓋層，讀到設定後依閱讀模式建立版面並渲染頁面；
 * 沉浸期間訂閱設定變更：切換閱讀模式時重建版面並保留目前頁碼，其他設定直接套用。
 * 偵測到 Canvas 站時改走降級模式（不掛覆蓋層）。
 * 退出時只卸下（還原原站），保留偵測結果；再次進入直接重來，不重新偵測。
 */

import type { ActionResponse } from '@/src/core/messages'
import { DEFAULT_SETTINGS, type Settings } from '@/src/core/settings-schema'
import {
  loadSettings as loadStoredSettings,
  subscribeSettings as subscribeStoredSettings,
} from '@/src/core/settings-store'
import type { DetectResult, ReaderMode } from '@/src/core/types'
import { readerCanvases } from '@/src/engine/canvas-detect'
import { enterDegraded } from './degrade'
import type { Keyboard } from './keyboard'
import { createSingleLayout } from './layouts/single'
import { createSpreadLayout } from './layouts/spread'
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
  subscribeSettings?: (cb: (settings: Settings) => void) => () => void
  createLayout?: (mode: ReaderMode, viewport: HTMLElement) => Layout
}

/** 依閱讀模式建立版面。 */
export function createLayoutFor(mode: ReaderMode, viewport: HTMLElement): Layout {
  switch (mode) {
    case 'single':
      return createSingleLayout(viewport)
    case 'spread':
      return createSpreadLayout(viewport)
    case 'strip':
      return createStripLayout(viewport)
  }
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
    subscribeSettings = subscribeStoredSettings,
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
          const { pages } = result.chapter
          /** 目前套用中的設定；版面建立前收到的變更先記在這裡。 */
          let applied: Settings | null = null

          function build(settings: Settings, page: number): void {
            current.layout?.destroy()
            current.layout = createLayout(settings.mode, reader.viewport)
            current.layout.render(pages, settings)
            if (page > 0) current.layout.goTo(page)
          }

          function apply(settings: Settings): void {
            const previous = applied
            applied = settings
            if (!current.layout || !previous) return
            if (previous.mode !== settings.mode) {
              build(settings, current.layout.currentPage()[0] ?? 0)
            } else current.layout.update(settings)
          }

          const unsubscribe = subscribeSettings((settings) => {
            if (session !== current) return
            try {
              apply(settings)
            } catch (error) {
              console.error('[ComicFlow] 套用設定失敗', error)
            }
          })
          const current: Session = {
            degraded: false,
            layout: null,
            end() {
              unsubscribe()
              current.layout?.destroy()
              current.layout = null
              reader.destroy()
            },
          }
          session = current
          void settingsOrDefault(loadSettings)
            .then((loaded) => {
              if (session !== current) return // 設定讀到前已退出
              // 讀取期間若已收到變更，以較新的變更為準
              applied ??= loaded
              build(applied, 0)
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
