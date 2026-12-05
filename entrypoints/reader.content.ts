import { onMessage, type StatusResponse } from '@/src/core/messages'
import { customRuleAdapter } from '@/src/adapters/custom-rule'
import { resolveDetector, runDetection, type Detection } from '@/src/adapters/registry'
import { getRule } from '@/src/core/site-registry'
import { mountReader, type ReaderHandle } from '@/src/reader/mount'

declare global {
  interface Window {
    __comicflowInjected?: boolean
    /** Popup 注入前先寫入，用來分辨注入來源。 */
    __comicflowInjectedBy?: 'popup'
  }
}

export default defineContentScript({
  registration: 'runtime',
  main() {
    const source = window.__comicflowInjectedBy ?? 'registered'
    delete window.__comicflowInjectedBy

    if (window.__comicflowInjected) {
      console.info(`[ComicFlow] reader injected again via ${source}`)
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
    let reader: ReaderHandle | null = null
    detection.then(
      ({ result, adapter }) => {
        console.info('[ComicFlow] detect', adapter.id, result)
        // 進出沉浸模式（v／Esc、ENTER_READER）在 3-1-02 接上；目前偵測到圖片就直接掛載。
        if (result.kind === 'images') reader = mountReader(result.chapter)
      },
      (error: unknown) => console.error('[ComicFlow] detect failed', error),
    )

    onMessage({
      GET_STATUS: async () => ({ ...statusOf(await detection), active: reader !== null }),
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
        pageCount: result.chapter.pages.length,
      }
    case 'canvas':
      return { ...base, detect: 'canvas', title: result.title }
    case 'none':
      return { ...base, detect: 'none' }
  }
}
