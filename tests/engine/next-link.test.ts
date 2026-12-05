import { describe, expect, it } from 'vitest'
import { findNextChapterUrl, findPrevChapterUrl } from '@/src/engine/next-link'
import nextLinksHtml from '../fixtures/dom/next-links.html?raw'

const PAGE_URL = 'https://www.example.com/comic/123/5?p=2'

function parse(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html')
}

/** 把片段包成完整文件。 */
function page(body: string, head = ''): Document {
  return parse(`<!doctype html><html><head>${head}</head><body>${body}</body></html>`)
}

describe('next-links.html', () => {
  const doc = () => parse(nextLinksHtml)

  it('同時有「下一頁」與「下一話」時選「下一話」', () => {
    expect(findNextChapterUrl(doc(), PAGE_URL)).toBe('https://www.example.com/comic/123/6')
  })

  it('上一話：rel=prev 指向同話翻頁時不採用，改用導覽區 title 為「上一話」的連結', () => {
    expect(findPrevChapterUrl(doc(), PAGE_URL)).toBe('https://www.example.com/comic/123/4')
  })
})

describe('rel 屬性', () => {
  it('只有 <link rel="next"> 時採用', () => {
    const doc = page('<p>內容</p>', '<link rel="next" href="/comic/123/6">')
    expect(findNextChapterUrl(doc, PAGE_URL)).toBe('https://www.example.com/comic/123/6')
  })

  it('只有 <a rel="next"> 時採用', () => {
    const doc = page('<a rel="next" href="/comic/123/6">繼續閱讀</a>')
    expect(findNextChapterUrl(doc, PAGE_URL)).toBe('https://www.example.com/comic/123/6')
  })

  it('rel 文字是「下一頁」時降分，只在沒有其他候選時採用', () => {
    const only = page('<a rel="next" href="/comic/123/5?p=3">下一頁</a>')
    expect(findNextChapterUrl(only, PAGE_URL)).toBe('https://www.example.com/comic/123/5?p=3')

    const both = page(
      '<a rel="next" href="/comic/123/5?p=3">下一頁</a><a href="/comic/123/6">Next</a>',
    )
    expect(findNextChapterUrl(both, PAGE_URL)).toBe('https://www.example.com/comic/123/6')
  })

  it('rel="previous" 也視為上一話', () => {
    const doc = page('', '<link rel="previous" href="/comic/123/4">')
    expect(findPrevChapterUrl(doc, PAGE_URL)).toBe('https://www.example.com/comic/123/4')
  })

  it('<link rel="stylesheet"> 不列入', () => {
    const doc = page('', '<link rel="stylesheet" href="/next.css">')
    expect(findNextChapterUrl(doc, PAGE_URL)).toBeNull()
  })
})

describe('連結文字', () => {
  it.each([
    ['下一話'],
    ['下一章'],
    ['下一集'],
    ['下一回'],
    ['下話'],
    ['下章'],
    ['Next Chapter'],
    ['NEXT'],
    ['next'],
    ['次の話'],
    ['下一话'],
  ])('文字「%s」', (text) => {
    const doc = page(`<a href="/comic/123/6">${text}</a>`)
    expect(findNextChapterUrl(doc, PAGE_URL)).toBe('https://www.example.com/comic/123/6')
  })

  it('開頭符合也採用，前後箭頭忽略', () => {
    expect(findNextChapterUrl(page('<a href="/c/6">下一話：決戰 »</a>'), PAGE_URL)).toBe(
      'https://www.example.com/c/6',
    )
    expect(findPrevChapterUrl(page('<a href="/c/4">« 上一話</a>'), PAGE_URL)).toBe(
      'https://www.example.com/c/4',
    )
  })

  it('完全符合優先於開頭符合', () => {
    const doc = page('<a href="/c/9">下一話預告</a><a href="/c/6">下一話</a>')
    expect(findNextChapterUrl(doc, PAGE_URL)).toBe('https://www.example.com/c/6')
  })

  it('title 或 aria-label 符合也採用', () => {
    expect(
      findNextChapterUrl(page('<a href="/c/6" title="下一章"><i class="icon"></i></a>'), PAGE_URL),
    ).toBe('https://www.example.com/c/6')
    expect(
      findNextChapterUrl(page('<a href="/c/6" aria-label="Next chapter"></a>'), PAGE_URL),
    ).toBe('https://www.example.com/c/6')
  })

  it('英文關鍵字要是完整單字：「Nextdoor」不算', () => {
    expect(findNextChapterUrl(page('<a href="/c/6">Nextdoor</a>'), PAGE_URL)).toBeNull()
  })

  it('「下一頁」「Next Page」不視為下一話', () => {
    expect(findNextChapterUrl(page('<a href="/c/5?p=3">下一頁</a>'), PAGE_URL)).toBeNull()
    expect(findNextChapterUrl(page('<a href="/c/5?p=3">Next Page</a>'), PAGE_URL)).toBeNull()
  })

  it.each([['上一話'], ['上一章'], ['上一集'], ['上一回'], ['Prev'], ['Previous']])(
    '上一話文字「%s」',
    (text) => {
      const doc = page(`<a href="/comic/123/4">${text}</a>`)
      expect(findPrevChapterUrl(doc, PAGE_URL)).toBe('https://www.example.com/comic/123/4')
    },
  )

  it('上一話與下一話互不混淆', () => {
    const doc = page('<a href="/c/4">上一話</a><a href="/c/6">下一話</a>')
    expect(findNextChapterUrl(doc, PAGE_URL)).toBe('https://www.example.com/c/6')
    expect(findPrevChapterUrl(doc, PAGE_URL)).toBe('https://www.example.com/c/4')
  })
})

describe('箭頭連結', () => {
  it('章節導覽區中只含箭頭的連結採用', () => {
    const doc = page('<div class="chapter-bar"><a href="/c/4">‹</a><a href="/c/6">›</a></div>')
    expect(findNextChapterUrl(doc, PAGE_URL)).toBe('https://www.example.com/c/6')
    expect(findPrevChapterUrl(doc, PAGE_URL)).toBe('https://www.example.com/c/4')
  })

  it.each([['»'], ['&gt;']])('「%s」在 pager 中採用', (arrow) => {
    const doc = page(`<nav><ul class="pager"><li><a href="/c/6">${arrow}</a></li></ul></nav>`)
    expect(findNextChapterUrl(doc, PAGE_URL)).toBe('https://www.example.com/c/6')
  })

  it('不在導覽區的箭頭不採用', () => {
    expect(
      findNextChapterUrl(page('<div class="related"><a href="/c/6">›</a></div>'), PAGE_URL),
    ).toBeNull()
  })

  it('文字連結優先於箭頭', () => {
    const doc = page('<div class="nav"><a href="/c/99">›</a></div><a href="/c/6">下一話</a>')
    expect(findNextChapterUrl(doc, PAGE_URL)).toBe('https://www.example.com/c/6')
  })
})

describe('排除', () => {
  it.each([
    ['javascript:', 'javascript:nextChapter()'],
    ['# 開頭', '#next'],
    ['目前網址（忽略 hash）', '/comic/123/5?p=2#top'],
    ['不同網域', 'https://other-site.example.org/comic/123/6'],
    ['非 http(s)', 'mailto:a@example.com'],
  ])('%s', (_name, href) => {
    expect(findNextChapterUrl(page(`<a href="${href}">下一話</a>`), PAGE_URL)).toBeNull()
  })

  it('同站子網域可接受', () => {
    expect(
      findNextChapterUrl(page('<a href="https://m.example.com/c/6">下一話</a>'), PAGE_URL),
    ).toBe('https://m.example.com/c/6')
  })

  it('沒有任何候選時回 null', () => {
    expect(findNextChapterUrl(page('<a href="/list">目錄</a>'), PAGE_URL)).toBeNull()
    expect(findPrevChapterUrl(page('<a href="/list">目錄</a>'), PAGE_URL)).toBeNull()
  })
})
