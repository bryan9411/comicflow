/**
 * 下一話／上一話連結偵測：從頁面的 `<link rel>`、連結文字與章節導覽區的箭頭連結
 * 找出換話網址。只讀 DOM，不發出任何請求。
 */

import { siteKey } from './image-candidates'

type Direction = 'next' | 'prev'

interface DirectionRules {
  /** `rel` 屬性值（任一符合即可）。 */
  rels: readonly string[]
  /** 完全或開頭符合即視為換話連結。 */
  keywords: readonly string[]
  /** 同話翻頁，不是換話。 */
  pageWords: readonly string[]
  /** 章節導覽區中只含這些符號的連結。 */
  arrows: readonly string[]
}

const RULES: Record<Direction, DirectionRules> = {
  next: {
    rels: ['next'],
    keywords: [
      '下一話',
      '下一话',
      '下一章',
      '下一集',
      '下一回',
      '下話',
      '下话',
      '下章',
      'next chapter',
      'next',
      '次の話',
    ],
    pageWords: ['下一頁', '下一页', '下頁', '下页', 'next page'],
    arrows: ['›', '»', '>'],
  },
  prev: {
    rels: ['prev', 'previous'],
    keywords: [
      '上一話',
      '上一话',
      '上一章',
      '上一集',
      '上一回',
      '上話',
      '上话',
      '上章',
      'previous chapter',
      'prev chapter',
      'previous',
      'prev',
      '前の話',
    ],
    pageWords: ['上一頁', '上一页', '上頁', '上页', 'previous page', 'prev page'],
    arrows: ['‹', '«', '<'],
  },
}

/** 分數：rel 最可信；文字完全符合優於開頭符合；箭頭最弱。 */
const SCORE = {
  rel: 100,
  exact: 90,
  prefix: 80,
  arrow: 50,
  /** rel=next 但文字是「下一頁」：多半是同話翻頁，只在沒有其他候選時採用。 */
  relPageText: 20,
} as const

/** 章節導覽區的祖先 class／id 關鍵字。 */
const NAV_HINT = /chapter|nav|pager/i

/** 文字前後可忽略的箭頭與空白，例如「« 上一話」「下一話 »」。 */
const EDGE_SYMBOLS = /^[\s‹›«»<>←→]+|[\s‹›«»<>←→]+$/g

interface Candidate {
  url: string
  score: number
  order: number
}

function normalize(text: string | null | undefined): string {
  return (text ?? '').replace(/\s+/g, ' ').trim().toLowerCase()
}

/** 去掉前後箭頭後的文字。 */
function stripArrows(text: string): string {
  return text.replace(EDGE_SYMBOLS, '')
}

/** 英文關鍵字後面不能緊接英數字，避免「Nextdoor」被當成「Next」。 */
function startsWithKeyword(text: string, keyword: string): boolean {
  if (!text.startsWith(keyword)) return false
  if (!/[a-z]$/.test(keyword)) return true
  return !/^[a-z0-9]/.test(text.slice(keyword.length))
}

function isPageWord(text: string, rules: DirectionRules): boolean {
  const stripped = stripArrows(text)
  return rules.pageWords.some((word) => startsWithKeyword(stripped, word))
}

/** 文字符合關鍵字時回傳分數；同話翻頁字樣不算。 */
function keywordScore(text: string, rules: DirectionRules): number {
  const stripped = stripArrows(text)
  if (!stripped || isPageWord(stripped, rules)) return 0
  let best = 0
  for (const keyword of rules.keywords) {
    if (stripped === keyword) return SCORE.exact
    if (startsWithKeyword(stripped, keyword)) best = SCORE.prefix
  }
  return best
}

/** 連結的可讀文字：內文、title、aria-label、內含圖片的 alt。 */
function labelsOf(el: Element): string[] {
  const labels = [
    normalize(el.textContent),
    normalize(el.getAttribute('title')),
    normalize(el.getAttribute('aria-label')),
  ]
  for (const img of el.querySelectorAll('img[alt]')) labels.push(normalize(img.getAttribute('alt')))
  return labels.filter(Boolean)
}

function isInChapterNav(el: Element): boolean {
  for (let node = el.parentElement; node; node = node.parentElement) {
    if (node.localName === 'body' || node.localName === 'html') break
    if (NAV_HINT.test(`${node.id} ${node.getAttribute('class') ?? ''}`)) return true
  }
  return false
}

function hasRel(el: Element, rels: readonly string[]): boolean {
  const tokens = normalize(el.getAttribute('rel')).split(' ')
  return tokens.some((token) => rels.includes(token))
}

/** 去掉 hash 後比較，判斷是否為目前這一頁。 */
function withoutHash(url: URL): string {
  const copy = new URL(url.href)
  copy.hash = ''
  return copy.href
}

/** 解析連結網址；`javascript:`、`#` 開頭、目前網址、不同網域一律回 `null`。 */
function resolveHref(raw: string | null, pageUrl: string): string | null {
  const href = raw?.trim()
  if (!href || href.startsWith('#')) return null
  let target: URL
  let page: URL
  try {
    target = new URL(href, pageUrl)
    page = new URL(pageUrl)
  } catch {
    return null
  }
  if (target.protocol !== 'http:' && target.protocol !== 'https:') return null
  if (siteKey(target.hostname) !== siteKey(page.hostname)) return null
  if (withoutHash(target) === withoutHash(page)) return null
  return target.href
}

/**
 * @param pageUrls 頁面上文字為「下一頁」的連結網址；`<link rel>` 本身沒有文字，
 *   指向同一網址時同樣視為同話翻頁。
 */
function scoreElement(
  el: Element,
  target: string,
  rules: DirectionRules,
  pageUrls: ReadonlySet<string>,
): number {
  const labels = labelsOf(el)
  let score = 0
  if (hasRel(el, rules.rels)) {
    const looksLikePage = labels.some((label) => isPageWord(label, rules)) || pageUrls.has(target)
    score = looksLikePage ? SCORE.relPageText : SCORE.rel
  }
  for (const label of labels) score = Math.max(score, keywordScore(label, rules))
  if (
    score < SCORE.arrow &&
    el.localName === 'a' &&
    rules.arrows.includes(normalize(el.textContent).replace(/\s/g, '')) &&
    isInChapterNav(el)
  ) {
    score = SCORE.arrow
  }
  return score
}

function findChapterUrl(doc: Document, url: string, direction: Direction): string | null {
  const rules = RULES[direction]
  const links: { el: Element; target: string }[] = []
  for (const el of doc.querySelectorAll('link[href][rel], a[href]')) {
    if (el.localName === 'link' && !hasRel(el, rules.rels)) continue
    const target = resolveHref(el.getAttribute('href'), url)
    if (target) links.push({ el, target })
  }

  const pageUrls = new Set(
    links
      .filter(({ el }) => labelsOf(el).some((label) => isPageWord(label, rules)))
      .map(({ target }) => target),
  )

  const candidates: Candidate[] = []
  links.forEach(({ el, target }, order) => {
    const score = scoreElement(el, target, rules, pageUrls)
    if (score > 0) candidates.push({ url: target, score, order })
  })
  candidates.sort((a, b) => b.score - a.score || a.order - b.order)
  return candidates[0]?.url ?? null
}

/** 找下一話網址；找不到回 `null`。 */
export function findNextChapterUrl(doc: Document, url: string): string | null {
  return findChapterUrl(doc, url, 'next')
}

/** 找上一話網址；找不到回 `null`。 */
export function findPrevChapterUrl(doc: Document, url: string): string | null {
  return findChapterUrl(doc, url, 'prev')
}
