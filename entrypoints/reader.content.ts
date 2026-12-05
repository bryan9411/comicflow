import { onMessage, type StatusResponse } from '@/src/core/messages'
import { customRuleAdapter } from '@/src/adapters/custom-rule'
import { resolveDetector, runDetection, type Detection } from '@/src/adapters/registry'
import { getRule } from '@/src/core/site-registry'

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
    detection.then(
      ({ result, adapter }) => console.info('[ComicFlow] detect', adapter.id, result),
      (error: unknown) => console.error('[ComicFlow] detect failed', error),
    )

    // 閱讀器在之後的子切片接上；ENTER_READER 等訊息目前回 not-implemented。
    onMessage({
      GET_STATUS: async () => statusOf(await detection),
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
