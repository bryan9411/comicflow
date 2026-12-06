/**
 * 漫畫人（manhuaren.com）專屬適配器。
 *
 * 章節頁的 HTML 沒有漫畫圖片：整話網址藏在內嵌的打包腳本（`var newImgs = [...]`），
 * 逐頁模式的 DOM 永遠只有目前那一張圖。所以在隔離世界讀出腳本文字、以純字串替換
 * 解開（不用 MAIN world、不經背景腳本），逐頁與條漫都用同一條路徑（docs/design/001 第 2 節）。
 *
 * 不呼叫網站的 `nextPage()`／`setReadHistory()`：換話以實際跳轉保留站方紀錄，話內頁碼不同步。
 */

import type { ChapterData, DetectResult, PageImage } from '@/src/core/types'
import { chapterInfo } from '@/src/engine/detect'
import { extractNewImgs, PACKER_SIGNATURE, unpackPacker } from './packer'
import type { SiteAdapter } from './types'

const HOST = /(^|\.)manhuaren\.com$/
/** 章節頁：`/m191225/`。最新一話的「下一章」`/m{cid}-end/` 不是章節頁。 */
const CHAPTER_PATH = /^\/m\d+\/?$/
const END_PATH = /^\/m\d+-end\/?$/
const PUSH_HISTORY = /pushHistory\(\s*['"]([^'"]+)['"]\s*\)/

/** 上一章／下一章：底部工具列（文字連結），固定工具列（圖示＋文字）作為備援。 */
const CHAPTER_LINKS = '.view-bottom-bar a, .view-fix-bottom-bar a'
const NEXT_LABEL = '下一章'
const PREV_LABEL = '上一章'

/** 頁面標題：`{作品名}漫画_{話數},{副標題}_在线漫画阅读_漫画人`。 */
const WORK_SUFFIX = /漫画$/

export function isManhuarenChapter(url: URL): boolean {
  return (
    (url.protocol === 'https:' || url.protocol === 'http:') &&
    HOST.test(url.hostname) &&
    CHAPTER_PATH.test(url.pathname)
  )
}

/**
 * 從「上一章」「下一章」連結的 `href` 取出換話網址：
 * `javascript:pushHistory('/m191589/')` → 絕對網址；`javascript:void(0)` 與 `/m{cid}-end/` 代表沒有。
 */
export function chapterHrefToUrl(href: string | null, base: string): string | null {
  if (!href) return null
  const raw = href.trim()
  const path = PUSH_HISTORY.exec(raw)?.[1] ?? (/^javascript:/i.test(raw) ? null : raw)
  if (!path) return null
  let url: URL
  try {
    url = new URL(path, base)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
  if (END_PATH.test(url.pathname)) return null
  return url.href
}

function findChapterLink(doc: Document, label: string, base: string): string | null {
  const link = [...doc.querySelectorAll(CHAPTER_LINKS)].find(
    (a) => a.textContent?.replace(/\s+/g, '') === label,
  )
  return link ? chapterHrefToUrl(link.getAttribute('href'), base) : null
}

/** 拆出作品名與話數，保留網站原文（簡體）；格式不符時退回通用的標題處理。 */
export function parseTitle(title: string): Pick<ChapterData, 'title' | 'chapterLabel'> {
  const [work = '', chapter = ''] = title.replace(/\s+/g, ' ').trim().split('_')
  const name = work.replace(WORK_SUFFIX, '').trim()
  const label = chapter.split(',')[0]!.trim()
  if (!name || !label) return chapterInfo(title)
  return { title: name, chapterLabel: label }
}

/** 從文件中的內嵌打包腳本解出整話圖片；寬高載入前未知，留空。 */
function pagesOf(doc: Document, base: string): PageImage[] {
  for (const script of doc.scripts) {
    if (script.src || !script.text.includes(PACKER_SIGNATURE)) continue
    const code = unpackPacker(script.text)
    if (!code) continue
    const pages: PageImage[] = []
    for (const src of extractNewImgs(code)) {
      try {
        pages.push({ index: pages.length, src: new URL(src, base).href })
      } catch {
        // 解出無效網址時略過這一張
      }
    }
    if (pages.length > 0) return pages
  }
  return []
}

/** 解析章節頁文件；解不開打包腳本時回傳 `null`（由 registry 退回通用引擎）。 */
export function parseChapterDocument(doc: Document, url: URL): ChapterData | null {
  const pages = pagesOf(doc, url.href)
  if (pages.length === 0) return null
  const nextUrl = findChapterLink(doc, NEXT_LABEL, url.href)
  const prevUrl = findChapterLink(doc, PREV_LABEL, url.href)
  return {
    ...parseTitle(doc.title),
    pages,
    ...(nextUrl && { nextUrl }),
    ...(prevUrl && { prevUrl }),
    source: 'adapter',
  }
}

export const manhuarenAdapter: SiteAdapter = {
  id: 'manhuaren',
  name: '漫畫人',
  matches: isManhuarenChapter,
  detect(doc, url): Promise<DetectResult> {
    const chapter = parseChapterDocument(doc, url)
    return Promise.resolve(chapter ? { kind: 'images', chapter } : { kind: 'none' })
  },
  purifySelectors: [
    '.view-fix-top-bar', // 頂部導覽列
    '.view-bottom-bar', // 上一章／翻頁／下一章
    '.view-fix-bottom-bar', // 目錄、評論、換話固定工具列
    '.win-pay2', // VIP 卷軸提示、讀完本章的 App 下載與 .win-pay-chapter 彈窗
    '.mask',
    '.toast',
    '.guide', // 首次閱讀的操作引導
    '#tc-cover-wrap', // App 下載懸浮提示
    '#c-win', // 開啟 App 確認框
  ],
  parseChapterHtml(html, url) {
    const doc = new DOMParser().parseFromString(html, 'text/html')
    const chapter = parseChapterDocument(doc, url)
    if (!chapter) return Promise.resolve(null)
    const { pages, nextUrl, chapterLabel } = chapter
    return Promise.resolve({
      pages,
      ...(nextUrl && { nextUrl }),
      ...(chapterLabel && { chapterLabel }),
    })
  },
  preloadReferrer: 'next-chapter',
}
