/**
 * 閱讀器掛載：在原站之上放一層全螢幕 Shadow DOM 覆蓋層。
 *
 * 版面先把整話圖片直向排列（寬度上限 760px 置中）；條漫、單頁、雙頁的正式版面在 slice-3-2、3-3 取代。
 */

import type { ChapterData, PageImage } from '@/src/core/types'
import readerCss from './reader.css?inline'
import { lockPage, unlockPage } from './page-lock'

export const HOST_TAG = 'comicflow-root'

export interface ReaderHandle {
  readonly host: HTMLElement
  /** 移除覆蓋層並還原原站。 */
  destroy(): void
}

function renderPage(doc: Document, page: PageImage): HTMLImageElement {
  const img = doc.createElement('img')
  img.className = 'cf-page'
  img.decoding = 'async'
  img.loading = 'lazy'
  img.alt = `第 ${page.index + 1} 頁`
  img.draggable = false
  if (page.width && page.height) {
    img.width = page.width
    img.height = page.height
    img.style.aspectRatio = `auto ${page.width} / ${page.height}`
  }
  img.src = page.src
  return img
}

export function mountReader(chapter: ChapterData, doc: Document = document): ReaderHandle {
  const host = doc.createElement(HOST_TAG)
  const shadow = host.attachShadow({ mode: 'open' })

  const style = doc.createElement('style')
  style.textContent = readerCss

  const viewport = doc.createElement('div')
  viewport.className = 'cf-viewport'
  // 可接收焦點，讓空白鍵、PageDown、方向鍵直接捲動閱讀器
  viewport.tabIndex = -1
  viewport.setAttribute('role', 'main')
  viewport.setAttribute(
    'aria-label',
    chapter.chapterLabel ? `${chapter.title} ${chapter.chapterLabel}` : chapter.title,
  )

  const pages = doc.createElement('div')
  pages.className = 'cf-pages'
  pages.append(...chapter.pages.map((page) => renderPage(doc, page)))

  viewport.append(pages)
  shadow.append(style, viewport)

  lockPage(doc)
  doc.documentElement.append(host)
  viewport.focus({ preventScroll: true })

  let destroyed = false
  return {
    host,
    destroy() {
      if (destroyed) return
      destroyed = true
      host.remove()
      unlockPage(doc)
    },
  }
}
