import { probeIsolatedWorld, testImageLoad } from '@/src/spike/manhuaren-probe'
import { requestMainWorldProbe } from '@/src/spike/main-world-probe'
import {
  goNext,
  prefetchNext,
  reportArrival,
  type PrefetchMethod,
} from '@/src/spike/prefetch-probe'

declare global {
  interface Window {
    __comicflowInjected?: boolean
    /** Popup 注入前先寫入，用來分辨注入來源。 */
    __comicflowInjectedBy?: 'popup'
    /** 技術驗證用的 Console 指令（在 DevTools 選擇 ComicFlow 的執行環境後呼叫）。1-3-02 刪除。 */
    __comicflowSpike?: {
      probe: () => Promise<void>
      prefetch: (method: PrefetchMethod, url?: string) => Promise<void>
      go: (url?: string) => Promise<void>
    }
  }
}

/** 技術驗證（1-2-02）：整理隔離世界、主世界與圖片載入測試的結果，印成一段 JSON。 */
async function runSpikeProbe(): Promise<void> {
  const isolated = probeIsolatedWorld()
  const main = await requestMainWorldProbe().catch((error: unknown) => ({ error: String(error) }))

  const urls = main && 'imageUrls' in main ? main.imageUrls : []
  // 技術驗證（1-2-03）：若這一頁是預取後跳轉過來的，先印出快取命中資訊（要在下方載入測試之前）。
  reportArrival(urls)

  // 測試頁面尚未載入過的最後兩張，避免命中快取；分別用預設 Referer 與不帶 Referer。
  const [withReferrer, withoutReferrer] = urls.slice(-2)
  const imageLoad =
    withReferrer && withoutReferrer
      ? await Promise.all([
          testImageLoad(withReferrer),
          testImageLoad(withoutReferrer, 'no-referrer'),
        ])
      : []

  const mainSummary =
    main && 'imageUrls' in main ? { vars: main.vars, functions: main.functions } : main
  const report = { isolated, main: mainSummary, imageLoad }
  console.info('[ComicFlow spike] 1-2-02 probe\n' + JSON.stringify(report, null, 2))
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

    window.__comicflowSpike = { probe: runSpikeProbe, prefetch: prefetchNext, go: goNext }
    void runSpikeProbe()
  },
})
