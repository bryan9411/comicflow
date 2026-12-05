import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'
import { DEFAULT_SETTINGS, type Settings } from '@/src/core/settings-schema'
import { loadSettings } from '@/src/core/settings-store'
import { createSettingsWriter, SLIDER_THROTTLE_MS } from '@/src/popup/useSettings'

function setup(write?: (patch: Partial<Settings>) => Promise<Settings>) {
  const onSaved = vi.fn<(s: Settings) => void>()
  const onError = vi.fn<(e: unknown) => void>()
  const writer = createSettingsWriter({ write, onSaved, onError })
  return { writer, onSaved, onError }
}

/** 讓排在 promise 鏈上的寫入全部跑完。 */
async function settle() {
  for (let i = 0; i < 20; i++) await Promise.resolve()
  await vi.advanceTimersByTimeAsync(0)
}

describe('createSettingsWriter', () => {
  beforeEach(() => {
    fakeBrowser.reset()
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('開關變更立刻寫入，完成後回報完整設定', async () => {
    const { writer, onSaved } = setup()
    writer.set({ mode: 'spread' })
    expect(writer.busy).toBe(true)
    await settle()
    expect(writer.busy).toBe(false)
    expect(onSaved).toHaveBeenCalledWith({ ...DEFAULT_SETTINGS, mode: 'spread' })
    expect(await loadSettings()).toEqual({ ...DEFAULT_SETTINGS, mode: 'spread' })
  })

  it('連續變更依序寫入，不會互相覆蓋', async () => {
    const { writer, onSaved } = setup()
    writer.set({ mode: 'single' })
    writer.set({ direction: 'ltr' })
    writer.set({ darkBackground: false })
    await settle()
    const expected = {
      ...DEFAULT_SETTINGS,
      mode: 'single',
      direction: 'ltr',
      darkBackground: false,
    }
    expect(await loadSettings()).toEqual(expected)
    // 中間的寫入完成時仍有後續變更，只在最後回報一次
    expect(onSaved).toHaveBeenCalledTimes(1)
    expect(onSaved).toHaveBeenCalledWith(expected)
  })

  it('滑桿拖曳時每 100ms 最多寫一次，最後一個值一定寫入', async () => {
    const write = vi.fn((patch: Partial<Settings>) =>
      Promise.resolve({ ...DEFAULT_SETTINGS, ...patch }),
    )
    const { writer } = setup(write)
    writer.set({ stripWidth: 780 }, { throttle: true })
    await settle()
    expect(write).toHaveBeenCalledTimes(1)
    expect(write).toHaveBeenLastCalledWith({ stripWidth: 780 })
    writer.set({ stripWidth: 800 }, { throttle: true })
    writer.set({ stripWidth: 820 }, { throttle: true })
    await settle()
    expect(write).toHaveBeenCalledTimes(1)
    expect(writer.busy).toBe(true)

    await vi.advanceTimersByTimeAsync(SLIDER_THROTTLE_MS)
    expect(write).toHaveBeenCalledTimes(2)
    expect(write).toHaveBeenLastCalledWith({ stripWidth: 820 })

    // 沒有新值：節流結束，不再多寫
    await vi.advanceTimersByTimeAsync(SLIDER_THROTTLE_MS * 3)
    expect(write).toHaveBeenCalledTimes(2)
    expect(writer.busy).toBe(false)
  })

  it('放開滑桿（不節流）時立刻寫入最後的值', async () => {
    const write = vi.fn((patch: Partial<Settings>) =>
      Promise.resolve({ ...DEFAULT_SETTINGS, ...patch }),
    )
    const { writer } = setup(write)
    writer.set({ stripWidth: 780 }, { throttle: true })
    writer.set({ stripWidth: 900 }, { throttle: true })
    writer.set({ stripWidth: 900 })
    await settle()
    expect(write).toHaveBeenCalledTimes(2)
    expect(write).toHaveBeenLastCalledWith({ stripWidth: 900 })
    await vi.advanceTimersByTimeAsync(SLIDER_THROTTLE_MS)
    expect(write).toHaveBeenCalledTimes(2)
  })

  it('dispose 會寫入還在節流中的值', async () => {
    const { writer } = setup()
    writer.set({ stripWidth: 780 }, { throttle: true })
    writer.set({ stripWidth: 1000 }, { throttle: true })
    writer.dispose()
    await settle()
    expect((await loadSettings()).stripWidth).toBe(1000)
  })

  it('寫入失敗時回報錯誤，後續寫入仍會進行', async () => {
    let fail = true
    const write = vi.fn((patch: Partial<Settings>) =>
      fail
        ? Promise.reject(new Error('quota'))
        : Promise.resolve({ ...DEFAULT_SETTINGS, ...patch }),
    )
    const { writer, onSaved, onError } = setup(write)
    writer.set({ mode: 'single' })
    await settle()
    expect(onError).toHaveBeenCalledTimes(1)
    expect(writer.busy).toBe(false)

    fail = false
    writer.set({ mode: 'spread' })
    await settle()
    expect(onSaved).toHaveBeenCalledWith({ ...DEFAULT_SETTINGS, mode: 'spread' })
  })
})
