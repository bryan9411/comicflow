/**
 * 閱讀器控制器：持有偵測結果與「是否在純淨沉浸模式中」。
 *
 * 偵測到圖片時掛上閱讀器覆蓋層，讀到設定後依閱讀模式建立版面並渲染頁面；
 * 沉浸期間訂閱設定變更：切換閱讀模式時重建版面並保留目前頁碼，其他設定交給版面就地套用
 * （雙頁重新配對、條漫更新寬度，都保持目前閱讀位置）；「護眼深色背景」切換閱讀畫布底色。
 * 偵測到 Canvas 站時改走降級模式（不掛覆蓋層），只套用「護眼深色背景」。
 * 退出時只卸下（還原原站），保留偵測結果；再次進入直接重來，不重新偵測。
 *
 * 翻頁與捲動快捷鍵經 `navigate()` 執行（對應表見 navigation.ts）；
 * 在最後一頁按「下一頁」時於 `.cf-viewport` 發出 `chapterend` 並換話（見 src/preload/chapter-switch.ts，
 * 以 `location.assign` 實際跳轉）；沒有下一話時提示「已是最新一話」。
 * Alt＋滾輪局部放大見 zoom.ts；翻頁、重建版面、套用設定時還原為 1 倍。
 * 底部 HUD 見 hud.ts：版面建立時掛上，按翻頁鍵時淡入。
 * 「指給我看」產生新規則後以 `replace()` 換上新的偵測結果，再以 `notify()` 顯示頂部提示。
 * 節制預載見 src/preload/image-queue.ts：每次 `pagechange` 把目前頁之後的圖片交給預載佇列，
 * 預載取得的自然尺寸記在本次沉浸的頁面副本上，之後重建版面（切換模式）時就不必再量。
 * 下一話預取見 src/preload/next-chapter.ts：每份偵測結果一個預取器（退出再進入不重來），
 * 讀到本話尾聲（分頁模式最後 3 頁、條漫進度 ≥ 80%）時觸發，狀態變化在 `.cf-viewport` 發出 `nextchapterchange`。
 */

import { genericAdapter } from '@/src/adapters/generic'
import type { SiteAdapter } from '@/src/adapters/types'
import type { ActionResponse } from '@/src/core/messages'
import { DEFAULT_SETTINGS, PRELOAD_COUNT_RANGE, type Settings } from '@/src/core/settings-schema'
import {
  loadSettings as loadStoredSettings,
  subscribeSettings as subscribeStoredSettings,
} from '@/src/core/settings-store'
import type { DetectResult, ReaderMode } from '@/src/core/types'
import { readerCanvases } from '@/src/engine/canvas-detect'
import { goToNextChapter } from '@/src/preload/chapter-switch'
import { createPreloadQueue } from '@/src/preload/image-queue'
import {
  createNextChapterPrefetcher,
  NEXT_CHAPTER_EVENT,
  scrollProgress,
  shouldPrefetch,
  type NextChapterPrefetcher,
  type NextChapterStatus,
} from '@/src/preload/next-chapter'
import { enterDegraded } from './degrade'
import { createHud, type Hud } from './hud'
import type { Keyboard } from './keyboard'
import { createSingleLayout } from './layouts/single'
import { createSpreadLayout } from './layouts/spread'
import { createStripLayout } from './layouts/strip'
import { PAGE_CHANGE_EVENT, type Layout, type PageChangeEvent } from './layouts/types'
import { mountReader, setReaderBackground } from './mount'
import { CHAPTER_END_EVENT, isLastPage, scrollDelta, type NavAction } from './navigation'
import { createZoom } from './zoom'

/** 頂部提示（「已是本話最後一頁」等）停留與淡出的時間（ms），與其他頂部提示一致。 */
export const CHAPTER_END_HINT_DURATION = 2000
const CHAPTER_END_HINT_FADE = 240

export interface NavigateOptions {
  /** 長按產生的重複按鍵：捲動不做平滑動畫（才能持續捲動），也不發出 `chapterend`。 */
  repeat?: boolean
}

export interface ReaderController {
  readonly result: DetectResult
  readonly active: boolean
  /** 目前是否為 Canvas 站的降級模式。 */
  readonly degraded: boolean
  /** 目前的閱讀版面；讀取設定完成前與降級模式中為 null。 */
  readonly layout: Layout | null
  /** 目前套用中的設定；讀取設定完成前與降級模式中為 null。 */
  readonly settings: Settings | null
  /** 下一話與預取狀態；沒有下一話時為 null。 */
  readonly nextChapter: NextChapterStatus | null
  /** 執行翻頁或捲動；沒有可操作的版面時回傳 false（按鍵交還給網頁）。 */
  navigate(action: NavAction, options?: NavigateOptions): boolean
  enter(): ActionResponse
  exit(): ActionResponse
  toggle(): ActionResponse
  /**
   * 換上新的偵測結果（例如「指給我看」產生規則後重新偵測）；沉浸中會先退出，
   * 由呼叫端決定是否再進入。`purifySelectors` 未提供時沿用原本的。
   */
  replace(result: DetectResult, purifySelectors?: readonly string[]): void
  /** 在閱讀器頂部顯示一則短暫提示；不在閱讀版面中（未進入、降級模式）時回傳 false。 */
  notify(text: string): boolean
  /**
   * 以實際網址跳轉到下一話（不論是否在沉浸模式中）。沒有下一話時回傳
   * `{ ok: false, reason: 'no-next-chapter' }`；換話進行中再呼叫不重複觸發。
   */
  goToNextChapter(): ActionResponse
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
  zoom?: typeof createZoom
  hud?: typeof createHud
  preload?: typeof createPreloadQueue
  /** 預取下一話用：適配器的 HTML 解析（沒有時用通用引擎）與圖片預載方式。 */
  adapter?: Pick<SiteAdapter, 'parseChapterHtml' | 'preloadReferrer'>
  /** 目前頁網址，下一話必須與它同源才預取；預設為 `doc.location.href`。 */
  url?: string
  nextChapter?: typeof createNextChapterPrefetcher
  /** 換話；預設寫入換話標記、通知背景腳本後 `location.assign`。 */
  switchChapter?: (url: string, mode: ReaderMode | undefined) => Promise<ActionResponse>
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

function prefersReducedMotion(doc: Document): boolean {
  return doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

function sessionStorageOf(doc: Document): Storage | null {
  try {
    return doc.defaultView?.sessionStorage ?? null
  } catch {
    return null // 網站停用儲存空間時讀取會丟錯
  }
}

/** 是否已捲到底（內容不足一屏時也算）。 */
function atBottom(el: HTMLElement): boolean {
  return el.scrollTop + el.clientHeight >= el.scrollHeight - 1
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
  initialResult: DetectResult,
  {
    purifySelectors: initialPurifySelectors = [],
    doc = document,
    mount = mountReader,
    degrade = enterDegraded,
    loadSettings = loadStoredSettings,
    subscribeSettings = subscribeStoredSettings,
    createLayout = createLayoutFor,
    zoom: createZoomFor = createZoom,
    hud: createHudFor = createHud,
    preload: createPreload = createPreloadQueue,
    adapter = genericAdapter,
    url = doc.location.href,
    nextChapter: createNextChapter = createNextChapterPrefetcher,
    switchChapter = (nextUrl, mode) =>
      goToNextChapter(nextUrl, {
        mode,
        from: doc.location.href,
        storage: sessionStorageOf(doc),
        assign: (target) => doc.location.assign(target),
      }),
  }: ControllerOptions = {},
): ReaderController {
  interface Session {
    degraded: boolean
    layout: Layout | null
    settings: Settings | null
    navigate(action: NavAction, repeat: boolean): boolean
    notify(text: string): boolean
    /** 下一話預取狀態改變。 */
    nextChapterChanged(status: NextChapterStatus): void
    /** 卸下並還原原站。 */
    end(): void
  }
  /** 目前的沉浸狀態。 */
  let session: Session | null = null
  let result = initialResult
  let purifySelectors = initialPurifySelectors
  const parseNext = adapter.parseChapterHtml ?? genericAdapter.parseChapterHtml!

  /** 每份偵測結果一個預取器：退出再進入沿用，不重複預取。 */
  function prefetcherFor(next: DetectResult): NextChapterPrefetcher {
    const nextUrl =
      next.kind === 'images'
        ? next.chapter.nextUrl
        : next.kind === 'canvas'
          ? next.nextUrl
          : undefined
    return createNextChapter({
      currentUrl: url,
      ...(nextUrl && { nextUrl }),
      parse: (html, base) => parseNext.call(adapter, html, base),
      ...(adapter.preloadReferrer && { preloadReferrer: adapter.preloadReferrer }),
      onChange: (status) => session?.nextChapterChanged(status),
    })
  }
  let prefetcher = prefetcherFor(result)

  /** 換話進行中（等背景腳本回應、跳轉中）；從往返快取返回本頁時重設。 */
  let switching = false
  doc.defaultView?.addEventListener('pageshow', (event) => {
    if (event.persisted) switching = false
  })

  const controller: ReaderController = {
    get result() {
      return result
    },
    get active() {
      return session !== null
    },
    get degraded() {
      return session?.degraded ?? false
    },
    get layout() {
      return session?.layout ?? null
    },
    get settings() {
      return session?.settings ?? null
    },
    get nextChapter() {
      return prefetcher.status
    },
    navigate(action, { repeat = false } = {}) {
      return session?.navigate(action, repeat) ?? false
    },
    enter() {
      if (session) return { ok: true }
      switch (result.kind) {
        case 'images': {
          // 先同步蓋上深色外框，設定讀到後才渲染頁面，避免閱讀寬度先錯再跳
          const reader = mount(result.chapter, doc)
          const zoom = createZoomFor(reader.viewport)
          const { chapter } = result
          /** 本次沉浸的頁面副本：預載取得的尺寸記在這裡，不改動偵測結果。 */
          const pages = chapter.pages.map((page) => ({ ...page }))
          /** 目前套用中的設定；版面建立前收到的變更先記在這裡。 */
          let applied: Settings | null = null
          let hud: Hud | null = null
          let hint: HTMLElement | null = null
          let hintTimers: ReturnType<typeof setTimeout>[] = []
          /** 版面建立前收到的 `notify()`，建立後才顯示（才能取代版面自己的提示）。 */
          let pendingNotice: string | null = null

          const preload = createPreload({
            max: DEFAULT_SETTINGS.preloadCount,
            onLoad(src, size) {
              for (const page of pages) {
                if (page.src === src && !(page.width && page.height)) {
                  page.width = size.width
                  page.height = size.height
                }
              }
            },
          })

          /** 讀到本話尾聲時預取下一話（預取器本身只會執行一次）。 */
          function maybePrefetch(shown: readonly number[]): void {
            if (!applied || !current.layout) return
            const trigger = shouldPrefetch({
              mode: applied.mode,
              shown,
              total: pages.length,
              progress: scrollProgress(reader.viewport),
            })
            if (trigger) prefetcher.prefetch(applied.preloadCount)
          }

          /** 目前頁之後的圖片交給預載佇列；先多給到上限張數，之後調高 `preloadCount` 時不必等翻頁。 */
          function onPageChange(event: Event): void {
            const shown = (event as PageChangeEvent).detail.pages
            if (shown.length === 0) return // 雙頁並排配對完成前
            const after = Math.max(...shown) + 1
            preload.setWindow(
              pages.slice(after, after + PRELOAD_COUNT_RANGE.max).map((page) => page.src),
            )
            maybePrefetch(shown)
          }
          reader.viewport.addEventListener(PAGE_CHANGE_EVENT, onPageChange)

          /** 條漫的捲動進度不一定伴隨換頁（最後一頁很長時），捲動時也檢查。 */
          function onScroll(): void {
            if (applied?.mode === 'strip') maybePrefetch(current.layout?.currentPage() ?? [])
          }
          reader.viewport.addEventListener('scroll', onScroll, { passive: true })

          function hideHint(): void {
            for (const timer of hintTimers) clearTimeout(timer)
            hintTimers = []
            hint?.remove()
            hint = null
          }

          /**
           * 頂部提示：停留 2 秒後淡出並移除；再次顯示時取代前一則並重新計時。
           * 頂部同一位置只留最新的一則：一併移除版面自己的提示（例如條漫的統一寬度提示）。
           */
          function showHint(text: string): void {
            hideHint()
            for (const other of reader.viewport.querySelectorAll(':scope > .cf-hint'))
              other.remove()
            const el = doc.createElement('div')
            el.className = 'cf-hint'
            el.setAttribute('role', 'status')
            el.textContent = text
            hint = el
            reader.viewport.append(el)
            hintTimers = [
              setTimeout(() => el.classList.add('cf-hint--out'), CHAPTER_END_HINT_DURATION),
              setTimeout(hideHint, CHAPTER_END_HINT_DURATION + CHAPTER_END_HINT_FADE),
            ]
          }

          function chapterEnd(): void {
            reader.viewport.dispatchEvent(new CustomEvent(CHAPTER_END_EVENT))
            const next = prefetcher.status
            if (!next) {
              showHint('已是最新一話')
              return
            }
            if (switching) return
            showHint(`前往${next.label ?? '下一話'}`)
            controller.goToNextChapter()
          }

          function navigate(action: NavAction, repeat: boolean): boolean {
            const layout = current.layout
            if (!layout || !applied) return false
            hud?.reveal()
            const viewport = reader.viewport
            const visible = layout.currentPage()
            const last = isLastPage(visible, pages.length)

            const delta = scrollDelta(action, viewport.clientHeight)
            if (delta !== 0) {
              if (action === 'pageDown' && atBottom(viewport)) {
                if (!repeat) chapterEnd()
                return true
              }
              viewport.scrollBy({
                top: delta,
                behavior: repeat || prefersReducedMotion(doc) ? 'auto' : 'smooth',
              })
              return true
            }

            if (visible.length === 0) return true // 雙頁並排配對完成前
            // 翻頁還原為 1 倍（條漫的 next／prev 要量未變形的頁面位置）
            zoom.reset()
            if (action === 'next') {
              if (!last) layout.next()
              else if (applied.mode === 'strip' && !atBottom(viewport)) {
                // 最後一頁比視窗高：先捲到底，再按一次才算讀完
                viewport.scrollTo({ top: viewport.scrollHeight, behavior: 'auto' })
              } else if (!repeat) chapterEnd()
              return true
            }
            hideHint()
            layout.prev()
            return true
          }

          function build(settings: Settings, page: number): void {
            zoom.reset()
            current.layout?.destroy()
            // HUD 先掛上，才收得到版面渲染時發出的第一個 pagechange
            if (hud) hud.update(settings)
            else {
              hud = createHudFor(reader.viewport, chapter, settings, {
                onNavigate: (action) => navigate(action, false),
                nextChapter: prefetcher.status,
                onNextChapter: () => controller.goToNextChapter(),
              })
            }
            current.layout = createLayout(settings.mode, reader.viewport)
            current.layout.render(pages, settings)
            if (page > 0) current.layout.goTo(page)
            if (pendingNotice !== null) {
              showHint(pendingNotice)
              pendingNotice = null
            }
          }

          function apply(settings: Settings): void {
            const previous = applied
            applied = settings
            preload.setMax(settings.preloadCount)
            setReaderBackground(reader.viewport, settings.darkBackground)
            if (!current.layout || !previous) return
            zoom.reset()
            if (previous.mode !== settings.mode) {
              build(settings, current.layout.currentPage()[0] ?? 0)
            } else {
              current.layout.update(settings)
              hud?.update(settings)
            }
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
            get settings() {
              return current.layout ? applied : null
            },
            navigate,
            notify(text) {
              if (current.layout) showHint(text)
              else pendingNotice = text
              return true
            },
            nextChapterChanged(status) {
              reader.viewport.dispatchEvent(new CustomEvent(NEXT_CHAPTER_EVENT, { detail: status }))
            },
            end() {
              hideHint()
              unsubscribe()
              reader.viewport.removeEventListener(PAGE_CHANGE_EVENT, onPageChange)
              reader.viewport.removeEventListener('scroll', onScroll)
              preload.destroy()
              hud?.destroy()
              hud = null
              zoom.destroy()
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
              preload.setMax(applied.preloadCount)
              setReaderBackground(reader.viewport, applied.darkBackground)
              build(applied, 0)
            })
            .catch((error: unknown) => console.error('[ComicFlow] 版面渲染失敗', error))
          return { ok: true }
        }
        case 'canvas': {
          // 進入時才找畫布：網站可能在偵測後重新產生 canvas
          const handle = degrade(doc, { canvases: readerCanvases(doc), purifySelectors })
          /** 讀取期間已收到變更時，不再以讀到的舊設定覆蓋。 */
          let changed = false
          const unsubscribe = subscribeSettings((settings) => {
            if (session !== current) return
            changed = true
            handle.setDarkBackground(settings.darkBackground)
          })
          const current: Session = {
            degraded: true,
            layout: null,
            settings: null,
            navigate: () => false,
            notify: () => false,
            nextChapterChanged: () => {},
            end() {
              unsubscribe()
              handle.exit()
            },
          }
          session = current
          void settingsOrDefault(loadSettings).then((loaded) => {
            if (session === current && !changed) handle.setDarkBackground(loaded.darkBackground)
          })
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
    replace(next, nextPurifySelectors) {
      controller.exit()
      result = next
      if (nextPurifySelectors) purifySelectors = nextPurifySelectors
      prefetcher.destroy()
      prefetcher = prefetcherFor(next)
    },
    notify(text) {
      return session?.notify(text) ?? false
    },
    goToNextChapter() {
      const next = prefetcher.status
      if (!next) return { ok: false, reason: 'no-next-chapter' }
      if (switching) return { ok: true }
      switching = true
      switchChapter(next.url, session?.settings?.mode).then(
        (response) => {
          if (!response.ok) switching = false
        },
        (error: unknown) => {
          switching = false
          console.error('[ComicFlow] 換話失敗', error)
        },
      )
      return { ok: true }
    },
  }
  return controller
}

/** v／V 進入、Esc 退出；Esc 只在沉浸模式中攔截，否則交還給網頁。 */
export function bindImmersiveKeys(
  keyboard: Keyboard,
  controller: Pick<ReaderController, 'active' | 'enter' | 'exit'>,
): () => void {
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
