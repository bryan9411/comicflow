import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'
import { NOT_IMPLEMENTED, isReaderRequest, onMessage, sendToTab } from '@/src/core/messages'

/** 模擬 Chrome：tabs.sendMessage 轉給 runtime.onMessage，沒有接收端時丟出 Chrome 的錯誤訊息。 */
function routeTabMessages(): void {
  const tabs = fakeBrowser.tabs as unknown as Record<string, unknown>
  tabs.sendMessage = async (_tabId: number, msg: unknown) => {
    if (!fakeBrowser.runtime.onMessage.hasListeners()) {
      throw new Error('Could not establish connection. Receiving end does not exist.')
    }
    return fakeBrowser.runtime.sendMessage(msg)
  }
}

describe('messages', () => {
  let unsubscribe: (() => void) | undefined

  beforeEach(() => {
    fakeBrowser.reset()
    routeTabMessages()
  })

  afterEach(() => {
    unsubscribe?.()
    unsubscribe = undefined
  })

  it('GET_STATUS 往返取得內容腳本狀態', async () => {
    unsubscribe = onMessage({
      GET_STATUS: () => ({ injected: true, active: false, detect: 'pending' }),
    })
    expect(await sendToTab(1, { type: 'GET_STATUS' })).toEqual({
      injected: true,
      active: false,
      detect: 'pending',
    })
  })

  it('非同步處理的回應也能送回', async () => {
    unsubscribe = onMessage({
      GET_STATUS: () => ({ injected: true, active: false, detect: 'pending' }),
      ENTER_READER: async () => {
        await Promise.resolve()
        return { ok: true }
      },
    })
    expect(await sendToTab(1, { type: 'ENTER_READER' })).toEqual({ ok: true })
  })

  it('未實作的訊息回 not-implemented', async () => {
    unsubscribe = onMessage({
      GET_STATUS: () => ({ injected: true, active: false, detect: 'pending' }),
    })
    expect(await sendToTab(1, { type: 'START_PICKER' })).toEqual(NOT_IMPLEMENTED)
    expect(await sendToTab(1, { type: 'FORCE_CAPTURE' })).toEqual({
      ok: false,
      reason: 'not-implemented',
    })
  })

  it('處理函式丟錯時回 ok: false 而不是讓 Popup 卡住', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    unsubscribe = onMessage({
      GET_STATUS: () => ({ injected: true, active: false, detect: 'pending' }),
      EXIT_READER: () => {
        throw new Error('boom')
      },
    })
    expect(await sendToTab(1, { type: 'EXIT_READER' })).toEqual({ ok: false, reason: 'error' })
  })

  it('沒有接收端時回 { injected: false }', async () => {
    expect(await sendToTab(1, { type: 'GET_STATUS' })).toEqual({ injected: false })
  })

  it('取消註冊後視為沒有接收端', async () => {
    onMessage({
      GET_STATUS: () => ({ injected: true, active: true, detect: 'generic' }),
    })()
    expect(await sendToTab(1, { type: 'GET_STATUS' })).toEqual({ injected: false })
  })

  it('接收端沒有回應（undefined）時視為未注入', async () => {
    const tabs = fakeBrowser.tabs as unknown as Record<string, unknown>
    tabs.sendMessage = async () => undefined
    expect(await sendToTab(1, { type: 'GET_STATUS' })).toEqual({ injected: false })
  })

  it('其他錯誤照常丟出', async () => {
    const tabs = fakeBrowser.tabs as unknown as Record<string, unknown>
    tabs.sendMessage = async () => {
      throw new Error('No tab with id: 1.')
    }
    await expect(sendToTab(1, { type: 'GET_STATUS' })).rejects.toThrow('No tab with id')
  })

  it('不處理不屬於 ComicFlow 的訊息', () => {
    const sendResponse = vi.fn()
    unsubscribe = onMessage({
      GET_STATUS: () => ({ injected: true, active: false, detect: 'pending' }),
    })
    expect(isReaderRequest({ type: 'OTHER' })).toBe(false)
    expect(isReaderRequest(null)).toBe(false)
    expect(isReaderRequest('GET_STATUS')).toBe(false)
    expect(isReaderRequest({ type: 'GET_STATUS' })).toBe(true)
    return fakeBrowser.runtime.onMessage
      .trigger({ type: 'OTHER' }, {}, sendResponse)
      .then((results: unknown[]) => {
        expect(results).toEqual([undefined])
        expect(sendResponse).not.toHaveBeenCalled()
      })
  })
})
