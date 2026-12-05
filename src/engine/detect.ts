/**
 * 通用自動偵測入口：不靠網站規則，找出這一話的漫畫圖片與前後話連結，
 * 或辨識出 Canvas 繪製站以便降級。
 */

import type { DetectResult } from '@/src/core/types'
import { isCanvasReader } from './canvas-detect'
import { clusterCandidates } from './cluster'
import { collectCandidates } from './image-candidates'
import { findNextChapterUrl, findPrevChapterUrl } from './next-link'

/** 站名後綴的分隔符號：` - `、` | `、`_`。 */
const SITE_SUFFIX = / - | \| |_/

/** 去掉 `document.title` 的站名後綴，例如「海賊王 第 5 話 - 某漫畫站」→「海賊王 第 5 話」。 */
export function chapterTitle(title: string): string {
  const trimmed = title.replace(/\s+/g, ' ').trim()
  const cut = trimmed.split(SITE_SUFFIX)[0]!.trim()
  return cut || trimmed
}

export function detectGeneric(doc: Document, url: string): DetectResult {
  const candidates = collectCandidates(doc, url)
  const title = chapterTitle(doc.title)
  const nextUrl = findNextChapterUrl(doc, url) ?? undefined

  if (isCanvasReader(doc, candidates.length)) {
    return nextUrl ? { kind: 'canvas', title, nextUrl } : { kind: 'canvas', title }
  }

  const pages = clusterCandidates(candidates)
  if (pages.length === 0) return { kind: 'none' }

  const prevUrl = findPrevChapterUrl(doc, url) ?? undefined
  return {
    kind: 'images',
    chapter: {
      title,
      pages,
      ...(nextUrl && { nextUrl }),
      ...(prevUrl && { prevUrl }),
      source: 'generic',
    },
  }
}
