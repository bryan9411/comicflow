import { describe, expect, it, vi } from 'vitest'
import { genericAdapter } from '@/src/adapters/generic'
import type { PageImage } from '@/src/core/types'
import {
  createNextChapterPrefetcher,
  isSameOrigin,
  preloadImage,
  scrollProgress,
  shouldPrefetch,
  type NextChapterOptions,
  type NextChapterStatus,
  type ParseChapterHtml,
} from '@/src/preload/next-chapter'

const CURRENT = 'https://comic.example/book/5.html'
const NEXT = 'https://comic.example/book/6.html'
const NEXT_HTML =
  '<html><head><title>測試漫畫 第 6 話 - 某漫畫站</title></head><body></body></html>'

const pagesOf = (count: number): PageImage[] =>
  Array.from({ length: count }, (_, index) => ({
    index,
    src: `https://cdn.example/6/${index + 1}.jpg`,
  }))

/** 等待預取的 promise 鏈完成。 */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

function htmlResponse(html = NEXT_HTML, status = 200): Response {
  return new Response(html, { status, headers: { 'content-type': 'text/html' } })
}

/** 假的 Image：`decode()` 依 `ok` 決定成功或失敗，記下設定過的 src。 */
function fakeImageFactory(ok: (src: string) => boolean = () => true) {
  const created: { srcs: string[]; img: HTMLImageElement }[] = []
  const createImage = () => {
    const srcs: string[] = []
    const img = {
      decoding: 'auto',
      set src(value: string) {
        srcs.push(value)
      },
      get src() {
        return srcs.at(-1) ?? ''
      },
      decode: () => (ok(srcs[0]!) ? Promise.resolve() : Promise.reject(new Error('decode'))),
    } as unknown as HTMLImageElement
    created.push({ srcs, img })
    return img
  }
  return { created, createImage }
}

function setup(options: Partial<NextChapterOptions> = {}) {
  const changes: NextChapterStatus[] = []
  const fetch = vi.fn<typeof globalThis.fetch>(() => Promise.resolve(htmlResponse()))
  const parse = vi.fn<ParseChapterHtml>(() =>
    Promise.resolve({ pages: pagesOf(5), chapterLabel: '第 6 話' }),
  )
  const preload = vi.fn<typeof preloadImage>(() => Promise.resolve(true))
  const prefetcher = createNextChapterPrefetcher({
    currentUrl: CURRENT,
    nextUrl: NEXT,
    parse,
    fetch,
    preloadImage: preload,
    onChange: (status) => changes.push(status),
    ...options,
  })
  return { prefetcher, changes, fetch, parse, preload }
}

describe('shouldPrefetch', () => {
  it('分頁模式：進入最後 3 頁才觸發', () => {
    const base = { mode: 'single', total: 20, progress: 0 } as const
    expect(shouldPrefetch({ ...base, shown: [16] })).toBe(false)
    expect(shouldPrefetch({ ...base, shown: [17] })).toBe(true)
    expect(shouldPrefetch({ ...base, shown: [19] })).toBe(true)
    // 雙頁並排看較後面的那一頁；配對完成前（空陣列）不觸發
    expect(shouldPrefetch({ ...base, mode: 'spread', shown: [15, 16] })).toBe(false)
    expect(shouldPrefetch({ ...base, mode: 'spread', shown: [16, 17] })).toBe(true)
    expect(shouldPrefetch({ ...base, mode: 'spread', shown: [] })).toBe(false)
  })

  it('條漫：捲動進度 ≥ 80% 才觸發，不看頁碼', () => {
    const base = { mode: 'strip', total: 20, shown: [19] } as const
    expect(shouldPrefetch({ ...base, progress: 0.79 })).toBe(false)
    expect(shouldPrefetch({ ...base, progress: 0.8 })).toBe(true)
  })

  it('沒有頁面時不觸發', () => {
    expect(shouldPrefetch({ mode: 'strip', total: 0, shown: [], progress: 1 })).toBe(false)
  })
})

describe('scrollProgress', () => {
  it('以視窗底端計算；內容不足一屏時為 1', () => {
    expect(scrollProgress({ scrollTop: 0, clientHeight: 1000, scrollHeight: 10000 })).toBe(0.1)
    expect(scrollProgress({ scrollTop: 7000, clientHeight: 1000, scrollHeight: 10000 })).toBe(0.8)
    expect(scrollProgress({ scrollTop: 0, clientHeight: 1000, scrollHeight: 600 })).toBe(1)
    expect(scrollProgress({ scrollTop: 0, clientHeight: 0, scrollHeight: 0 })).toBe(0)
  })
})

describe('isSameOrigin', () => {
  it('比較協定、主機與連接埠', () => {
    expect(isSameOrigin(NEXT, CURRENT)).toBe(true)
    expect(isSameOrigin('https://other.example/6.html', CURRENT)).toBe(false)
    expect(isSameOrigin('http://comic.example/6.html', CURRENT)).toBe(false)
    expect(isSameOrigin('not a url', CURRENT)).toBe(false)
  })
})

describe('preloadImage', () => {
  it('帶 referrer 時以 no-cors fetch 預載，不讀取回應', async () => {
    const response = new Response('x')
    const text = vi.spyOn(response, 'text')
    const fetch = vi.fn<typeof globalThis.fetch>(() => Promise.resolve(response))
    const createImage = vi.fn()
    expect(
      await preloadImage('https://cdn.example/1.jpg', { referrer: NEXT, fetch, createImage }),
    ).toBe(true)
    expect(fetch).toHaveBeenCalledWith('https://cdn.example/1.jpg', {
      mode: 'no-cors',
      referrer: NEXT,
      signal: undefined,
    })
    expect(text).not.toHaveBeenCalled()
    expect(createImage).not.toHaveBeenCalled()
  })

  it('no-cors fetch 失敗時回傳 false', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(() => Promise.reject(new TypeError('network')))
    expect(await preloadImage('https://cdn.example/1.jpg', { referrer: NEXT, fetch })).toBe(false)
  })

  it('沒有 referrer 時以 new Image() 預載，不用 fetch', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
    const { created, createImage } = fakeImageFactory((src) => src.endsWith('1.jpg'))
    expect(await preloadImage('https://cdn.example/1.jpg', { fetch, createImage })).toBe(true)
    expect(await preloadImage('https://cdn.example/2.jpg', { fetch, createImage })).toBe(false)
    expect(created.map((c) => c.srcs[0])).toEqual([
      'https://cdn.example/1.jpg',
      'https://cdn.example/2.jpg',
    ])
    expect(fetch).not.toHaveBeenCalled()
  })

  it('中止時清空 src 取消請求', async () => {
    const abort = new AbortController()
    let rejectDecode: (error: Error) => void = () => {}
    const srcs: string[] = []
    const img = {
      set src(value: string) {
        srcs.push(value)
      },
      decode: () => new Promise<void>((_, reject) => (rejectDecode = reject)),
    } as unknown as HTMLImageElement
    const pending = preloadImage('https://cdn.example/1.jpg', {
      signal: abort.signal,
      createImage: () => img,
    })
    abort.abort()
    rejectDecode(new Error('aborted'))
    expect(await pending).toBe(false)
    expect(srcs).toEqual(['https://cdn.example/1.jpg', ''])
  })
})

describe('createNextChapterPrefetcher', () => {
  it('沒有下一話時狀態為 null，prefetch 不做事', async () => {
    const { prefetcher, fetch } = setup({ nextUrl: undefined })
    expect(prefetcher.status).toBeNull()
    prefetcher.prefetch(2)
    await flush()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('下一話不同源時不預取，維持 idle 並保留網址', async () => {
    const { prefetcher, fetch, changes } = setup({ nextUrl: 'https://other.example/6.html' })
    prefetcher.prefetch(2)
    await flush()
    expect(fetch).not.toHaveBeenCalled()
    expect(changes).toEqual([])
    expect(prefetcher.status).toEqual({ url: 'https://other.example/6.html', state: 'idle' })
  })

  it('取下一話 HTML 解析後預載前 count 張，狀態 idle → prefetching → ready', async () => {
    const { prefetcher, fetch, parse, preload, changes } = setup()
    expect(prefetcher.status).toEqual({ url: NEXT, state: 'idle' })
    prefetcher.prefetch(2)
    await flush()

    expect(fetch).toHaveBeenCalledWith(NEXT, expect.objectContaining({ credentials: 'include' }))
    expect(parse).toHaveBeenCalledWith(NEXT_HTML, new URL(NEXT))
    expect(preload.mock.calls.map(([src]) => src)).toEqual(pagesOf(2).map((page) => page.src))
    // 通用引擎：不帶 referrer（交給 new Image()）
    for (const [, options] of preload.mock.calls) expect(options).not.toHaveProperty('referrer')
    expect(changes.map((s) => s.state)).toEqual(['prefetching', 'prefetching', 'ready'])
    expect(prefetcher.status).toEqual({ url: NEXT, label: '第 6 話', state: 'ready' })
  })

  it('適配器宣告 preloadReferrer 時以下一話網址當 referrer', async () => {
    const { prefetcher, preload } = setup({ preloadReferrer: 'next-chapter' })
    prefetcher.prefetch(3)
    await flush()
    expect(preload).toHaveBeenCalledTimes(3)
    for (const [, options] of preload.mock.calls) expect(options?.referrer).toBe(NEXT)
  })

  it('每話只預取一次', async () => {
    const { prefetcher, fetch } = setup()
    prefetcher.prefetch(2)
    prefetcher.prefetch(2)
    await flush()
    prefetcher.prefetch(3)
    await flush()
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('至少一張成功就是 ready；全部失敗是 failed', async () => {
    const some = setup({
      preloadImage: vi.fn((src: string) => Promise.resolve(src.endsWith('2.jpg'))),
    })
    some.prefetcher.prefetch(3)
    await flush()
    expect(some.prefetcher.status?.state).toBe('ready')

    const none = setup({ preloadImage: vi.fn(() => Promise.resolve(false)) })
    none.prefetcher.prefetch(3)
    await flush()
    expect(none.prefetcher.status).toMatchObject({ url: NEXT, state: 'failed' })
  })

  it('解析不到圖片、HTTP 錯誤或網路錯誤時為 failed，仍保留網址', async () => {
    const empty = setup({ parse: vi.fn(() => Promise.resolve(null)) })
    empty.prefetcher.prefetch(2)
    await flush()
    expect(empty.prefetcher.status).toEqual({ url: NEXT, state: 'failed' })
    expect(empty.preload).not.toHaveBeenCalled()

    vi.spyOn(console, 'info').mockImplementation(() => {})
    const notFound = setup({ fetch: vi.fn(() => Promise.resolve(htmlResponse('', 404))) })
    notFound.prefetcher.prefetch(2)
    await flush()
    expect(notFound.prefetcher.status).toEqual({ url: NEXT, state: 'failed' })

    const offline = setup({ fetch: vi.fn(() => Promise.reject(new TypeError('network'))) })
    offline.prefetcher.prefetch(2)
    await flush()
    expect(offline.prefetcher.status).toEqual({ url: NEXT, state: 'failed' })
    vi.restoreAllMocks()
  })

  it('destroy 後中止請求，不再回報狀態', async () => {
    let signal: AbortSignal | undefined
    const fetch = vi.fn<typeof globalThis.fetch>((_, init) => {
      signal = init?.signal ?? undefined
      return Promise.resolve(htmlResponse())
    })
    const { prefetcher, changes } = setup({ fetch })
    prefetcher.prefetch(2)
    prefetcher.destroy()
    await flush()
    expect(signal?.aborted).toBe(true)
    expect(changes.map((s) => s.state)).toEqual(['prefetching'])
    prefetcher.prefetch(2)
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})

describe('通用引擎 parseChapterHtml', () => {
  const url = new URL(NEXT)

  it('解析下一話 HTML 的大圖與再下一話連結（相對網址以下一話為基準）', async () => {
    const imgs = Array.from(
      { length: 4 },
      (_, i) => `<img src="/img/6-${i + 1}.jpg" width="800" height="1200">`,
    ).join('')
    const html = `<html><head><title>測試漫畫 第 6 話</title></head><body>
      <main>${imgs}</main><a href="/book/7.html">下一話</a></body></html>`
    const parsed = await genericAdapter.parseChapterHtml!(html, url)
    expect(parsed?.pages.map((p) => p.src)).toEqual(
      [1, 2, 3, 4].map((n) => `https://comic.example/img/6-${n}.jpg`),
    )
    expect(parsed?.nextUrl).toBe('https://comic.example/book/7.html')
    expect(parsed?.chapterLabel).toBe('第 6 話')
  })

  it('找不到漫畫圖片時回傳 null', async () => {
    const html = '<html><body><p>本話已下架</p></body></html>'
    expect(await genericAdapter.parseChapterHtml!(html, url)).toBeNull()
  })
})
