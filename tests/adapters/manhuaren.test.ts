import { describe, expect, it } from 'vitest'
import { chapterHrefToUrl, manhuarenAdapter, parseTitle } from '@/src/adapters/manhuaren'
import { genericAdapter } from '@/src/adapters/generic'
import { resolveDetector, runDetection } from '@/src/adapters/registry'
import barHtml from '../fixtures/manhuaren/chapter-bar.html?raw'
import latestHtml from '../fixtures/manhuaren/chapter-latest.html?raw'
import pagedHtml from '../fixtures/manhuaren/chapter-paged.html?raw'

const ORIGIN = 'https://www.manhuaren.com'

function parse(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html')
}

const SAMPLES = [
  {
    name: 'chapter-paged（逐頁）',
    html: pagedHtml,
    url: `${ORIGIN}/m191225/`,
    title: '黑色五叶草',
    chapterLabel: '第1话',
    pages: 52,
    nextUrl: `${ORIGIN}/m191589/`,
    prevUrl: undefined,
  },
  {
    name: 'chapter-bar（條漫）',
    html: barHtml,
    url: `${ORIGIN}/m1603864/`,
    title: '我独自升级 ：诸神黄昏',
    chapterLabel: '第1话',
    pages: 180,
    nextUrl: `${ORIGIN}/m1603865/`,
    prevUrl: undefined,
  },
  {
    name: 'chapter-latest（最新一話）',
    html: latestHtml,
    url: `${ORIGIN}/m1779800/`,
    title: '黑色五叶草',
    chapterLabel: '第392话',
    pages: 22,
    nextUrl: undefined,
    prevUrl: `${ORIGIN}/m1779798/`,
  },
]

describe('matches', () => {
  it.each([
    'https://www.manhuaren.com/m191225/',
    'https://www.manhuaren.com/m191225',
    'https://manhuaren.com/m1603864/',
    'https://m.manhuaren.com/m1779800/?from=list#top',
  ])('章節頁：%s', (url) => {
    expect(manhuarenAdapter.matches(new URL(url))).toBe(true)
  })

  it.each([
    'https://www.manhuaren.com/m1779800-end/',
    'https://www.manhuaren.com/',
    'https://www.manhuaren.com/manhua-heiseyewucao/',
    'https://www.manhuaren.com/chapterlist17481/',
    'https://www.manhuaren.com/showcomment/?cid=191225',
    'https://manhuaren.com.evil.example/m191225/',
    'https://notmanhuaren.com/m191225/',
  ])('非章節頁：%s', (url) => {
    expect(manhuarenAdapter.matches(new URL(url))).toBe(false)
  })
})

describe('chapterHrefToUrl', () => {
  const base = `${ORIGIN}/m191225/`

  it('從 pushHistory 取出路徑並轉為絕對網址', () => {
    expect(chapterHrefToUrl("javascript:pushHistory('/m191589/');", base)).toBe(
      `${ORIGIN}/m191589/`,
    )
  })

  it('沒有上一話／下一話', () => {
    expect(chapterHrefToUrl('javascript:void(0);', base)).toBeNull()
    expect(chapterHrefToUrl("javascript:pushHistory('/m191225-end/');", base)).toBeNull()
    expect(chapterHrefToUrl('javascript:nextPage();', base)).toBeNull()
    expect(chapterHrefToUrl(null, base)).toBeNull()
  })

  it('一般連結也接受', () => {
    expect(chapterHrefToUrl('/m191589/', base)).toBe(`${ORIGIN}/m191589/`)
  })
})

describe('parseTitle', () => {
  it('拆出作品名與話數，保留原文', () => {
    expect(parseTitle('黑色五叶草漫画_第1话,少年的誓言_在线漫画阅读_漫画人')).toEqual({
      title: '黑色五叶草',
      chapterLabel: '第1话',
    })
    expect(parseTitle('黑色五叶草漫画_第392话,_在线漫画阅读_漫画人')).toEqual({
      title: '黑色五叶草',
      chapterLabel: '第392话',
    })
  })

  it('格式不符時退回通用標題', () => {
    expect(parseTitle('漫画人 - 首页')).toEqual({ title: '漫画人' })
  })
})

describe.each(SAMPLES)('$name', (sample) => {
  const url = new URL(sample.url)

  it('detect 取得整話頁數、標題與前後話', async () => {
    const result = await manhuarenAdapter.detect(parse(sample.html), url)
    expect(result.kind).toBe('images')
    if (result.kind !== 'images') return
    const { chapter } = result
    expect(chapter.source).toBe('adapter')
    expect(chapter.title).toBe(sample.title)
    expect(chapter.chapterLabel).toBe(sample.chapterLabel)
    expect(chapter.pages).toHaveLength(sample.pages)
    expect(chapter.pages.map((page) => page.index)).toEqual(
      Array.from({ length: sample.pages }, (_, i) => i),
    )
    expect(chapter.pages[0]).not.toHaveProperty('width')
    expect(chapter.nextUrl).toBe(sample.nextUrl)
    expect(chapter.prevUrl).toBe(sample.prevUrl)
  })

  it('parseChapterHtml 與 detect 結果一致', async () => {
    const parsed = await manhuarenAdapter.parseChapterHtml!(sample.html, url)
    const detected = await manhuarenAdapter.detect(parse(sample.html), url)
    expect(parsed?.pages).toHaveLength(sample.pages)
    expect(parsed?.nextUrl).toBe(sample.nextUrl)
    expect(parsed?.chapterLabel).toMatch(/^第\d+话$/)
    if (detected.kind === 'images') {
      expect(parsed?.pages).toEqual(detected.chapter.pages)
      expect(parsed?.chapterLabel).toBe(detected.chapter.chapterLabel)
    }
  })

  it('purifySelectors 都對得到樣本中的元素', () => {
    const doc = parse(sample.html)
    const missing = manhuarenAdapter.purifySelectors!.filter(
      (selector) => !doc.querySelector(selector),
    )
    // 最新一話沒有「讀完本章」彈窗與它的遮罩 `.mask`。
    expect(missing).toEqual(sample.nextUrl ? [] : ['.mask'])
  })
})

describe('解不開時退回通用引擎', () => {
  const url = new URL(`${ORIGIN}/m191225/`)
  const broken = pagedHtml.replace('eval(function(p,a,c,k,e,d)', 'eval(function(x)')

  it('detect 回傳 none、parseChapterHtml 回傳 null', async () => {
    expect(await manhuarenAdapter.detect(parse(broken), url)).toEqual({ kind: 'none' })
    expect(await manhuarenAdapter.parseChapterHtml!(broken, url)).toBeNull()
  })

  it('registry 先試漫畫人，失敗後改用通用引擎', async () => {
    const chain = resolveDetector(url)
    expect(chain).toEqual([manhuarenAdapter, genericAdapter])
    const { adapter } = await runDetection(chain, parse(broken), url)
    expect(adapter).toBe(genericAdapter)
  })

  it('registry 對章節頁採用漫畫人適配器', async () => {
    const { adapter, result } = await runDetection(resolveDetector(url), parse(pagedHtml), url)
    expect(adapter).toBe(manhuarenAdapter)
    expect(result.kind === 'images' && result.chapter.source).toBe('adapter')
  })

  it('其他網站不經過漫畫人適配器', () => {
    expect(resolveDetector(new URL('http://localhost:5174/generic-lazy.html'))).toEqual([
      genericAdapter,
    ])
  })
})
