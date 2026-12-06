import { h, render } from 'preact'
import { act } from 'preact/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NextChapterStatus } from '@/src/preload/next-chapter'

const sendToTab = vi.fn()
vi.mock('@/src/core/messages', () => ({ sendToTab: (...args: unknown[]) => sendToTab(...args) }))

const { NextChapterCard } = await import('@/entrypoints/popup/NextChapterCard')

const NEXT: NextChapterStatus = {
  url: 'https://example.com/353',
  label: '第 353 話',
  state: 'ready',
}

describe('NextChapterCard', () => {
  let root: HTMLElement
  const close = vi.fn()

  function mount(next: NextChapterStatus | undefined) {
    act(() => render(h(NextChapterCard, { tabId: 7, next }), root))
  }

  const title = () => root.querySelector('.next-card__title')!.textContent
  const button = () => root.querySelector<HTMLButtonElement>('.next-card__btn')!

  beforeEach(() => {
    root = document.createElement('div')
    document.body.append(root)
    sendToTab.mockReset()
    close.mockReset()
    vi.spyOn(window, 'close').mockImplementation(close)
  })

  afterEach(() => {
    render(null, root)
    root.remove()
    vi.restoreAllMocks()
  })

  it('就緒：琥珀點、就緒標題與「秒開跳轉」，話數數字用等寬字', () => {
    mount(NEXT)
    expect(root.querySelector('.next-card')!.hasAttribute('data-ready')).toBe(true)
    expect(title()).toBe('預載換話不漏記 · 下一話已於記憶體暫存就緒')
    expect(button().textContent).toBe('秒開跳轉第 353 話')
    expect(button().querySelector('.next-card__num')!.textContent).toBe('353')
    expect(button().disabled).toBe(false)
  })

  it.each(['idle', 'prefetching', 'failed'] as const)('%s：標題改為下一話話數，按鈕仍可用', (state) => {
    mount({ ...NEXT, state })
    expect(root.querySelector('.next-card')!.hasAttribute('data-ready')).toBe(false)
    expect(title()).toBe('下一話：第 353 話')
    expect(button().textContent).toBe('前往第 353 話')
    expect(button().disabled).toBe(false)
  })

  it('尚未解析到話數：標題只寫「下一話」', () => {
    mount({ url: NEXT.url, state: 'idle' })
    expect(title()).toBe('下一話')
    expect(button().textContent).toBe('前往下一話')
  })

  it('沒有下一話：按鈕停用並顯示「已是最新一話」', () => {
    mount(undefined)
    expect(button().disabled).toBe(true)
    expect(button().textContent).toBe('已是最新一話')
  })

  it('按下送出 GO_NEXT_CHAPTER 後關閉 Popup；重複點擊只送一次', async () => {
    sendToTab.mockResolvedValue({ ok: true })
    mount(NEXT)
    await act(async () => {
      button().click()
      button().click()
    })
    expect(sendToTab).toHaveBeenCalledTimes(1)
    expect(sendToTab).toHaveBeenCalledWith(7, { type: 'GO_NEXT_CHAPTER' })
    expect(close).toHaveBeenCalledTimes(1)
  })

  it('換話失敗時顯示錯誤、不關閉 Popup', async () => {
    sendToTab.mockResolvedValue({ ok: false, reason: 'no-next-chapter' })
    mount(NEXT)
    await act(async () => {
      button().click()
    })
    expect(close).not.toHaveBeenCalled()
    expect(root.querySelector('.next-card__error')!.textContent).toBe(
      '無法換話，重新整理頁面後再試',
    )
  })
})
