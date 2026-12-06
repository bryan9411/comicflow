/**
 * 通用自動偵測入口：不靠網站規則，找出這一話的漫畫圖片與前後話連結，
 * 或辨識出 Canvas 繪製站以便降級。
 */

import type { ChapterData, DetectResult } from '@/src/core/types'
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

/**
 * 標題中的話數：「第 5 話」「第一百話」「第12.5话」「第3章」「第2卷」、「Chapter 12」「Ch. 5」「Ep 3」。
 * 「第 2 頁」是同話的頁碼，不算。
 */
const CHAPTER_LABEL =
  /第\s*[\d零〇一二三四五六七八九十百千两兩]+(?:\.\d+)?\s*[話话章回卷集]|\b(?:chapter|ch\.?|episode|ep\.?)\s*\d+(?:\.\d+)?\b/i

/** 話數前後的分隔字元。 */
const LABEL_SEPARATORS = /^[\s\-–—:：|·・,，]+|[\s\-–—:：|·・,，]+$/g

/**
 * 從 `document.title` 拆出作品名與話數（去掉站名後綴）：
 * 「海賊王 第 5 話 - 某漫畫站」→ `{ title: '海賊王', chapterLabel: '第 5 話' }`。
 * 作品名取話數前面的文字（前面沒有時取後面）；找不到話數或拆完沒有作品名時只回傳標題。
 */
export function chapterInfo(title: string): Pick<ChapterData, 'title' | 'chapterLabel'> {
  const full = chapterTitle(title)
  const match = CHAPTER_LABEL.exec(full)
  if (!match) return { title: full }
  const before = full.slice(0, match.index).replace(LABEL_SEPARATORS, '')
  const after = full.slice(match.index + match[0].length).replace(LABEL_SEPARATORS, '')
  const work = before || after
  if (!work) return { title: full }
  return { title: work, chapterLabel: match[0].replace(/\s+/g, ' ') }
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
      ...chapterInfo(doc.title),
      pages,
      ...(nextUrl && { nextUrl }),
      ...(prevUrl && { prevUrl }),
      source: 'generic',
    },
  }
}
