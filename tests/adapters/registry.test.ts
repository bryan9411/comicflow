import { describe, expect, it, vi } from 'vitest'
import { genericAdapter } from '@/src/adapters/generic'
import { resolveDetector, runDetection, SITE_ADAPTERS } from '@/src/adapters/registry'
import type { SiteAdapter } from '@/src/adapters/types'
import type { DetectResult } from '@/src/core/types'
import genericLazyHtml from '../../dev/fixtures/generic-lazy.html?raw'

const IMAGES = (source: 'adapter' | 'custom'): DetectResult => ({
  kind: 'images',
  chapter: { title: 't', pages: [{ index: 0, src: 'https://a.example.com/1.jpg' }], source },
})

function fakeAdapter(
  id: string,
  host: string | null,
  result: DetectResult | Error,
): SiteAdapter & { detect: ReturnType<typeof vi.fn> } {
  return {
    id,
    name: id,
    matches: (url) => host === null || url.hostname === host || url.hostname.endsWith(`.${host}`),
    detect: vi.fn(() =>
      result instanceof Error ? Promise.reject(result) : Promise.resolve(result),
    ),
  }
}

const doc = () => new DOMParser().parseFromString(genericLazyHtml, 'text/html')

describe('resolveDetector', () => {
  const siteA = fakeAdapter('site-a', 'site-a.example', IMAGES('adapter'))
  const siteB = fakeAdapter('site-b', 'site-b.example', IMAGES('adapter'))
  const custom = fakeAdapter('custom', null, IMAGES('custom'))

  it('沒有專屬適配器與自訂規則時只有通用引擎', () => {
    expect(resolveDetector(new URL('https://other.example/'), null, [siteA, siteB])).toEqual([
      genericAdapter,
    ])
  })

  it('只列出網址符合的專屬適配器（含子網域）', () => {
    expect(
      resolveDetector(new URL('https://www.site-a.example/m1/'), null, [siteA, siteB]),
    ).toEqual([siteA, genericAdapter])
  })

  it('順序：專屬適配器 → 自訂規則 → 通用引擎', () => {
    expect(resolveDetector(new URL('https://site-b.example/'), custom, [siteA, siteB])).toEqual([
      siteB,
      custom,
      genericAdapter,
    ])
  })

  it('有自訂規則但沒有專屬適配器：自訂規則 → 通用引擎', () => {
    expect(resolveDetector(new URL('https://other.example/'), custom, [siteA])).toEqual([
      custom,
      genericAdapter,
    ])
  })

  it('預設使用已註冊的專屬適配器清單', () => {
    const url = new URL('https://other.example/')
    expect(resolveDetector(url)).toEqual(resolveDetector(url, null, SITE_ADAPTERS))
  })
})

describe('runDetection', () => {
  const url = new URL('http://localhost:5174/generic-lazy.html')

  it('採用第一個有結果的偵測器，不再呼叫後面的', async () => {
    const site = fakeAdapter('site', null, IMAGES('adapter'))
    const custom = fakeAdapter('custom', null, IMAGES('custom'))
    const { result, adapter } = await runDetection([site, custom, genericAdapter], doc(), url)
    expect(adapter).toBe(site)
    expect(result).toEqual(IMAGES('adapter'))
    expect(custom.detect).not.toHaveBeenCalled()
  })

  it('專屬適配器回傳 none 時退回通用引擎', async () => {
    const site = fakeAdapter('site', null, { kind: 'none' })
    const { result, adapter } = await runDetection([site, genericAdapter], doc(), url)
    expect(site.detect).toHaveBeenCalledOnce()
    expect(adapter).toBe(genericAdapter)
    expect(result.kind).toBe('images')
    if (result.kind === 'images') {
      expect(result.chapter.source).toBe('generic')
      expect(result.chapter.pages).toHaveLength(12)
    }
  })

  it('專屬適配器回傳 none 時先試自訂規則', async () => {
    const site = fakeAdapter('site', null, { kind: 'none' })
    const custom = fakeAdapter('custom', null, IMAGES('custom'))
    const { adapter } = await runDetection([site, custom, genericAdapter], doc(), url)
    expect(adapter).toBe(custom)
  })

  it('偵測器丟出錯誤時退回下一個', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const site = fakeAdapter('site', null, new Error('boom'))
    const { adapter } = await runDetection([site, genericAdapter], doc(), url)
    expect(adapter).toBe(genericAdapter)
    expect(warn).toHaveBeenCalledOnce()
    warn.mockRestore()
  })

  it('Canvas 結果也算有結果，不退回', async () => {
    const site = fakeAdapter('site', null, { kind: 'canvas', title: 't' })
    const { adapter, result } = await runDetection([site, genericAdapter], doc(), url)
    expect(adapter).toBe(site)
    expect(result.kind).toBe('canvas')
  })

  it('全部都是 none 時回 none 與通用引擎', async () => {
    const empty = new DOMParser().parseFromString('<p>文章</p>', 'text/html')
    const site = fakeAdapter('site', null, { kind: 'none' })
    expect(await runDetection([site, genericAdapter], empty, url)).toEqual({
      result: { kind: 'none' },
      adapter: genericAdapter,
    })
  })
})

describe('genericAdapter', () => {
  it('符合所有網址，包裝 detectGeneric', async () => {
    expect(genericAdapter.matches(new URL('https://any.example/x'))).toBe(true)
    const result = await genericAdapter.detect(
      doc(),
      new URL('http://localhost:5174/generic-lazy.html'),
    )
    expect(result.kind).toBe('images')
  })
})
