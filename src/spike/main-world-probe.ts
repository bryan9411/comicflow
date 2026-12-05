/**
 * 技術驗證探勘（1-2-02）：漫畫人的圖片清單放在頁面主世界的全域變數 `newImgs`
 * （由 `eval(function(p,a,c,k,e,d)…)` 打包腳本產生），隔離世界的內容腳本讀不到。
 * 內容腳本無法呼叫 `chrome.scripting`，因此請背景腳本用
 * `executeScript({ world: 'MAIN' })` 讀出（只讀，不修改）後回傳。1-3-02 刪除。
 */
import { browser } from 'wxt/browser'

export const MAIN_WORLD_PROBE_MESSAGE = 'comicflow:spike:main-world-probe'

export interface MainWorldProbeResult {
  /** 全域變數的型別與值（陣列只列長度與前幾項）。 */
  vars: Record<string, unknown>
  /** 頁面函式是否存在：翻頁、換話、寫入閱讀紀錄。 */
  functions: Record<string, boolean>
  /** `newImgs` 的完整清單（未遮蔽，供後續載入測試使用）。 */
  imageUrls: string[]
}

/**
 * 在頁面主世界執行。會被序列化注入，不能引用外部變數。
 */
function readPageGlobals(): MainWorldProbeResult {
  const w = window as unknown as Record<string, unknown>
  const names = [
    'newImgs',
    'isBar',
    'cid',
    'mid',
    'DM5_CID',
    'DM5_MID',
    'DM5_READMODE',
    'DM5_CURRENTURL',
    'DM5_CHAPTERENDURL',
    'DM5_USERID',
    'USER_ID',
    'pageNow',
    'newPageIndex',
    'imgsLen',
  ]
  const vars: Record<string, unknown> = {}
  for (const name of names) {
    const value = w[name]
    if (Array.isArray(value)) {
      vars[name] = {
        type: 'array',
        length: value.length,
        first: value.slice(0, 3).map((v) => String(v).replace(/([?&]key=)[^&#]*/gi, '$1…')),
      }
    } else if (value === undefined || value === null || typeof value !== 'object') {
      vars[name] = value === undefined ? '(undefined)' : value
    } else {
      vars[name] = `(${typeof value})`
    }
  }
  const fnNames = ['nextPage', 'prevPage', 'pushHistory', 'setReadHistory', 'openwinnextchapter']
  const functions: Record<string, boolean> = {}
  for (const name of fnNames) functions[name] = typeof w[name] === 'function'

  const imgs = w.newImgs
  return {
    vars,
    functions,
    imageUrls: Array.isArray(imgs) ? imgs.map(String) : [],
  }
}

/** 背景腳本呼叫：收到內容腳本的請求後在其分頁主世界執行 `readPageGlobals`。 */
export function registerMainWorldProbeHandler(): void {
  browser.runtime.onMessage.addListener((message: unknown, sender) => {
    if (message !== MAIN_WORLD_PROBE_MESSAGE) return undefined
    const tabId = sender.tab?.id
    if (tabId === undefined) return undefined
    return browser.scripting
      .executeScript({
        target: { tabId, frameIds: [sender.frameId ?? 0] },
        world: 'MAIN',
        func: readPageGlobals,
      })
      .then(([injection]) => injection?.result ?? null)
      .catch((error: unknown) => ({ error: String(error) }))
  })
}

/** 內容腳本呼叫。 */
export function requestMainWorldProbe(): Promise<MainWorldProbeResult | { error: string } | null> {
  return browser.runtime.sendMessage(MAIN_WORLD_PROBE_MESSAGE)
}
