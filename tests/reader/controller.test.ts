import { describe, expect, it, vi } from 'vitest'
import type { ChapterData, DetectResult } from '@/src/core/types'
import { createController } from '@/src/reader/controller'
import type { DegradeOptions } from '@/src/reader/degrade'
import type { ReaderHandle } from '@/src/reader/mount'

const CHAPTER: ChapterData = {
  title: '測試漫畫',
  pages: [{ index: 0, src: 'https://example.com/1.jpg' }],
  source: 'generic',
}

function fakeMount() {
  const destroy = vi.fn()
  const mount = vi.fn<(chapter: ChapterData) => ReaderHandle>(
    () => ({ host: {} as HTMLElement, destroy }) as ReaderHandle,
  )
  return { mount, destroy }
}

describe('createController', () => {
  it('enter 掛載、exit 卸下，active 跟著變', () => {
    const { mount, destroy } = fakeMount()
    const c = createController({ kind: 'images', chapter: CHAPTER }, { mount })
    expect(c.active).toBe(false)

    expect(c.enter()).toEqual({ ok: true })
    expect(c.active).toBe(true)
    expect(mount).toHaveBeenCalledWith(CHAPTER, document)

    expect(c.exit()).toEqual({ ok: true })
    expect(c.active).toBe(false)
    expect(destroy).toHaveBeenCalledTimes(1)
  })

  it('重複 enter 不重複掛載；未進入時 exit 不出錯', () => {
    const { mount, destroy } = fakeMount()
    const c = createController({ kind: 'images', chapter: CHAPTER }, { mount })
    expect(c.exit()).toEqual({ ok: true })
    c.enter()
    c.enter()
    expect(mount).toHaveBeenCalledTimes(1)
    expect(destroy).not.toHaveBeenCalled()
  })

  it('退出後再次進入沿用同一份偵測結果', () => {
    const { mount } = fakeMount()
    const result: DetectResult = { kind: 'images', chapter: CHAPTER }
    const c = createController(result, { mount })
    c.enter()
    c.exit()
    c.enter()
    expect(mount).toHaveBeenCalledTimes(2)
    expect(mount.mock.calls[1]![0]).toBe(CHAPTER)
    expect(c.result).toBe(result)
  })

  it('toggle 在進入與退出間切換', () => {
    const { mount, destroy } = fakeMount()
    const c = createController({ kind: 'images', chapter: CHAPTER }, { mount })
    c.toggle()
    expect(c.active).toBe(true)
    c.toggle()
    expect(c.active).toBe(false)
    expect(destroy).toHaveBeenCalledTimes(1)
  })

  it('沒有偵測到內容時不掛載', () => {
    const { mount } = fakeMount()
    const degrade = vi.fn()
    const c = createController({ kind: 'none' }, { mount, degrade })
    expect(c.enter()).toEqual({ ok: false, reason: 'not-detected' })
    expect(c.active).toBe(false)
    expect(mount).not.toHaveBeenCalled()
    expect(degrade).not.toHaveBeenCalled()
  })
})

describe('Canvas 站', () => {
  it('進入降級模式而不掛覆蓋層，帶上適配器的 purifySelectors 與閱讀畫布', () => {
    document.body.innerHTML = `<main><canvas width="800" height="1150"></canvas><canvas width="20" height="20"></canvas></main>`
    const { mount } = fakeMount()
    const exit = vi.fn()
    const degrade = vi.fn<(doc: Document, options: DegradeOptions) => { exit: () => void }>(() => ({
      exit,
    }))
    const c = createController(
      { kind: 'canvas', title: 't' },
      { mount, degrade, purifySelectors: ['.site-bar'] },
    )

    expect(c.enter()).toEqual({ ok: true })
    expect(c.active).toBe(true)
    expect(c.degraded).toBe(true)
    expect(mount).not.toHaveBeenCalled()
    const options = degrade.mock.calls[0]![1]
    expect(options.purifySelectors).toEqual(['.site-bar'])
    expect(options.canvases).toEqual([document.querySelector('canvas')])

    c.toggle()
    expect(exit).toHaveBeenCalledTimes(1)
    expect(c.active).toBe(false)
    expect(c.degraded).toBe(false)
  })
})
