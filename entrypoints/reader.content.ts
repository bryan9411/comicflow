import { onMessage, type ActionResponse, type StatusResponse } from '@/src/core/messages'
import { customRuleAdapter } from '@/src/adapters/custom-rule'
import { resolveDetector, runDetection, type Detection } from '@/src/adapters/registry'
import { getRule } from '@/src/core/site-registry'
import { DEFAULT_SETTINGS } from '@/src/core/settings-schema'
import { loadSettings } from '@/src/core/settings-store'
import { forceCapture } from '@/src/engine/force-capture'
import { takeResume } from '@/src/preload/chapter-switch'
import { bindImmersiveKeys, createController, type ReaderController } from '@/src/reader/controller'
import { bindNavigationKeys, createKeyboard } from '@/src/reader/keyboard'
import { startPicker, type Picker, type PickResult } from '@/src/reader/picker'

declare global {
  interface Window {
    __comicflowInjected?: boolean
    /** Popup 注入前先寫入，用來分辨注入來源。 */
    __comicflowInjectedBy?: 'popup'
    /** 已注入後再次從 Popup 注入時呼叫，讓點擊擴充圖示一律進入沉浸模式。 */
    __comicflowEnter?: () => void
  }
}

export default defineContentScript({
  registration: 'runtime',
  main() {
    const source = window.__comicflowInjectedBy ?? 'registered'
    delete window.__comicflowInjectedBy

    if (window.__comicflowInjected) {
      console.info(`[ComicFlow] reader injected again via ${source}`)
      if (source === 'popup') window.__comicflowEnter?.()
      return
    }
    window.__comicflowInjected = true
    console.info(`[ComicFlow] reader injected via ${source}`)

    /** 由閱讀器換話跳轉而來（60 秒內的換話標記）：不論「自動進入」設定都直接進入。 */
    const resume = takeResume(sessionStorageOrNull())
    if (resume) console.info(`[ComicFlow] resume after chapter switch (${resume.mode ?? 'reader'})`)

    const url = new URL(location.href)
    /** 目前的偵測；「指給我看」存下新規則後換成重新偵測的結果。 */
    let detection = getRule(url.origin)
      .catch((error: unknown) => {
        console.warn('[ComicFlow] 讀取自訂規則失敗', error)
        return undefined
      })
      .then((rule) =>
        runDetection(resolveDetector(url, rule && customRuleAdapter(rule)), document, url),
      )
    const controller = detection.then(({ result, adapter }) => {
      console.info('[ComicFlow] detect', adapter.id, result)
      return createController(result, { purifySelectors: adapter.purifySelectors ?? [], adapter })
    })

    let picker: Picker | null = null

    function stopPicker(): void {
      picker?.destroy()
      picker = null
    }

    /** 進入沉浸模式前先結束「指給我看」（Popup 開關、v 鍵、再次點擊擴充圖示）。 */
    function enter(reader: ReaderController) {
      stopPicker()
      return reader.enter()
    }

    /** 存下規則後以新規則重新偵測並進入閱讀器。 */
    async function applyPickedRule(reader: ReaderController, { rule }: PickResult): Promise<void> {
      detection = runDetection(resolveDetector(url, customRuleAdapter(rule)), document, url)
      const { result, adapter } = await detection
      console.info('[ComicFlow] detect', adapter.id, result)
      reader.replace(result, adapter.purifySelectors ?? [])
      if (!enter(reader).ok || result.kind !== 'images') return
      reader.notify(`已記住規則：找到 ${result.chapter.pages.length} 張圖片`)
    }

    /**
     * 強制擷取本頁大圖並進入閱讀器；結果只用在這次瀏覽，不存成規則。
     * 沿用原本的適配器（純淨化選擇器、Popup 顯示的網站名稱）。
     */
    async function capture(reader: ReaderController): Promise<ActionResponse> {
      const captured = forceCapture(document, url.href)
      if (!captured.ok) return { ok: false, reason: captured.reason }
      const { adapter } = await detection
      const result = { kind: 'images', chapter: captured.chapter } as const
      detection = Promise.resolve({ result, adapter })
      console.info('[ComicFlow] force capture', result)
      reader.replace(result)
      const entered = enter(reader)
      if (entered.ok) reader.notify(`強制擷取：找到 ${captured.chapter.pages.length} 張圖片`)
      return entered
    }

    function pick(reader: ReaderController) {
      reader.exit()
      stopPicker()
      picker = startPicker(document, {
        origin: url.origin,
        baseUrl: url.href,
        onPick: (picked) => {
          picker = null
          applyPickedRule(reader, picked).catch((error: unknown) =>
            console.error('[ComicFlow] 套用自訂規則失敗', error),
          )
        },
        onCancel: () => {
          picker = null
        },
      })
      return { ok: true }
    }

    controller.then(
      async (reader) => {
        const keyboard = createKeyboard()
        bindImmersiveKeys(keyboard, {
          get active() {
            return reader.active
          },
          enter: () => enter(reader),
          exit: () => reader.exit(),
        })
        bindNavigationKeys(keyboard, reader)
        window.__comicflowEnter = () => void enter(reader)
        // 從 Popup 注入或換話跳轉而來時一律進入；記住網站的自動載入依「自動進入」設定
        const autoEnter =
          source === 'popup' ||
          resume !== null ||
          (await loadSettings().catch(() => DEFAULT_SETTINGS)).autoEnter
        if (autoEnter && !picker) reader.enter()
      },
      (error: unknown) => console.error('[ComicFlow] detect failed', error),
    )

    onMessage({
      GET_STATUS: async () => {
        const reader = await controller
        const { nextChapter } = reader
        return {
          ...statusOf(await detection),
          active: reader.active,
          ...(nextChapter && { nextChapter }),
        }
      },
      ENTER_READER: async () => enter(await controller),
      EXIT_READER: async () => (await controller).exit(),
      START_PICKER: async () => pick(await controller),
      FORCE_CAPTURE: async () => capture(await controller),
      GO_NEXT_CHAPTER: async () => (await controller).goToNextChapter(),
    })
  },
})

function sessionStorageOrNull(): Storage | null {
  try {
    return sessionStorage
  } catch {
    return null // 網站停用儲存空間時讀取會丟錯
  }
}

function statusOf({ result, adapter }: Detection): StatusResponse {
  const base = { injected: true, active: false, adapterName: adapter.name } as const
  switch (result.kind) {
    case 'images':
      return {
        ...base,
        detect: result.chapter.source,
        title: result.chapter.title,
        ...(result.chapter.chapterLabel && { chapterLabel: result.chapter.chapterLabel }),
        pageCount: result.chapter.pages.length,
      }
    case 'canvas':
      return { ...base, detect: 'canvas', title: result.title }
    case 'none':
      return { ...base, detect: 'none' }
  }
}
