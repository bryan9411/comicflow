import { describe, expect, it } from 'vitest'
import { clusterCandidates, groupCandidates } from '@/src/engine/cluster'
import {
  collectCandidates,
  hasNoiseAncestor,
  isInForeignLink,
  siteKey,
} from '@/src/engine/image-candidates'
import mixedAdsHtml from '../fixtures/dom/mixed-ads.html?raw'

const PAGE_URL = 'https://www.example.com/comic/123/5'

function parse(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html')
}

const mixedAds = () => parse(mixedAdsHtml)

function detectPages(doc: Document) {
  return clusterCandidates(collectCandidates(doc, PAGE_URL))
}

describe('mixed-ads.html', () => {
  it('只回傳 10 張漫畫圖且依文件順序', () => {
    const pages = detectPages(mixedAds())
    expect(pages.map((p) => p.src)).toEqual([
      'https://www.example.com/pages/01.jpg',
      'https://www.example.com/pages/02.jpg',
      'https://www.example.com/pages/03.jpg',
      'https://www.example.com/pages/04.jpg',
      'https://www.example.com/pages/05.jpg',
      'https://www.example.com/pages/06.jpg',
      'https://www.example.com/pages/07.jpg',
      'https://cdn.example.com/pages/08.jpg',
      'https://www.example.com/pages/09.jpg',
      'https://www.example.com/pages/10.jpg',
    ])
    expect(pages.map((p) => p.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
  })

  it('未知尺寸的懶載入圖保留並標記 sizeKnown: false', () => {
    const cands = collectCandidates(mixedAds(), PAGE_URL)
    const page4 = cands.find((c) => c.src.endsWith('/pages/04.jpg'))
    expect(page4).toMatchObject({ width: null, height: null, sizeKnown: false })
    const page3 = cands.find((c) => c.src.endsWith('/pages/03.jpg'))
    expect(page3).toMatchObject({ width: 800, height: 1150, sizeKnown: true })
  })

  it('過濾外站廣告、推薦、頭像、標誌與側欄小圖', () => {
    const srcs = collectCandidates(mixedAds(), PAGE_URL).map((c) => c.src)
    expect(srcs.some((s) => s.includes('adnetwork'))).toBe(false)
    expect(srcs.some((s) => s.includes('/covers/'))).toBe(false)
    expect(srcs.some((s) => s.includes('/u/'))).toBe(false)
    expect(srcs.some((s) => s.includes('brand.png'))).toBe(false)
    expect(srcs.some((s) => s.includes('/thumbs/'))).toBe(false)
  })
})

describe('clusterCandidates', () => {
  it('寬度混雜 720/760/1080 的單一群組不被拆開', () => {
    const widths = [720, 760, 1080, 720, 1080, 760]
    const doc = parse(
      `<div id="reader">${widths
        .map((w, i) => `<img src="/p/${i}.jpg" width="${w}" height="1100">`)
        .join('')}</div>`,
    )
    const pages = detectPages(doc)
    expect(pages.map((p) => p.width)).toEqual(widths)
  })

  it('結構不同且寬度差超過 15% 時分成不同群', () => {
    const doc = parse(`
      <div id="reader">
        <img src="/p/1.jpg" width="800" height="1150">
        <img src="/p/2.jpg" width="800" height="1150">
        <section><div class="extra"><img src="/x.jpg" width="1200" height="400"></div></section>
      </div>`)
    const groups = groupCandidates(collectCandidates(doc, PAGE_URL))
    expect(groups.map((g) => g.length)).toEqual([2, 1])
  })

  it('共同祖先層數差超過 3 時分成不同群', () => {
    const doc = parse(`
      <div><img src="/a.jpg" width="800" height="1150"></div>
      <div><div><div><div><img src="/b.jpg" width="800" height="1150"></div></div></div></div>`)
    const groups = groupCandidates(collectCandidates(doc, PAGE_URL))
    expect(groups).toHaveLength(2)
  })

  it('取分數（張數 × 平均面積）最高的群組', () => {
    const doc = parse(`
      <div id="a"><img src="/big.jpg" width="1200" height="1800"></div>
      <section><div><div><div id="b">
        <img src="/p1.jpg" width="800" height="1150">
        <img src="/p2.jpg" width="800" height="1150">
        <img src="/p3.jpg" width="800" height="1150">
        <img src="/p4.jpg" width="800" height="1150">
      </div></div></div></section>`)
    expect(detectPages(doc).map((p) => p.src.split('/').pop())).toEqual([
      'p1.jpg',
      'p2.jpg',
      'p3.jpg',
      'p4.jpg',
    ])
  })

  it('只有一張圖時，寬或高 ≥ 600px 才採用', () => {
    expect(detectPages(parse('<img src="/one.jpg" width="800" height="1150">'))).toHaveLength(1)
    expect(detectPages(parse('<img src="/one.jpg" width="500" height="500">'))).toHaveLength(0)
    expect(detectPages(parse('<img src="/one.jpg">'))).toHaveLength(0)
  })

  it('去除重複網址', () => {
    const doc = parse(`
      <div id="reader">
        <img src="/p/1.jpg" width="800" height="1150">
        <img data-src="/p/1.jpg" width="800" height="1150">
        <img src="/p/2.jpg" width="800" height="1150">
      </div>`)
    expect(detectPages(doc).map((p) => p.src)).toEqual([
      'https://www.example.com/p/1.jpg',
      'https://www.example.com/p/2.jpg',
    ])
  })

  it('沒有候選時回傳空陣列', () => {
    expect(clusterCandidates([])).toEqual([])
  })
})

describe('過濾規則', () => {
  function imgIn(html: string): HTMLImageElement {
    return parse(html).querySelector('img')!
  }

  it('干擾單字以單字邊界比對', () => {
    expect(hasNoiseAncestor(imgIn('<div class="ad-box"><img></div>'))).toBe(true)
    expect(hasNoiseAncestor(imgIn('<div class="topBanner"><img></div>'))).toBe(true)
    expect(hasNoiseAncestor(imgIn('<div id="sponsors"><img></div>'))).toBe(true)
    expect(hasNoiseAncestor(imgIn('<div class="header"><img></div>'))).toBe(false)
    expect(hasNoiseAncestor(imgIn('<div class="lazy-load"><img></div>'))).toBe(false)
    expect(hasNoiseAncestor(imgIn('<div class="shadow reading"><img></div>'))).toBe(false)
  })

  it('同網站的子網域不算外站連結', () => {
    expect(isInForeignLink(imgIn('<a href="https://m.example.com/x"><img></a>'), PAGE_URL)).toBe(
      false,
    )
    expect(isInForeignLink(imgIn('<a href="/next"><img></a>'), PAGE_URL)).toBe(false)
    expect(isInForeignLink(imgIn('<a href="javascript:void(0)"><img></a>'), PAGE_URL)).toBe(false)
    expect(isInForeignLink(imgIn('<a href="https://ads.other.net/"><img></a>'), PAGE_URL)).toBe(
      true,
    )
  })

  it('siteKey 處理常見的第二層網域', () => {
    expect(siteKey('www.example.com')).toBe('example.com')
    expect(siteKey('img.example.com.tw')).toBe('example.com.tw')
    expect(siteKey('localhost')).toBe('localhost')
  })
})
