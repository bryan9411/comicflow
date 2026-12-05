import type { PageImage } from '@/src/core/types'
import type { ImageCandidate } from './image-candidates'

/** 相鄰候選到共同祖先的最大層數差。 */
export const MAX_ANCESTOR_DISTANCE = 3
/** 相鄰候選的已知寬度最大相差比例。 */
export const MAX_WIDTH_DIFF = 0.15
/** 只有一張圖時，寬或高至少要這麼大才採用。 */
export const SINGLE_IMAGE_MIN_SIDE = 600
/** 整群都不知道尺寸時，假設的單頁面積（約 800×1150）。 */
const DEFAULT_PAGE_AREA = 800 * 1150

function ancestorsOf(el: Element): Element[] {
  const chain: Element[] = []
  for (let node: Element | null = el; node; node = node.parentElement) chain.unshift(node)
  return chain
}

/**
 * 兩個元素到最近共同祖先的層數（取較深的一側），以及共同祖先以下的路徑。
 */
function relation(
  a: Element,
  b: Element,
): { distance: number; pathA: Element[]; pathB: Element[] } {
  const chainA = ancestorsOf(a)
  const chainB = ancestorsOf(b)
  let i = 0
  while (i < chainA.length && i < chainB.length && chainA[i] === chainB[i]) i++
  const pathA = chainA.slice(i)
  const pathB = chainB.slice(i)
  return { distance: Math.max(pathA.length, pathB.length), pathA, pathB }
}

/** 標籤＋class（去掉數字，讓 `page-1`、`page-2` 視為相同）。 */
function signature(el: Element): string {
  const classes = [...el.classList].map((c) => c.replace(/\d+/g, '')).sort()
  return `${el.localName}.${classes.join('.')}`
}

/** 兩者在共同祖先之下的結構完全相同（例如同一容器內的連續 `div.page > img`）。 */
function sameStructure(pathA: Element[], pathB: Element[]): boolean {
  return (
    pathA.length === pathB.length && pathA.every((el, i) => signature(el) === signature(pathB[i]!))
  )
}

function widthsCompatible(a: ImageCandidate, b: ImageCandidate): boolean {
  if (a.width === null || b.width === null) return true
  return Math.abs(a.width - b.width) / Math.max(a.width, b.width) <= MAX_WIDTH_DIFF
}

/**
 * 相鄰兩張是否屬於同一群：共同祖先層數差 ≤ 3，且寬度相近或結構完全相同。
 * 結構相同時允許寬度混雜，避免跨頁寬圖或尺寸不一的圖源把同一話拆開。
 */
export function belongTogether(a: ImageCandidate, b: ImageCandidate): boolean {
  const { distance, pathA, pathB } = relation(a.el, b.el)
  if (distance > MAX_ANCESTOR_DISTANCE) return false
  return widthsCompatible(a, b) || sameStructure(pathA, pathB)
}

function median(values: number[]): number {
  const sorted = [...values].sort((x, y) => x - y)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2
}

/** 群組分數 = 圖片數 × 平均面積；未知面積以群內中位數估計。 */
export function groupScore(group: ImageCandidate[]): number {
  const known = group.filter((c) => c.sizeKnown).map((c) => c.width! * c.height!)
  const estimate = known.length > 0 ? median(known) : DEFAULT_PAGE_AREA
  const total = group.reduce((sum, c) => sum + (c.sizeKnown ? c.width! * c.height! : estimate), 0)
  return group.length * (total / group.length)
}

function qualifies(group: ImageCandidate[]): boolean {
  if (group.length >= 2) return true
  const [only] = group
  return (
    only !== undefined &&
    ((only.width ?? 0) >= SINGLE_IMAGE_MIN_SIDE || (only.height ?? 0) >= SINGLE_IMAGE_MIN_SIDE)
  )
}

/** 依文件順序把相鄰候選分群。 */
export function groupCandidates(cands: ImageCandidate[]): ImageCandidate[][] {
  const groups: ImageCandidate[][] = []
  for (const cand of cands) {
    const current = groups[groups.length - 1]
    const last = current?.[current.length - 1]
    if (current && last && belongTogether(last, cand)) current.push(cand)
    else groups.push([cand])
  }
  return groups
}

/**
 * 從候選中取出分數最高、且符合張數條件的群組，輸出依文件順序、網址不重複的頁面。
 * 候選需已依文件順序排列（`collectCandidates` 的輸出即是）。
 */
export function clusterCandidates(cands: ImageCandidate[]): PageImage[] {
  let best: ImageCandidate[] | null = null
  let bestScore = -1
  for (const group of groupCandidates(cands)) {
    if (!qualifies(group)) continue
    const score = groupScore(group)
    if (score > bestScore) {
      best = group
      bestScore = score
    }
  }
  if (!best) return []

  const seen = new Set<string>()
  const pages: PageImage[] = []
  for (const cand of best) {
    if (seen.has(cand.src)) continue
    seen.add(cand.src)
    const page: PageImage = { index: pages.length, src: cand.src }
    if (cand.width !== null) page.width = cand.width
    if (cand.height !== null) page.height = cand.height
    pages.push(page)
  }
  return pages
}
