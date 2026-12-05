import { onMessage, type StatusResponse } from '@/src/core/messages'
import { customRuleAdapter } from '@/src/adapters/custom-rule'
import { resolveDetector, runDetection, type Detection } from '@/src/adapters/registry'
import { getRule } from '@/src/core/site-registry'
import { DEFAULT_SETTINGS } from '@/src/core/settings-schema'
import { loadSettings } from '@/src/core/settings-store'
import { bindImmersiveKeys, createController } from '@/src/reader/controller'
import { bindNavigationKeys, createKeyboard } from '@/src/reader/keyboard'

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

    const url = new URL(location.href)
    const detection = getRule(url.origin)
      .catch((error: unknown) => {
        console.warn('[ComicFlow] 讀取自訂規則失敗', error)
        return undefined
      })
      .then((rule) =>
        runDetection(resolveDetector(url, rule && customRuleAdapter(rule)), document, url),
      )
    const controller = detection.then(({ result, adapter }) => {
      console.info('[ComicFlow] detect', adapter.id, result)
      return createController(result, { purifySelectors: adapter.purifySelectors ?? [] })
    })

    controller.then(
      async (reader) => {
        const keyboard = createKeyboard()
        bindImmersiveKeys(keyboard, reader)
        bindNavigationKeys(keyboard, reader)
        window.__comicflowEnter = () => void reader.enter()
        // 從 Popup 注入時一律進入；記住網站的自動載入依「自動進入」設定
        const autoEnter =
          source === 'popup' || (await loadSettings().catch(() => DEFAULT_SETTINGS)).autoEnter
        if (autoEnter) reader.enter()
      },
      (error: unknown) => console.error('[ComicFlow] detect failed', error),
    )

    onMessage({
      GET_STATUS: async () => ({ ...statusOf(await detection), active: (await controller).active }),
      ENTER_READER: async () => (await controller).enter(),
      EXIT_READER: async () => (await controller).exit(),
    })
  },
})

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
