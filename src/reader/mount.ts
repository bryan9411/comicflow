/**
 * 閱讀器掛載：在原站之上放一層全螢幕 Shadow DOM 覆蓋層。
 *
 * 這裡只建立外框與捲動容器（`.cf-viewport`）；頁面由版面（`layouts/`）渲染進容器。
 */

import type { ChapterData } from '@/src/core/types'
import readerCss from './reader.css?inline'
import { lockPage, unlockPage } from './page-lock'

export const HOST_TAG = 'comicflow-root'
/** 加在 `.cf-viewport` 上（Shadow DOM 內）：關閉護眼深色背景時改為白底。 */
export const LIGHT_ATTR = 'data-cf-light'

export interface ReaderHandle {
  readonly host: HTMLElement
  /** 閱讀器的捲動容器，版面渲染在這裡。 */
  readonly viewport: HTMLElement
  /** 移除覆蓋層並還原原站。 */
  destroy(): void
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

  shadow.append(style, viewport)

  lockPage(doc)
  doc.documentElement.append(host)
  viewport.focus({ preventScroll: true })

  let destroyed = false
  return {
    host,
    viewport,
    destroy() {
      if (destroyed) return
      destroyed = true
      host.remove()
      unlockPage(doc)
    },
  }
}

/** 閱讀畫布背景：深色 `#121215` 或白色 `#FFFFFF`；HUD 與提示條維持深色。 */
export function setReaderBackground(viewport: HTMLElement, dark: boolean): void {
  viewport.toggleAttribute(LIGHT_ATTR, !dark)
}
