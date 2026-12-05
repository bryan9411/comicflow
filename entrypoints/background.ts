import { SITES_KEY, syncContentScripts } from '@/src/core/site-registry'
import { registerMainWorldProbeHandler } from '@/src/spike/main-world-probe'
import { registerReinjectWatchHandler } from '@/src/spike/prefetch-probe'

function sync(): void {
  syncContentScripts().catch(() => {
    // 錯誤已在 syncContentScripts 內記錄
  })
}

export default defineBackground(() => {
  browser.runtime.onInstalled.addListener(sync)
  browser.runtime.onStartup.addListener(sync)
  // Popup 在權限對話框出現時可能被關閉，因此由背景腳本監聽權限與紀錄的變化來同步。
  browser.permissions.onAdded.addListener(sync)
  browser.permissions.onRemoved.addListener(sync)
  browser.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === 'local' && SITES_KEY in changes) sync()
  })
  // 技術驗證（1-2-02）：替內容腳本讀取頁面主世界的變數。1-3-02 刪除。
  registerMainWorldProbeHandler()
  // 技術驗證（1-2-03）：跳轉後試著注入，檢查 activeTab 授權是否被收回。1-3-02 刪除。
  registerReinjectWatchHandler()
})
