import { onMessage, type StatusResponse } from '@/src/core/messages'
import type { DetectResult } from '@/src/core/types'
import { detectGeneric } from '@/src/engine/detect'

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

    const result = detectGeneric(document, location.href)
    console.info('[ComicFlow] detect', result)

    // 閱讀器在之後的子切片接上；ENTER_READER 等訊息目前回 not-implemented。
    onMessage({
      GET_STATUS: () => statusOf(result),
    })
  },
})

function statusOf(result: DetectResult): StatusResponse {
  switch (result.kind) {
    case 'images':
      return {
        injected: true,
        active: false,
        detect: result.chapter.source,
        title: result.chapter.title,
        pageCount: result.chapter.pages.length,
      }
    case 'canvas':
      return { injected: true, active: false, detect: 'canvas', title: result.title }
    case 'none':
      return { injected: true, active: false, detect: 'none' }
  }
}
