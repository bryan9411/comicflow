import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'
import { originPattern } from '@/src/core/permissions'
import {
  REINJECT_KEY,
  REINJECT_TTL,
  handleChapterSwitch,
  handleTabComplete,
  handleTabRemoved,
  listenReinject,
} from '@/src/core/reinject'
import { rememberSite } from '@/src/core/site-registry'

const ORIGIN = 'https://comic.example'
const NEXT = `${ORIGIN}/book/6.html`
const NOW = 1_000_000

let granted: Set<string>

const records = async () => (await fakeBrowser.storage.session.get(REINJECT_KEY))[REINJECT_KEY]

beforeEach(() => {
  fakeBrowser.reset()
  granted = new Set()
  const permissions = fakeBrowser.permissions as unknown as Record<string, unknown>
  permissions.contains = async ({ origins }: { origins: string[] }) =>
    origins.every((o) => granted.has(o))
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('handleChapterSwitch', () => {
  it('未記住的網站登記分頁，回傳會重新注入', async () => {
    expect(await handleChapterSwitch(7, NEXT, { now: () => NOW })).toEqual({ reinject: true })
    expect(await records()).toEqual({ 7: { tabId: 7, origin: ORIGIN, at: NOW } })
  })

  it('已記住且有權限的網站不登記（由註冊的內容腳本自行進入）', async () => {
    await rememberSite(ORIGIN)
    granted.add(originPattern(ORIGIN))
    expect(await handleChapterSwitch(7, NEXT, { now: () => NOW })).toEqual({ reinject: false })
    expect(await records()).toBeUndefined()
  })

  it('已記住但沒有權限（不會註冊內容腳本）時仍登記', async () => {
    await rememberSite(ORIGIN)
    expect(await handleChapterSwitch(7, NEXT)).toEqual({ reinject: true })
  })

  it('只有權限、沒有記住時仍登記', async () => {
    granted.add(originPattern(ORIGIN))
    expect(await handleChapterSwitch(7, NEXT)).toEqual({ reinject: true })
  })

  it('不是 http／https 網址不登記，並移除該分頁舊紀錄', async () => {
    await handleChapterSwitch(7, NEXT)
    expect(await handleChapterSwitch(7, 'chrome://extensions/')).toEqual({ reinject: false })
    expect(await records()).toBeUndefined()
  })

  it('登記時順便清掉其他分頁的過期紀錄', async () => {
    await handleChapterSwitch(1, NEXT, { now: () => NOW })
    await handleChapterSwitch(2, NEXT, { now: () => NOW + REINJECT_TTL + 1 })
    expect(Object.keys((await records()) as object)).toEqual(['2'])
  })
})

describe('handleTabComplete', () => {
  it('60 秒內載入完成：移除紀錄並注入', async () => {
    const inject = vi.fn(async () => ({ ok: true }) as const)
    await handleChapterSwitch(7, NEXT, { now: () => NOW })
    expect(await handleTabComplete(7, NEXT, { inject, now: () => NOW + REINJECT_TTL })).toBe(true)
    expect(inject).toHaveBeenCalledExactlyOnceWith(7)
    expect(await records()).toBeUndefined()

    // 紀錄已移除：之後同一分頁再載入完成不會重複注入
    expect(await handleTabComplete(7, NEXT, { inject })).toBe(false)
    expect(inject).toHaveBeenCalledTimes(1)
  })

  it('沒有紀錄的分頁不注入', async () => {
    const inject = vi.fn()
    await handleChapterSwitch(7, NEXT)
    expect(await handleTabComplete(8, NEXT, { inject })).toBe(false)
    expect(inject).not.toHaveBeenCalled()
    expect(await records()).toHaveProperty('7')
  })

  it('超過 60 秒的紀錄丟棄、不注入', async () => {
    const inject = vi.fn()
    await handleChapterSwitch(7, NEXT, { now: () => NOW })
    expect(await handleTabComplete(7, NEXT, { inject, now: () => NOW + REINJECT_TTL + 1 })).toBe(
      false,
    )
    expect(inject).not.toHaveBeenCalled()
    expect(await records()).toBeUndefined()
  })

  it('已離開原網站時不注入；網址無法取得時照樣嘗試', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {})
    const inject = vi.fn(async () => ({ ok: true }) as const)
    await handleChapterSwitch(7, NEXT)
    expect(await handleTabComplete(7, 'https://other.example/', { inject })).toBe(false)
    expect(inject).not.toHaveBeenCalled()

    await handleChapterSwitch(7, NEXT)
    expect(await handleTabComplete(7, undefined, { inject })).toBe(true)
  })

  it('注入失敗時靜默放棄，只記一行 info', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    const error = vi.spyOn(console, 'error')
    await handleChapterSwitch(7, NEXT)
    const inject = async () => ({ ok: false, reason: 'restricted' }) as const
    expect(await handleTabComplete(7, NEXT, { inject })).toBe(false)
    expect(info).toHaveBeenCalledTimes(1)
    expect(error).not.toHaveBeenCalled()
    expect(await records()).toBeUndefined()
  })
})

describe('handleTabRemoved', () => {
  it('分頁關閉時移除該分頁紀錄', async () => {
    await handleChapterSwitch(7, NEXT)
    await handleChapterSwitch(8, NEXT)
    await handleTabRemoved(7)
    expect(Object.keys((await records()) as object)).toEqual(['8'])
    await handleTabRemoved(8)
    expect(await records()).toBeUndefined()
  })
})

describe('listenReinject', () => {
  const sender = { tab: { id: 7 } } as never

  it('收到 CHAPTER_SWITCH 回應登記結果；載入完成時注入；取消後不再處理', async () => {
    const inject = vi.fn(async () => ({ ok: true }) as const)
    const stop = listenReinject({ inject })

    const sendResponse = vi.fn()
    const [handled] = await fakeBrowser.runtime.onMessage.trigger(
      { type: 'CHAPTER_SWITCH', url: NEXT },
      sender,
      sendResponse,
    )
    expect(handled).toBe(true)
    await vi.waitFor(() => expect(sendResponse).toHaveBeenCalledWith({ reinject: true }))

    await fakeBrowser.tabs.onUpdated.trigger(7, { status: 'loading' }, { id: 7 } as never)
    expect(inject).not.toHaveBeenCalled()
    await fakeBrowser.tabs.onUpdated.trigger(7, { status: 'complete' }, {
      id: 7,
      url: NEXT,
    } as never)
    await vi.waitFor(() => expect(inject).toHaveBeenCalledExactlyOnceWith(7))

    stop()
    expect(fakeBrowser.runtime.onMessage.hasListeners()).toBe(false)
    expect(fakeBrowser.tabs.onUpdated.hasListeners()).toBe(false)
    expect(fakeBrowser.tabs.onRemoved.hasListeners()).toBe(false)
  })

  it('不屬於 CHAPTER_SWITCH 的訊息不處理；沒有分頁的寄件者回 reinject: false', async () => {
    listenReinject()
    const sendResponse = vi.fn()
    const [ignored] = await fakeBrowser.runtime.onMessage.trigger(
      { type: 'GET_STATUS' },
      sender,
      sendResponse,
    )
    expect(ignored).toBeUndefined()

    await fakeBrowser.runtime.onMessage.trigger(
      { type: 'CHAPTER_SWITCH', url: NEXT },
      {} as never,
      sendResponse,
    )
    expect(sendResponse).toHaveBeenCalledExactlyOnceWith({ reinject: false })
    expect(await records()).toBeUndefined()
  })

  it('分頁關閉時移除紀錄', async () => {
    listenReinject()
    await handleChapterSwitch(7, NEXT)
    await fakeBrowser.tabs.onRemoved.trigger(7, { windowId: 1, isWindowClosing: false })
    await vi.waitFor(async () => expect(await records()).toBeUndefined())
  })
})
