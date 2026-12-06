import { listenReinject } from '@/src/core/reinject'
import { SITES_KEY, syncContentScripts, type SyncOptions } from '@/src/core/site-registry'

function sync(options?: SyncOptions): void {
  syncContentScripts(options).catch(() => {
    // 錯誤已在 syncContentScripts 內記錄
  })
}

/** 以實際權限為準：同步時把已記住但沒有權限的網站改為未記住。 */
const reconcile = () => sync({ reconcile: true })

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(reconcile)
  browser.runtime.onStartup.addListener(reconcile)
  // Popup 在權限對話框出現時可能被關閉，因此由背景腳本監聽權限與紀錄的變化來同步。
  browser.permissions.onAdded.addListener(() => sync())
  // 使用者從 Chrome 設定移除網站權限時，網站紀錄也改為未記住。
  browser.permissions.onRemoved.addListener(reconcile)
  browser.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === 'local' && SITES_KEY in changes) sync()
  })
  // 未記住的網站換話後，在同一分頁重新注入閱讀器（監聽須在頂層同步註冊）
  listenReinject()
})
