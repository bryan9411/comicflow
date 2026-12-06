import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'
import {
  RESUME_KEY,
  RESUME_TTL,
  SWITCH_NOTIFY_TIMEOUT,
  goToNextChapter,
  takeResume,
} from '@/src/preload/chapter-switch'

const FROM = 'https://comic.example/book/5.html'
const NEXT = 'https://comic.example/book/6.html'
const NOW = 1_000_000

beforeEach(() => {
  sessionStorage.clear()
  fakeBrowser.reset()
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('takeResume', () => {
  it('讀出 60 秒內的標記並清除', () => {
    sessionStorage.setItem(RESUME_KEY, JSON.stringify({ mode: 'spread', from: FROM, at: NOW }))
    expect(takeResume(sessionStorage, NOW + RESUME_TTL)).toEqual({
      mode: 'spread',
      from: FROM,
      at: NOW,
    })
    expect(sessionStorage.getItem(RESUME_KEY)).toBeNull()
    expect(takeResume(sessionStorage, NOW)).toBeNull()
  })

  it('沒有模式的標記（未在閱讀版面中換話）也有效', () => {
    sessionStorage.setItem(RESUME_KEY, JSON.stringify({ from: FROM, at: NOW }))
    expect(takeResume(sessionStorage, NOW + 10)).toEqual({ from: FROM, at: NOW })
  })

  it('超過 60 秒或時間在未來的標記無效，同樣清除', () => {
    sessionStorage.setItem(RESUME_KEY, JSON.stringify({ mode: 'strip', from: FROM, at: NOW }))
    expect(takeResume(sessionStorage, NOW + RESUME_TTL + 1)).toBeNull()
    expect(sessionStorage.getItem(RESUME_KEY)).toBeNull()

    sessionStorage.setItem(RESUME_KEY, JSON.stringify({ mode: 'strip', from: FROM, at: NOW }))
    expect(takeResume(sessionStorage, NOW - 1)).toBeNull()
  })

  it('格式不符的標記無效，同樣清除', () => {
    for (const raw of [
      'not json',
      '{}',
      '{"from":1,"at":1}',
      `{"mode":"book","from":"${FROM}","at":1}`,
    ]) {
      sessionStorage.setItem(RESUME_KEY, raw)
      expect(takeResume(sessionStorage, 1)).toBeNull()
      expect(sessionStorage.getItem(RESUME_KEY)).toBeNull()
    }
  })

  it('沒有 sessionStorage 或讀取丟錯時視為沒有標記', () => {
    expect(takeResume(null)).toBeNull()
    const broken = {
      getItem: () => {
        throw new Error('SecurityError')
      },
    } as unknown as Storage
    expect(takeResume(broken)).toBeNull()
  })
})

describe('goToNextChapter', () => {
  it('寫入標記 → 通知背景腳本 → 跳轉', async () => {
    const order: string[] = []
    const notify = vi.fn(async (url: string) => {
      order.push(`notify ${url}`)
      expect(JSON.parse(sessionStorage.getItem(RESUME_KEY)!)).toEqual({
        mode: 'single',
        from: FROM,
        at: NOW,
      })
      return { reinject: true }
    })
    const assign = vi.fn((url: string) => order.push(`assign ${url}`))

    const response = await goToNextChapter(NEXT, {
      mode: 'single',
      from: FROM,
      storage: sessionStorage,
      notify,
      assign,
      now: () => NOW,
    })

    expect(response).toEqual({ ok: true })
    expect(order).toEqual([`notify ${NEXT}`, `assign ${NEXT}`])
  })

  it('沒有下一話時不寫標記、不跳轉', async () => {
    const notify = vi.fn()
    const assign = vi.fn()
    expect(await goToNextChapter(undefined, { storage: sessionStorage, notify, assign })).toEqual({
      ok: false,
      reason: 'no-next-chapter',
    })
    expect(sessionStorage.getItem(RESUME_KEY)).toBeNull()
    expect(notify).not.toHaveBeenCalled()
    expect(assign).not.toHaveBeenCalled()
  })

  it('背景腳本 300 ms 內沒回應就照樣跳轉', async () => {
    vi.useFakeTimers()
    const assign = vi.fn()
    const done = goToNextChapter(NEXT, {
      from: FROM,
      storage: sessionStorage,
      notify: () => new Promise(() => {}),
      assign,
    })
    await vi.advanceTimersByTimeAsync(SWITCH_NOTIFY_TIMEOUT - 1)
    expect(assign).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(await done).toEqual({ ok: true })
    expect(assign).toHaveBeenCalledExactlyOnceWith(NEXT)
  })

  it('通知失敗或寫不進標記時仍然跳轉', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const assign = vi.fn()
    const readonlyStorage = {
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
    } as unknown as Storage
    await goToNextChapter(NEXT, {
      from: FROM,
      storage: readonlyStorage,
      notify: () => Promise.reject(new Error('boom')),
      assign,
    })
    await goToNextChapter(NEXT, {
      from: FROM,
      storage: sessionStorage,
      notify: () => {
        throw new Error('sync boom')
      },
      assign,
    })
    expect(assign).toHaveBeenCalledTimes(2)
  })

  it('預設送 CHAPTER_SWITCH；背景腳本沒有接收端時照樣跳轉', async () => {
    const sendMessage = vi
      .spyOn(fakeBrowser.runtime, 'sendMessage')
      .mockRejectedValue(new Error('Could not establish connection. Receiving end does not exist.'))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const assign = vi.fn()
    await goToNextChapter(NEXT, { from: FROM, storage: sessionStorage, assign })
    expect(sendMessage).toHaveBeenCalledWith({ type: 'CHAPTER_SWITCH', url: NEXT })
    expect(warn).not.toHaveBeenCalled()
    expect(assign).toHaveBeenCalledExactlyOnceWith(NEXT)
  })
})
