import { describe, expect, it } from 'vitest'
import { isCanvasReader } from '@/src/engine/canvas-detect'
import { chapterInfo, chapterTitle, detectGeneric } from '@/src/engine/detect'
import canvasHtml from '../../dev/fixtures/canvas.html?raw'
import genericLazyHtml from '../../dev/fixtures/generic-lazy.html?raw'
import mixedAdsHtml from '../fixtures/dom/mixed-ads.html?raw'

const FIXTURE_BASE = 'http://localhost:5174/'

function parse(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html')
}

function page(body: string): Document {
  return parse(`<!doctype html><html><head><title>t</title></head><body>${body}</body></html>`)
}

describe('dev/fixtures/generic-lazy.html', () => {
  const url = `${FIXTURE_BASE}generic-lazy.html`
  const result = detectGeneric(parse(genericLazyHtml), url)

  it('找到 12 張漫畫頁，依序且寬度混雜', () => {
    expect(result.kind).toBe('images')
    if (result.kind !== 'images') return
    const { pages } = result.chapter
    expect(pages.map((p) => p.src)).toEqual(
      Array.from({ length: 12 }, (_, i) => `${FIXTURE_BASE}page.svg#p${i + 1}`),
    )
    expect(pages.map((p) => p.index)).toEqual(Array.from({ length: 12 }, (_, i) => i))
    expect(new Set(pages.map((p) => p.width))).toEqual(new Set([720, 760, 800, 1080]))
  })

  it('標題去掉站名並拆出話數、下一話不是下一頁、來源為 generic', () => {
    if (result.kind !== 'images') throw new Error(result.kind)
    expect(result.chapter).toMatchObject({
      title: '測試漫畫',
      chapterLabel: '第 5 話',
      nextUrl: `${FIXTURE_BASE}generic-lazy-2.html`,
      prevUrl: `${FIXTURE_BASE}generic-lazy-0.html`,
      source: 'generic',
    })
  })
})

describe('dev/fixtures/canvas.html', () => {
  it('判定為 Canvas 站，保留標題與下一話', () => {
    const result = detectGeneric(parse(canvasHtml), `${FIXTURE_BASE}canvas.html`)
    expect(result).toEqual({
      kind: 'canvas',
      title: 'Canvas 測試漫畫 第 3 話',
      nextUrl: `${FIXTURE_BASE}canvas-4.html`,
    })
  })
})

describe('detectGeneric', () => {
  it('mixed-ads.html 回傳 10 張與前後話', () => {
    const result = detectGeneric(parse(mixedAdsHtml), 'https://www.example.com/comic/123/5')
    if (result.kind !== 'images') throw new Error(result.kind)
    expect(result.chapter.pages).toHaveLength(10)
    expect(result.chapter.nextUrl).toBe('https://www.example.com/comic/123/6')
    expect(result.chapter.prevUrl).toBe('https://www.example.com/comic/123/4')
  })

  it('沒有大圖也沒有 canvas 時回 none', () => {
    expect(
      detectGeneric(page('<p>文章</p><img src="/a.png" width="40" height="40">'), FIXTURE_BASE),
    ).toEqual({
      kind: 'none',
    })
  })

  it('沒有前後話時不帶 nextUrl／prevUrl', () => {
    const result = detectGeneric(
      page(
        '<img src="/1.jpg" width="800" height="1150"><img src="/2.jpg" width="800" height="1150">',
      ),
      FIXTURE_BASE,
    )
    if (result.kind !== 'images') throw new Error(result.kind)
    expect(result.chapter).not.toHaveProperty('nextUrl')
    expect(result.chapter).not.toHaveProperty('prevUrl')
  })
})

describe('isCanvasReader', () => {
  const canvases = (n: number, w = 800, h = 1150) =>
    page(Array.from({ length: n }, () => `<canvas width="${w}" height="${h}"></canvas>`).join(''))
  const viewport = { width: 1280, height: 800 }

  it('≥ 2 個大 canvas 且大圖 < 2 張 → 是', () => {
    expect(isCanvasReader(canvases(2), 0, viewport)).toBe(true)
    expect(isCanvasReader(canvases(2), 1, viewport)).toBe(true)
  })

  it('大圖候選 ≥ 2 張 → 否', () => {
    expect(isCanvasReader(canvases(3), 2, viewport)).toBe(false)
  })

  it('canvas 太小 → 否', () => {
    expect(isCanvasReader(canvases(3, 300, 399), 0, viewport)).toBe(false)
    expect(isCanvasReader(canvases(3, 299, 1000), 0, viewport)).toBe(false)
  })

  it('單一 canvas 佔視窗 ≥ 40% → 是；不足 → 否', () => {
    // 1280×800 的 40% = 409,600
    expect(isCanvasReader(canvases(1, 640, 640), 0, viewport)).toBe(true)
    expect(isCanvasReader(canvases(1, 640, 639), 0, viewport)).toBe(false)
  })

  it('取不到視窗尺寸時不套用面積規則', () => {
    expect(isCanvasReader(canvases(1, 1200, 1200), 0, null)).toBe(false)
  })

  it('沒有 canvas → 否', () => {
    expect(isCanvasReader(page('<p>文章</p>'), 0, viewport)).toBe(false)
  })
})

describe('chapterTitle', () => {
  it.each([
    ['海賊王 第 5 話 - 某漫畫站', '海賊王 第 5 話'],
    ['海賊王 第5話 | 某漫畫站', '海賊王 第5話'],
    ['海賊王第5话_海賊王漫画_某站', '海賊王第5话'],
    ['  只有標題  ', '只有標題'],
    ['- 某漫畫站', '- 某漫畫站'],
    ['', ''],
  ])('「%s」→「%s」', (input, expected) => {
    expect(chapterTitle(input)).toBe(expected)
  })
})

describe('chapterInfo', () => {
  it.each([
    ['海賊王 第 5 話 - 某漫畫站', '海賊王', '第 5 話'],
    ['海賊王第5话_海賊王漫画_某站', '海賊王', '第5话'],
    ['進擊的巨人 第一百話 | 某站', '進擊的巨人', '第一百話'],
    ['某作品 第12.5话 番外', '某作品', '第12.5话'],
    ['某小說 第3章：出發', '某小說', '第3章'],
    ['測試漫畫 第 5 話 第 2 頁 - 某站', '測試漫畫', '第 5 話'],
    ['One Piece Chapter 1050 - Site', 'One Piece', 'Chapter 1050'],
    ['Solo Leveling Ch. 12 | Site', 'Solo Leveling', 'Ch. 12'],
    ['第 5 話：新的開始', '新的開始', '第 5 話'],
  ])('「%s」→ 作品「%s」、話數「%s」', (input, title, chapterLabel) => {
    expect(chapterInfo(input)).toEqual({ title, chapterLabel })
  })

  it.each([
    ['只有作品名 - 某站', '只有作品名'],
    ['第 5 話 - 某站', '第 5 話'],
    ['Step 3 教學', 'Step 3 教學'],
    ['March 5 特刊', 'March 5 特刊'],
    ['', ''],
  ])('找不到話數或沒有作品名時只回傳標題：「%s」', (input, title) => {
    expect(chapterInfo(input)).toEqual({ title })
  })
})
