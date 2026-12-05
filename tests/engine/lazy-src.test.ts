import { describe, expect, it } from 'vitest'
import { parseSrcset, resolveImageSrc, resolveNoscriptImages } from '@/src/engine/lazy-src'

const BASE = 'https://comic.example.com/manga/123/ch-5.html'

function img(attrs: Record<string, string>): HTMLImageElement {
  const el = document.createElement('img')
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value)
  return el
}

describe('resolveImageSrc：懶載入屬性', () => {
  it.each(['data-src', 'data-original', 'data-lazy-src', 'data-lazy', 'data-echo', 'data-url'])(
    '讀取 %s',
    (attr) => {
      const el = img({ [attr]: 'https://cdn.example.com/p1.jpg', src: 'loading.gif' })
      expect(resolveImageSrc(el, BASE)).toBe('https://cdn.example.com/p1.jpg')
    },
  )

  it('依規定順序取第一個：data-src 優先於 data-original', () => {
    const el = img({ 'data-original': '/b.jpg', 'data-src': '/a.jpg' })
    expect(resolveImageSrc(el, BASE)).toBe('https://comic.example.com/a.jpg')
  })

  it('相對路徑轉成絕對網址', () => {
    expect(resolveImageSrc(img({ 'data-src': 'img/001.jpg' }), BASE)).toBe(
      'https://comic.example.com/manga/123/img/001.jpg',
    )
    expect(resolveImageSrc(img({ 'data-src': '//cdn.example.com/2.webp' }), BASE)).toBe(
      'https://cdn.example.com/2.webp',
    )
  })

  it('懶載入屬性為空或非 http(s) 時改試下一個來源', () => {
    const el = img({ 'data-src': '  ', 'data-original': 'javascript:void(0)', src: '/real.jpg' })
    expect(resolveImageSrc(el, BASE)).toBe('https://comic.example.com/real.jpg')
  })
})

describe('resolveImageSrc：srcset', () => {
  it('srcset 取寬度描述最大者', () => {
    const el = img({ srcset: 'p-480.jpg 480w, p-1080.jpg 1080w, p-720.jpg 720w' })
    expect(resolveImageSrc(el, BASE)).toBe('https://comic.example.com/manga/123/p-1080.jpg')
  })

  it('data-srcset 優先於 srcset 的佔位圖', () => {
    const el = img({
      srcset: 'data:image/gif;base64,R0lGODlhAQABAAAAACw= 1w',
      'data-srcset': '/a-800.jpg 800w, /a-1600.jpg 1600w',
    })
    expect(resolveImageSrc(el, BASE)).toBe('https://comic.example.com/a-1600.jpg')
  })

  it('只有 x 描述時取倍率最大者', () => {
    const el = img({ srcset: '/p.jpg, /p@3x.jpg 3x, /p@2x.jpg 2x' })
    expect(resolveImageSrc(el, BASE)).toBe('https://comic.example.com/p@3x.jpg')
  })

  it('srcset 優先於 src', () => {
    const el = img({ src: '/small.jpg', srcset: '/big.jpg 1200w' })
    expect(resolveImageSrc(el, BASE)).toBe('https://comic.example.com/big.jpg')
  })
})

describe('resolveImageSrc：src 與佔位圖', () => {
  it('一般 src', () => {
    expect(resolveImageSrc(img({ src: 'https://cdn.example.com/p.png' }), BASE)).toBe(
      'https://cdn.example.com/p.png',
    )
  })

  it.each([
    [
      'data: 佔位圖',
      'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
    ],
    ['loading 檔名', '/static/loading.gif'],
    ['placeholder 檔名', '/img/placeholder-dark.png'],
    ['blank 檔名', '/blank.gif'],
    ['1×1 透明圖檔名', '/images/1x1.gif'],
    ['spacer 透明圖', '/spacer.gif'],
  ])('排除 %s', (_label, src) => {
    expect(resolveImageSrc(img({ src }), BASE)).toBeNull()
  })

  it('排除 width／height 皆為 1 的圖', () => {
    expect(resolveImageSrc(img({ src: '/track.gif', width: '1', height: '1' }), BASE)).toBeNull()
  })

  it('非 http(s) 網址回 null', () => {
    expect(resolveImageSrc(img({ src: 'blob:https://comic.example.com/uuid' }), BASE)).toBeNull()
    expect(resolveImageSrc(img({ src: 'chrome-extension://abc/x.png' }), BASE)).toBeNull()
  })

  it('沒有任何來源時回 null', () => {
    expect(resolveImageSrc(img({}), BASE)).toBeNull()
  })
})

describe('parseSrcset', () => {
  it('網址含逗號時正確切開', () => {
    expect(parseSrcset('/img,v=1.jpg 1x, /img,v=2.jpg 2x')).toEqual([
      { url: '/img,v=1.jpg', width: null, density: 1 },
      { url: '/img,v=2.jpg', width: null, density: 2 },
    ])
  })

  it('不帶空白的多個項目', () => {
    expect(parseSrcset('a.jpg 100w,b.jpg 200w').map((e) => e.width)).toEqual([100, 200])
  })
})

describe('resolveNoscriptImages', () => {
  it('解析 noscript 內的 img 字串（啟用腳本時的純文字內容）', () => {
    const root = document.createElement('div')
    const noscript = document.createElement('noscript')
    noscript.textContent = '<img src="/pages/01.jpg" width="800"><img src="loading.gif">'
    root.append(noscript)

    const result = resolveNoscriptImages(root, BASE)
    expect(result).toHaveLength(1)
    expect(result[0]!.src).toBe('https://comic.example.com/pages/01.jpg')
    expect(result[0]!.noscript).toBe(noscript)
    expect(result[0]!.img.getAttribute('width')).toBe('800')
  })

  it('noscript 已被解析成元素時直接使用', () => {
    const root = document.createElement('div')
    const noscript = document.createElement('noscript')
    noscript.append(img({ 'data-src': 'p2.jpg' }))
    root.append(noscript)

    expect(resolveNoscriptImages(root, BASE).map((r) => r.src)).toEqual([
      'https://comic.example.com/manga/123/p2.jpg',
    ])
  })

  it('依文件順序回傳多個 noscript 的圖片，忽略不含 img 的 noscript', () => {
    const root = document.createElement('div')
    for (const text of ['<img src="/a.jpg">', '請啟用 JavaScript', '<img src="/b.jpg">']) {
      const noscript = document.createElement('noscript')
      noscript.textContent = text
      root.append(noscript)
    }
    expect(resolveNoscriptImages(root, BASE).map((r) => r.src)).toEqual([
      'https://comic.example.com/a.jpg',
      'https://comic.example.com/b.jpg',
    ])
  })
})
