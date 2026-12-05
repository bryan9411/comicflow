import { onMessage } from '@/src/core/messages'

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

    // 偵測與閱讀器在之後的子切片接上；ENTER_READER 等訊息目前回 not-implemented。
    onMessage({
      GET_STATUS: () => ({ injected: true, active: false, detect: 'pending' }),
    })
  },
})
