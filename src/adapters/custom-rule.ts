/**
 * 使用者自訂規則：從「指給我看」點選的圖片產生網站規則，並在之後的章節頁套用。
 */

import type { DetectResult, PageImage, SiteRule } from '@/src/core/types'
import { chapterTitle } from '@/src/engine/detect'
import { measure } from '@/src/engine/image-candidates'
import { resolveImageSrc } from '@/src/engine/lazy-src'
import { findNextChapterUrl, findPrevChapterUrl } from '@/src/engine/next-link'
import type { SiteAdapter } from './types'

/** 超過這個長度的 id／class 視為雜湊產生的名稱。 */
const MAX_TOKEN_LENGTH = 24

/** 只接受不需跳脫的識別字；含數字的多半是流水號（`page-3`）或雜湊（`css-1x9f2`）。 */
const STABLE_TOKEN = /^-?[A-Za-z_][A-Za-z_-]*$/

/** 會隨載入或互動狀態變動的 class，不能拿來比對其他頁面。 */
const STATE_TOKEN = /lazy|load|active|current|selected|show|hidden|visible|fade|error|^in$|^on$/i

function isStableToken(token: string): boolean {
  return token.length <= MAX_TOKEN_LENGTH && STABLE_TOKEN.test(token) && !STATE_TOKEN.test(token)
}

function stableClasses(el: Element): string[] {
  return [...el.classList].filter(isStableToken)
}

function tagOf(el: Element): string {
  return el.localName
}

/** 標籤加上所有穩定 class，例如 `div.comic-page`。 */
function segmentOf(el: Element): string {
  return (
    tagOf(el) +
    stableClasses(el)
      .map((c) => `.${c}`)
      .join('')
  )
}

function isUnique(doc: Document, selector: string): boolean {
  try {
    return doc.querySelectorAll(selector).length === 1
  } catch {
    return false
  }
}

/**
 * 容器的選擇器：穩定 id → 單一穩定 class → 全部穩定 class → 往上加上父層（最後成為標籤路徑）。
 * 不使用 `:nth-child`，讓規則能套用到同站的其他章節頁。
 */
export function containerSelectorOf(el: Element): string {
  const doc = el.ownerDocument
  const tag = tagOf(el)
  if (tag === 'body' || tag === 'html') return tag
  if (el.id && isStableToken(el.id) && isUnique(doc, `#${el.id}`)) return `#${el.id}`

  for (const cls of stableClasses(el)) {
    const selector = `${tag}.${cls}`
    if (isUnique(doc, selector)) return selector
  }
  const segment = segmentOf(el)
  if (segment !== tag && isUnique(doc, segment)) return segment

  const parent = el.parentElement
  if (!parent) return segment
  return `${containerSelectorOf(parent)} > ${segment}`
}

/** 從 `ancestor` 的子元素一路到 `img` 的元素鏈（含兩端）；`img` 不在其中時回 `null`。 */
function chainFrom(ancestor: Element, img: Element): Element[] | null {
  const chain: Element[] = []
  let el: Element | null = img
  while (el && el !== ancestor) {
    chain.unshift(el)
    el = el.parentElement
  }
  return el === ancestor ? chain : null
}

/**
 * 在 `ancestor` 中找同組圖片的選擇器（相對於容器）：
 * 子元素有穩定 class 時以它分組（`:scope > div.comic-page img`，容許中間多包一層連結）；
 * 沒有時要求完全相同的標籤路徑（`:scope > div > img`）。
 */
function imageSelectorWithin(ancestor: Element, img: Element): string {
  const chain = chainFrom(ancestor, img)!
  const item = chain[0]!
  if (item !== img && stableClasses(item).length > 0) {
    return `:scope > ${segmentOf(item)} img`
  }
  return `:scope > ${chain.map(tagOf).join(' > ')}`
}

function selectImages(container: Element, imageSelector: string): HTMLImageElement[] {
  try {
    return [...container.querySelectorAll<HTMLImageElement>(imageSelector)].filter(
      (el) => el.localName === 'img',
    )
  } catch {
    return []
  }
}

function countResolvable(imgs: HTMLImageElement[], baseUrl: string): number {
  return imgs.filter((img) => resolveImageSrc(img, baseUrl) !== null).length
}

/**
 * 從被點選的漫畫圖產生網站規則：往上找最近一個含有 ≥ 2 張同組圖片的容器。
 * 都找不到時以 `body` 為容器，規則仍能取回被點的這一張。
 */
export function buildRuleFromImage(img: HTMLImageElement, baseUrl: string = img.baseURI): SiteRule {
  const body = img.ownerDocument.body
  for (let ancestor = img.parentElement; ancestor; ancestor = ancestor.parentElement) {
    const imageSelector = imageSelectorWithin(ancestor, img)
    if (countResolvable(selectImages(ancestor, imageSelector), baseUrl) >= 2) {
      return { containerSelector: containerSelectorOf(ancestor), imageSelector }
    }
    if (ancestor === body) break
  }
  const container = body ?? img.ownerDocument.documentElement
  return {
    containerSelector: tagOf(container),
    imageSelector: imageSelectorWithin(container, img),
  }
}

/** 依規則取出這一頁的漫畫圖片，依文件順序、去除重複網址。 */
export function applyRule(
  doc: Document,
  rule: SiteRule,
  baseUrl: string = doc.baseURI,
): PageImage[] {
  let containers: Element[]
  try {
    containers = [...doc.querySelectorAll(rule.containerSelector)]
  } catch {
    return []
  }

  const seen = new Set<string>()
  const pages: PageImage[] = []
  for (const container of containers) {
    for (const img of selectImages(container, rule.imageSelector)) {
      const src = resolveImageSrc(img, baseUrl)
      if (!src || seen.has(src)) continue
      seen.add(src)
      const { width, height } = measure(img, src)
      const page: PageImage = { index: pages.length, src }
      if (width !== null) page.width = width
      if (height !== null) page.height = height
      pages.push(page)
    }
  }
  return pages
}

/** 把網站的自訂規則包成適配器；規則取不到圖片時回 `none`，由 registry 退回通用引擎。 */
export function customRuleAdapter(rule: SiteRule): SiteAdapter {
  return {
    id: 'custom',
    name: '自訂規則',
    matches: () => true,
    detect(doc, url): Promise<DetectResult> {
      const pages = applyRule(doc, rule, url.href)
      if (pages.length === 0) return Promise.resolve({ kind: 'none' })
      const nextUrl = findNextChapterUrl(doc, url.href) ?? undefined
      const prevUrl = findPrevChapterUrl(doc, url.href) ?? undefined
      return Promise.resolve({
        kind: 'images',
        chapter: {
          title: chapterTitle(doc.title),
          pages,
          ...(nextUrl && { nextUrl }),
          ...(prevUrl && { prevUrl }),
          source: 'custom',
        },
      })
    },
  }
}
