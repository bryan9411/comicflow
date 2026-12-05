import { browser, type Browser } from 'wxt/browser'
import { normalizeSettings, type Settings } from './settings-schema'

/** 存在 `chrome.storage.local`；不用 sync，避免帳號同步帶出閱讀習慣以外的資料。 */
export const SETTINGS_KEY = 'settings'

export async function loadSettings(): Promise<Settings> {
  const result = await browser.storage.local.get(SETTINGS_KEY)
  return normalizeSettings(result[SETTINGS_KEY])
}

/** 合併部分設定後整理、寫回，並回傳寫入後的完整設定。 */
export async function updateSettings(patch: Partial<Settings>): Promise<Settings> {
  const next = normalizeSettings({ ...(await loadSettings()), ...patch })
  await browser.storage.local.set({ [SETTINGS_KEY]: next })
  return next
}

/** 設定變更時以整理過的完整設定呼叫 `cb`；回傳取消訂閱函式。 */
export function subscribeSettings(cb: (settings: Settings) => void): () => void {
  const listener = (
    changes: Record<string, Browser.storage.StorageChange>,
    areaName: string,
  ): void => {
    if (areaName !== 'local' || !(SETTINGS_KEY in changes)) return
    cb(normalizeSettings(changes[SETTINGS_KEY].newValue))
  }
  browser.storage.onChanged.addListener(listener)
  return () => browser.storage.onChanged.removeListener(listener)
}
