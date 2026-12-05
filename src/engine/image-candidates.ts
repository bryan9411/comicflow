import { resolveImageSrc, resolveNoscriptImages } from './lazy-src'

/** 一張可能是漫畫頁的大圖。 */
export interface ImageCandidate {
  /** 在文件中的位置：`<img>`，或 noscript 備援時的 `<noscript>`。 */
  el: Element
  src: string
  width: number | null
  height: number | null
  /** 寬高皆已知。 */
  sizeKnown: boolean
}

export const MIN_WIDTH = 300
export const MIN_AREA = 120_000

/** 祖先 id／class 含這些單字（以單字邊界比對）時視為非漫畫圖。 */
const NOISE_WORDS = new Set([
  'ad',
  'ads',
  'banner',
  'sponsor',
  'recommend',
  'avatar',
  'logo',
  'comment',
])

/** 常見的第二層網域，用來判斷 `example.com.tw` 這類網址的主網域。 */
const GENERIC_SLD = new Set(['com', 'net', 'org', 'co', 'gov', 'edu', 'ac', 'or', 'ne', 'go'])

/** 粗略取得主網域（不含子網域），用來判斷是否連往其他網站。 */
export function siteKey(hostname: string): string {
  const labels = hostname.toLowerCase().split('.')
  if (labels.length <= 2) return labels.join('.')
  const take = GENERIC_SLD.has(labels[labels.length - 2]!) && labels.length >= 3 ? 3 : 2
  return labels.slice(-take).join('.')
}

/** 把 id／class 切成單字：分隔符號與 camelCase 皆視為邊界。 */
function wordsOf(value: string): string[] {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
}

function isNoiseWord(word: string): boolean {
  return NOISE_WORDS.has(word) || (word.endsWith('s') && NOISE_WORDS.has(word.slice(0, -1)))
}

/** 元素本身或祖先（不含 body／html）的 id／class 含干擾單字。 */
export function hasNoiseAncestor(el: Element): boolean {
  for (let node: Element | null = el; node; node = node.parentElement) {
    if (node.localName === 'body' || node.localName === 'html') break
    const text = `${node.id} ${node.getAttribute('class') ?? ''}`
    if (wordsOf(text).some(isNoiseWord)) return true
  }
  return false
}

/** 包在連往其他網站的 `<a>` 中。 */
export function isInForeignLink(el: Element, pageUrl: string): boolean {
  const anchor = el.closest('a[href]')
  if (!anchor) return false
  try {
    const target = new URL(anchor.getAttribute('href')!, pageUrl)
    if (target.protocol !== 'http:' && target.protocol !== 'https:') return false
    return siteKey(target.hostname) !== siteKey(new URL(pageUrl).hostname)
  } catch {
    return false
  }
}

function positiveInt(value: string | null): number | null {
  if (value === null) return null
  const n = Number.parseInt(value, 10)
  return Number.isFinite(n) && n > 0 ? n : null
}

/**
 * 尺寸依序取：自然尺寸（只在顯示中的就是真圖時）→ width／height 屬性 → 版面尺寸。
 * 懶載入尚未換上真圖時，佔位圖的尺寸不可信，因此不採用。
 */
export function measure(
  img: HTMLImageElement,
  src: string,
): { width: number | null; height: number | null } {
  const showingReal = (img.currentSrc || img.src) === src
  if (showingReal && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
    return { width: img.naturalWidth, height: img.naturalHeight }
  }
  let width = positiveInt(img.getAttribute('width'))
  let height = positiveInt(img.getAttribute('height'))
  if (showingReal && (width === null || height === null) && img.isConnected) {
    const rect = img.getBoundingClientRect()
    if (rect.width > 0 && rect.height > 0) {
      width ??= Math.round(rect.width)
      height ??= Math.round(rect.height)
    }
  }
  return { width, height }
}

function isTooSmall(width: number | null, height: number | null): boolean {
  if (width !== null && width < MIN_WIDTH) return true
  if (width !== null && height !== null && width * height < MIN_AREA) return true
  return false
}

function byDocumentOrder(a: ImageCandidate, b: ImageCandidate): number {
  if (a.el === b.el) return 0
  return a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
}

/**
 * 收集頁面上所有可能是漫畫頁的大圖，依文件順序排列。
 * 過濾小圖、外站連結的廣告、以及位在廣告／推薦／頭像／標誌／留言區的圖片。
 */
export function collectCandidates(doc: Document, url: string): ImageCandidate[] {
  const candidates: ImageCandidate[] = []
  const seen = new Set<string>()

  const accept = (el: Element, src: string, width: number | null, height: number | null) => {
    if (seen.has(src)) return
    if (isTooSmall(width, height)) return
    if (isInForeignLink(el, url) || hasNoiseAncestor(el)) return
    seen.add(src)
    candidates.push({ el, src, width, height, sizeKnown: width !== null && height !== null })
  }

  for (const img of doc.querySelectorAll('img')) {
    const src = resolveImageSrc(img, url)
    if (!src) continue
    const { width, height } = measure(img, src)
    accept(img, src, width, height)
  }

  for (const { noscript, img, src } of resolveNoscriptImages(doc, url)) {
    accept(
      noscript,
      src,
      positiveInt(img.getAttribute('width')),
      positiveInt(img.getAttribute('height')),
    )
  }

  return candidates.sort(byDocumentOrder)
}
