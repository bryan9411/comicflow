import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'
import { DEFAULT_SETTINGS } from '@/src/core/settings-schema'
import {
  SETTINGS_KEY,
  loadSettings,
  subscribeSettings,
  updateSettings,
} from '@/src/core/settings-store'

describe('settings-store', () => {
  beforeEach(() => {
    fakeBrowser.reset()
  })

  it('沒有儲存過時回傳預設值', async () => {
    expect(await loadSettings()).toEqual(DEFAULT_SETTINGS)
  })

  it('update 後 load 取得新值', async () => {
    const saved = await updateSettings({ mode: 'spread', stripWidth: 900 })
    expect(saved).toEqual({ ...DEFAULT_SETTINGS, mode: 'spread', stripWidth: 900 })
    expect(await loadSettings()).toEqual(saved)
  })

  it('多次 update 會合併，不會蓋掉先前的欄位', async () => {
    await updateSettings({ mode: 'single' })
    await updateSettings({ direction: 'ltr' })
    const s = await loadSettings()
    expect(s.mode).toBe('single')
    expect(s.direction).toBe('ltr')
  })

  it('寫入前會整理數值', async () => {
    const saved = await updateSettings({ stripWidth: 5000 })
    expect(saved.stripWidth).toBe(1400)
    const stored = await fakeBrowser.storage.local.get(SETTINGS_KEY)
    expect((stored[SETTINGS_KEY] as { stripWidth: number }).stripWidth).toBe(1400)
  })

  it('讀到損壞或舊版資料時補預設、修正範圍', async () => {
    await fakeBrowser.storage.local.set({ [SETTINGS_KEY]: { mode: 'foo', stripWidth: 771 } })
    expect(await loadSettings()).toEqual({ ...DEFAULT_SETTINGS, stripWidth: 780 })
  })

  it('subscribe 收到整理過的完整設定，取消訂閱後不再收到', async () => {
    const cb = vi.fn()
    const unsubscribe = subscribeSettings(cb)

    await updateSettings({ darkBackground: false })
    expect(cb).toHaveBeenCalledTimes(1)
    expect(cb).toHaveBeenLastCalledWith({ ...DEFAULT_SETTINGS, darkBackground: false })

    unsubscribe()
    await updateSettings({ darkBackground: true })
    expect(cb).toHaveBeenCalledTimes(1)
  })

  it('其他鍵或其他儲存區的變更不會觸發', async () => {
    const cb = vi.fn()
    const unsubscribe = subscribeSettings(cb)
    await fakeBrowser.storage.local.set({ sites: {} })
    await fakeBrowser.storage.sync.set({ [SETTINGS_KEY]: { mode: 'single' } })
    expect(cb).not.toHaveBeenCalled()
    unsubscribe()
  })
})
