import { describe, expect, it } from 'vitest'
import { forceCapture } from '@/src/engine/force-capture'

const PAGE_URL = 'https://www.example.com/comic/123/5'

function page(body: string, title = '海賊王 第 5 話 - 某漫畫站'): Document {
  return new DOMParser().parseFromString(
    `<!doctype html><html><head><title>${title}</title></head><body>${body}</body></html>`,
    'text/html',
  )
}

const FIXTURE = `
  <header><img src="/logo.png" width="120" height="40"></header>
  <img src="/pixel.gif" width="1" height="1">
  <img src="data:image/png;base64,iVBORw0KGgo=" width="800" height="1200">
  <section class="reader">
    <img src="/pages/01.jpg" width="800" height="1200">
    <img data-src="/pages/02.jpg" src="/loading.gif">
    <div><img srcset="/pages/03-s.jpg 400w, /pages/03.jpg 1000w"></div>
    <img src="/pages/01.jpg" width="800" height="1200">
  </section>
  <aside class="ads">
    <img src="/thumb.jpg" width="150" height="200">
    <a href="https://ads.example.net/"><img src="https://ads.example.net/banner.jpg" width="728" height="900"></a>
  </aside>
  <noscript><img src="/pages/04.jpg" width="760" height="1100"></noscript>
  <img src="/line.png" width="800" height="1">
  <a href="/comic/123/6">下一話</a>
`

describe('forceCapture', () => {
  const result = forceCapture(page(FIXTURE), PAGE_URL)

  it('依文件順序取回所有大圖並去除重複網址', () => {
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.chapter.pages.map((p) => p.src)).toEqual([
      'https://www.example.com/pages/01.jpg',
      'https://www.example.com/pages/02.jpg',
      'https://www.example.com/pages/03.jpg',
      'https://ads.example.net/banner.jpg',
      'https://www.example.com/pages/04.jpg',
    ])
    expect(result.chapter.pages.map((p) => p.index)).toEqual([0, 1, 2, 3, 4])
  })

  it('排除已知寬度不足、data: 與 1px 的圖片', () => {
    if (!result.ok) throw new Error('expected images')
    const srcs = result.chapter.pages.map((p) => p.src).join(' ')
    expect(srcs).not.toMatch(/logo|pixel|thumb|line|loading|data:/)
  })

  it('保留已知寬高，未知時留空', () => {
    if (!result.ok) throw new Error('expected images')
    const [first, second] = result.chapter.pages
    expect(first).toMatchObject({ width: 800, height: 1200 })
    expect(second).not.toHaveProperty('width')
    expect(second).not.toHaveProperty('height')
  })

  it('標記來源為強制擷取，並帶上標題與下一話連結', () => {
    if (!result.ok) throw new Error('expected images')
    expect(result.chapter.source).toBe('force')
    expect(result.chapter.title).toBe('海賊王')
    expect(result.chapter.chapterLabel).toBe('第 5 話')
    expect(result.chapter.nextUrl).toBe('https://www.example.com/comic/123/6')
  })

  it('同一網址先出現小圖時，仍取後面的大圖', () => {
    const captured = forceCapture(
      page('<img src="/p.jpg" width="100"><img src="/p.jpg" width="900">'),
      PAGE_URL,
    )
    expect(captured.ok && captured.chapter.pages).toEqual([
      { index: 0, src: 'https://www.example.com/p.jpg', width: 900 },
    ])
  })

  it('找不到足夠大的圖片時回傳 no-images', () => {
    expect(
      forceCapture(page('<img src="/icon.png" width="64" height="64"><p>文字</p>'), PAGE_URL),
    ).toEqual({ ok: false, reason: 'no-images' })
    expect(forceCapture(page(''), PAGE_URL)).toEqual({ ok: false, reason: 'no-images' })
  })
})
