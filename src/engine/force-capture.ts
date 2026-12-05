/**
 * 強制擷取本頁大圖：自動偵測與自訂規則都抓不到時的保底。
 * 不做聚類、不過濾廣告區塊，只排除確定太小的圖片，交給使用者在閱讀器裡自行略過。
 */

import type { ChapterData } from '@/src/core/types'
import { chapterTitle } from './detect'
import { MIN_WIDTH, measure } from './image-candidates'
import { resolveImageSrc, resolveNoscriptImages } from './lazy-src'
import { findNextChapterUrl, findPrevChapterUrl } from './next-link'

export type ForceCaptureResult =
  | { ok: true; chapter: ChapterData }
  | { ok: false; reason: 'no-images' }

interface Found {
  /** 在文件中的位置：`<img>`，或 noscript 備援時的 `<noscript>`。 */
  el: Element
  src: string
  width: number | null
  height: number | null
}

function positiveInt(value: string | null): number | null {
  if (value === null) return null
  const n = Number.parseInt(value, 10)
  return Number.isFinite(n) && n > 0 ? n : null
}

/** 已知寬度小於門檻，或任一邊已知只有 1px（追蹤像素、分隔線）。 */
function isTooSmall({ width, height }: Found): boolean {
  if (width !== null && width < MIN_WIDTH) return true
  return (width ?? 2) <= 1 || (height ?? 2) <= 1
}

function byDocumentOrder(a: Found, b: Found): number {
  if (a.el === b.el) return 0
  return a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
}

/**
 * 取本頁所有已解析網址（懶載入屬性、srcset、src、noscript 備援）且「已知寬度 ≥ 300px
 * 或寬度未知」的圖片，依文件順序、去除重複網址；`data:` 與 1×1 佔位圖不算。
 */
export function forceCapture(doc: Document, url: string): ForceCaptureResult {
  const found: Found[] = []
  for (const img of doc.querySelectorAll('img')) {
    const src = resolveImageSrc(img, url)
    if (src) found.push({ el: img, src, ...measure(img, src) })
  }
  for (const { noscript, img, src } of resolveNoscriptImages(doc, url)) {
    found.push({
      el: noscript,
      src,
      width: positiveInt(img.getAttribute('width')),
      height: positiveInt(img.getAttribute('height')),
    })
  }

  const seen = new Set<string>()
  const pages: ChapterData['pages'] = []
  for (const item of found.sort(byDocumentOrder)) {
    if (seen.has(item.src) || isTooSmall(item)) continue
    seen.add(item.src)
    pages.push({
      index: pages.length,
      src: item.src,
      ...(item.width !== null && { width: item.width }),
      ...(item.height !== null && { height: item.height }),
    })
  }
  if (pages.length === 0) return { ok: false, reason: 'no-images' }

  const nextUrl = findNextChapterUrl(doc, url) ?? undefined
  const prevUrl = findPrevChapterUrl(doc, url) ?? undefined
  return {
    ok: true,
    chapter: {
      title: chapterTitle(doc.title),
      pages,
      ...(nextUrl && { nextUrl }),
      ...(prevUrl && { prevUrl }),
      source: 'force',
    },
  }
}
