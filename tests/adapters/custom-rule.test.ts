import { describe, expect, it } from 'vitest'
import {
  applyRule,
  buildRuleFromImage,
  containerSelectorOf,
  customRuleAdapter,
} from '@/src/adapters/custom-rule'
import { resolveDetector, runDetection } from '@/src/adapters/registry'
import type { SiteRule } from '@/src/core/types'
import customRuleHtml from '../fixtures/dom/custom-rule.html?raw'
import genericLazyHtml from '../../dev/fixtures/generic-lazy.html?raw'

const BASE = 'https://www.example.com/comic/9/8'
const ORIGIN = 'https://www.example.com'

function parse(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html')
}

function imageBySrc(doc: Document, fragment: string): HTMLImageElement {
  const attrs = ['src', 'data-src', 'data-original', 'srcset']
  const img = [...doc.images].find((el) =>
    attrs.some((attr) => el.getAttribute(attr)?.includes(fragment)),
  )
  if (!img) throw new Error(`找不到 ${fragment}`)
  return img
}

function srcs(doc: Document, rule: SiteRule): string[] {
  return applyRule(doc, rule, BASE).map((page) => page.src.replace(ORIGIN, ''))
}

const READER_PAGES = ['/a/01.jpg', '/a/02.jpg', '/a/03.jpg', '/a/04.jpg', '/a/05.jpg', '/a/06.jpg']

describe('buildRuleFromImage', () => {
  const doc = parse(customRuleHtml)

  it.each(['/a/01.jpg', '/a/02.jpg', '/a/03.jpg', '/a/05-400.jpg', '/a/06.jpg'])(
    '點 #reader 中的 %s 都能取回全部 6 頁，不含側欄與廣告',
    (fragment) => {
      const rule = buildRuleFromImage(imageBySrc(doc, fragment), BASE)
      expect(rule).toEqual({
        containerSelector: '#reader',
        imageSelector: ':scope > div.page-item img',
      })
      expect(srcs(doc, rule)).toEqual(READER_PAGES)
    },
  )

  it('頁面外框沒有 class 時要求相同標籤路徑，排除廣告與留言區', () => {
    const rule = buildRuleFromImage(imageBySrc(doc, '/b/03.jpg'), BASE)
    expect(rule).toEqual({
      containerSelector: 'section.chapter-body',
      imageSelector: ':scope > div > img',
    })
    expect(srcs(doc, rule)).toEqual(['/b/01.jpg', '/b/02.jpg', '/b/03.jpg', '/b/04.jpg'])
  })

  it('雜湊 id 不採用；class 不唯一時加上父層', () => {
    const rule = buildRuleFromImage(imageBySrc(doc, '/c/02.jpg'), BASE)
    expect(rule).toEqual({
      containerSelector: 'div.viewer-wrap > div.viewer',
      imageSelector: ':scope > figure > img',
    })
    expect(srcs(doc, rule)).toEqual(['/c/01.jpg', '/c/02.jpg', '/c/03.jpg'])
  })

  it('找不到同組圖片時以 body 為容器，仍能取回被點的那張', () => {
    const rule = buildRuleFromImage(imageBySrc(doc, '/static/qrcode.png'), BASE)
    expect(rule.containerSelector).toBe('body')
    expect(srcs(doc, rule)).toEqual(['/static/qrcode.png'])
  })

  it('產生的選擇器不用 :nth-child 或流水號 class', () => {
    for (const img of doc.images) {
      const rule = buildRuleFromImage(img, BASE)
      const text = `${rule.containerSelector} ${rule.imageSelector}`
      expect(text).not.toMatch(/nth-|page-\d|css-|lazyload/)
    }
  })
})

describe('containerSelectorOf', () => {
  it('沒有 id 與 class 時退回標籤路徑', () => {
    const doc = parse(
      '<body><div><main><p><img src="/1.jpg"><img src="/2.jpg"></p></main></div></body>',
    )
    expect(containerSelectorOf(doc.querySelector('p')!)).toBe('body > div > main > p')
  })

  it('id 過長或含數字時不採用', () => {
    const doc = parse(
      '<body><div id="abcdefghijklmnopqrstuvwxyz" class="pages"></div><div id="chapter-12" class="list"></div></body>',
    )
    expect(containerSelectorOf(doc.getElementById('abcdefghijklmnopqrstuvwxyz')!)).toBe('div.pages')
    expect(containerSelectorOf(doc.getElementById('chapter-12')!)).toBe('div.list')
  })
})

describe('applyRule', () => {
  it('套用到同站的另一話（頁數與流水號 class 不同）', () => {
    const rule = buildRuleFromImage(imageBySrc(parse(customRuleHtml), '/a/01.jpg'), BASE)
    const next = parse(`<body><main id="reader">
      <div class="page-item page-1"><img src="/n/01.jpg"></div>
      <div class="page-item page-2"><a href="#"><img data-src="/n/02.jpg" src="/loading.gif"></a></div>
      <div class="page-item page-3"><img src="/n/03.jpg"></div>
    </main><aside><div class="page-item"><img src="/side.jpg"></div></aside></body>`)
    expect(srcs(next, rule)).toEqual(['/n/01.jpg', '/n/02.jpg', '/n/03.jpg'])
  })

  it('保留已知寬高、依序編號、去除重複網址', () => {
    const doc = parse(`<body><div id="pages">
      <img src="/1.jpg" width="800" height="1200"><img src="/2.jpg"><img src="/1.jpg">
    </div></body>`)
    expect(
      applyRule(doc, { containerSelector: '#pages', imageSelector: ':scope > img' }, BASE),
    ).toEqual([
      { index: 0, src: `${ORIGIN}/1.jpg`, width: 800, height: 1200 },
      { index: 1, src: `${ORIGIN}/2.jpg` },
    ])
  })

  it('選擇器無效或找不到容器時回傳空陣列', () => {
    const doc = parse(customRuleHtml)
    expect(applyRule(doc, { containerSelector: '#missing', imageSelector: 'img' }, BASE)).toEqual(
      [],
    )
    expect(applyRule(doc, { containerSelector: '#reader[', imageSelector: 'img' }, BASE)).toEqual(
      [],
    )
  })
})

describe('customRuleAdapter', () => {
  const rule: SiteRule = {
    containerSelector: '#reader',
    imageSelector: ':scope > div.page-item img',
  }

  it('回傳 custom 來源、標題與前後話', async () => {
    const result = await customRuleAdapter(rule).detect(parse(customRuleHtml), new URL(BASE))
    if (result.kind !== 'images') throw new Error(result.kind)
    expect(result.chapter).toMatchObject({
      title: '自訂規則漫畫',
      chapterLabel: '第 8 話',
      nextUrl: `${ORIGIN}/comic/9/9`,
      prevUrl: `${ORIGIN}/comic/9/7`,
      source: 'custom',
    })
    expect(result.chapter.pages).toHaveLength(6)
  })

  it('registry 優先採用自訂規則；規則失效時退回通用引擎', async () => {
    const url = new URL(BASE)
    const custom = await runDetection(
      resolveDetector(url, customRuleAdapter(rule)),
      parse(customRuleHtml),
      url,
    )
    expect(custom.adapter.id).toBe('custom')

    const fallback = await runDetection(
      resolveDetector(url, customRuleAdapter(rule)),
      parse(genericLazyHtml),
      url,
    )
    expect(fallback.adapter.id).toBe('generic')
    expect(fallback.result.kind).toBe('images')
  })
})
