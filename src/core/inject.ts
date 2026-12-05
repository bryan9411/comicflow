import { browser } from 'wxt/browser'
import { READER_SCRIPT_FILE } from './site-registry'

export type InjectResult = { ok: true } | { ok: false; reason: 'restricted' | 'error' }

/**
 * 擴充套件能否在這個網址注入腳本。只接受 http／https：`chrome://`、`chrome-extension://`、
 * `about:`、`file://`（ComicFlow 不請求本機檔案存取）一律不行；Chrome 線上應用程式商店也禁止注入。
 */
export function isInjectableUrl(url: string | undefined): boolean {
  if (!url) return false
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return false
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false
  if (parsed.hostname === 'chromewebstore.google.com') return false
  if (parsed.hostname === 'chrome.google.com' && parsed.pathname.startsWith('/webstore')) {
    return false
  }
  return true
}

/** Chrome 拒絕注入時的錯誤：受保護的網址、商店頁、錯誤頁、沒有 activeTab。 */
const RESTRICTED_ERROR = /cannot be scripted|cannot access|error page|missing host permission/i

/**
 * 在分頁注入閱讀器內容腳本，並標記來源為 Popup（內容腳本據此一律進入沉浸模式）。
 * 已注入過的分頁再注入一次時，內容腳本只會重新進入，不會重複建立。
 */
export async function injectReader(tabId: number): Promise<InjectResult> {
  try {
    const tab = await browser.tabs.get(tabId)
    if (!isInjectableUrl(tab.url)) return { ok: false, reason: 'restricted' }

    // 先在隔離世界標記來源，閱讀器腳本執行時讀取。
    await browser.scripting.executeScript({
      target: { tabId },
      func: () => {
        window.__comicflowInjectedBy = 'popup'
      },
    })
    await browser.scripting.executeScript({ target: { tabId }, files: [READER_SCRIPT_FILE] })
    return { ok: true }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (RESTRICTED_ERROR.test(message)) return { ok: false, reason: 'restricted' }
    console.error('[ComicFlow] 注入失敗', error)
    return { ok: false, reason: 'error' }
  }
}
