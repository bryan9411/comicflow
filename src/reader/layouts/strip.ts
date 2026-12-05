/**
 * 條漫模式：整話圖片連續直向捲動，置中於閱讀寬度（`--cf-strip-width`）。
 *
 * 目前頁 = 跨過視窗中央水平線的那一頁，以 IntersectionObserver 追蹤；
 * 捲到最頂或最底時直接視為第一頁或最後一頁（太短的頁面可能永遠碰不到中線）。
 */

import type { Settings } from '@/src/core/settings-schema'
import type { PageImage } from '@/src/core/types'
import { PAGE_CHANGE_EVENT, type Layout, type PageChangeDetail } from './types'

/** `next()`／`prev()` 每次捲動的視窗高度比例，保留一點上一屏的內容幫助銜接。 */
export const STRIP_STEP_RATIO = 0.85

export interface CenterPageInput {
  /** 目前跨過中線的頁面索引。 */
  crossing: ReadonlySet<number>
  total: number
  atTop: boolean
  atBottom: boolean
  /** 上一次的目前頁；中線剛好落在頁間空隙時沿用。 */
  previous: number
}

/** 決定條漫的目前頁；沒有頁面時回傳 -1。 */
export function resolveCenterPage({
  crossing,
  total,
  atTop,
  atBottom,
  previous,
}: CenterPageInput): number {
  if (total === 0) return -1
  if (atTop) return 0
  if (atBottom) return total - 1
  if (crossing.size > 0) return Math.min(...crossing)
  return Math.min(Math.max(previous, 0), total - 1)
}

function renderPage(doc: Document, page: PageImage, index: number): HTMLElement {
  const wrapper = doc.createElement('div')
  wrapper.className = 'cf-page'
  wrapper.dataset.index = String(index)

  const img = doc.createElement('img')
  img.decoding = 'async'
  img.loading = 'lazy'
  img.alt = `第 ${index + 1} 頁`
  img.draggable = false
  if (page.width && page.height) {
    // 先佔好正確的高度，圖片載入時版面不會跳動
    img.width = page.width
    img.height = page.height
    img.style.aspectRatio = `auto ${page.width} / ${page.height}`
  }
  img.src = page.src

  wrapper.append(img)
  return wrapper
}

function prefersReducedMotion(doc: Document): boolean {
  return doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

export function createStripLayout(viewport: HTMLElement): Layout {
  const doc = viewport.ownerDocument
  let strip: HTMLElement | null = null
  let pageEls: HTMLElement[] = []
  let observer: IntersectionObserver | null = null
  let settings: Settings | null = null
  const crossing = new Set<number>()
  let current = -1

  function setCurrent(index: number): void {
    if (index === current) return
    current = index
    const detail: PageChangeDetail = { pages: index < 0 ? [] : [index] }
    viewport.dispatchEvent(new CustomEvent(PAGE_CHANGE_EVENT, { detail }))
  }

  function resolve(): void {
    const { scrollTop, scrollHeight, clientHeight } = viewport
    setCurrent(
      resolveCenterPage({
        crossing,
        total: pageEls.length,
        atTop: scrollTop <= 0,
        atBottom: scrollHeight > clientHeight && scrollTop + clientHeight >= scrollHeight - 1,
        previous: current,
      }),
    )
  }

  function onIntersect(entries: IntersectionObserverEntry[]): void {
    for (const entry of entries) {
      const index = Number((entry.target as HTMLElement).dataset.index)
      if (entry.isIntersecting) crossing.add(index)
      else crossing.delete(index)
    }
    resolve()
  }

  function teardown(): void {
    observer?.disconnect()
    observer = null
    crossing.clear()
    strip?.remove()
    strip = null
    pageEls = []
  }

  function applySettings(): void {
    if (strip && settings) strip.style.setProperty('--cf-strip-width', `${settings.stripWidth}px`)
  }

  function scrollStep(direction: 1 | -1): void {
    viewport.scrollBy({
      top: direction * Math.round(viewport.clientHeight * STRIP_STEP_RATIO),
      behavior: prefersReducedMotion(doc) ? 'auto' : 'smooth',
    })
  }

  viewport.addEventListener('scroll', resolve, { passive: true })

  return {
    render(pages, nextSettings) {
      teardown()
      settings = nextSettings
      strip = doc.createElement('div')
      strip.className = 'cf-strip'
      applySettings()
      pageEls = pages.map((page, index) => renderPage(doc, page, index))
      strip.append(...pageEls)
      viewport.append(strip)

      // 上下邊界各內縮 50%，只剩一條中線：跨過中線的頁面就是目前頁
      observer = new IntersectionObserver(onIntersect, {
        root: viewport,
        rootMargin: '-50% 0px -50% 0px',
      })
      for (const el of pageEls) observer.observe(el)
      setCurrent(pageEls.length > 0 ? 0 : -1)
    },
    update(nextSettings) {
      settings = nextSettings
      applySettings()
    },
    goTo(index) {
      if (pageEls.length === 0) return
      const target = Math.min(Math.max(Math.trunc(index), 0), pageEls.length - 1)
      const top =
        pageEls[target]!.getBoundingClientRect().top -
        viewport.getBoundingClientRect().top +
        viewport.scrollTop
      viewport.scrollTo({ top, behavior: 'auto' })
      setCurrent(target)
    },
    next() {
      scrollStep(1)
    },
    prev() {
      scrollStep(-1)
    },
    currentPage() {
      return current < 0 ? [] : [current]
    },
    destroy() {
      teardown()
      viewport.removeEventListener('scroll', resolve)
      current = -1
    },
  }
}
