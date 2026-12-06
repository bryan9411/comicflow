/**
 * 條漫模式：整話圖片連續直向捲動，置中於閱讀寬度（`--cf-strip-width`）。
 *
 * 目前頁 = 跨過視窗中央水平線的那一頁，以 IntersectionObserver 追蹤；
 * 捲到最頂或最底時直接視為第一頁或最後一頁（太短的頁面可能永遠碰不到中線）。
 *
 * `next()`／`prev()` 以視窗頂端為準找頁面交界，而不是從目前頁加減一：
 * 目前頁的頂端還在視窗內時，「下一頁」先把它對齊到頂端，不會跳過還沒看到的下半部。
 *
 * 「統一圖片寬度與無縫拼接」開啟時 `.cf-strip[data-unify]`：每頁撐滿閱讀寬度、頁間零間距；
 * 關閉時每頁以原始寬度（`--cf-natural-width`）顯示、不超過閱讀寬度，頁間 8px。
 * 改變閱讀寬度或統一寬度會改變每頁高度：套用前記下視窗頂端在哪一頁的哪個比例，套用後捲回同一處。
 *
 * 長篇（超過 `RELEASE_MIN_PAGES` 頁）時遠離視窗的頁面會釋放 `src`，見 `virtualize.ts`。
 */

import type { Settings } from '@/src/core/settings-schema'
import type { PageImage } from '@/src/core/types'
import { createImageReleaser, type ImageReleaser } from '../virtualize'
import { PAGE_CHANGE_EVENT, type Layout, type PageChangeDetail } from './types'

/** 判斷頁面頂端是否已在視窗頂端上方／下方的容許誤差（px），吸收小數點捲動位置。 */
const BOUNDARY_EPSILON = 1

/** 統一寬度提示條停留的時間與淡出時間（ms），淡出與 CSS 的 `hud-fade` 一致。 */
export const UNIFY_HINT_DURATION = 2000
export const UNIFY_HINT_FADE = 240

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
    setNaturalWidth(img, page.width)
  }
  // 關閉統一寬度時以原始寬度顯示；用 CSS 變數而非 width: auto，
  // 尺寸未知的圖片載入前才能先以閱讀寬度佔位（否則高度為 0，懶載入會一次全部觸發）
  img.addEventListener('load', () => setNaturalWidth(img, img.naturalWidth), { once: true })
  img.src = page.src

  wrapper.append(img)
  return wrapper
}

function setNaturalWidth(img: HTMLImageElement, width: number): void {
  if (width > 0) img.style.setProperty('--cf-natural-width', `${width}px`)
}

const SVG_NS = 'http://www.w3.org/2000/svg'

/** 尺規圖示（內嵌 SVG，不從網路載入；不用 innerHTML，避免原站的 Trusted Types 擋下）。 */
function rulerIcon(doc: Document): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('focusable', 'false')
  const path = doc.createElementNS(SVG_NS, 'path')
  path.setAttribute('fill', 'currentColor')
  path.setAttribute(
    'd',
    'M3 7h18a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Zm1 2v6h16V9h-2v3h-2V9h-2v3h-2V9h-2v3H8V9H6v3H4V9Z',
  )
  svg.append(path)
  return svg
}

function renderUnifyHint(doc: Document, stripWidth: number): HTMLElement {
  const hint = doc.createElement('div')
  hint.className = 'cf-hint'
  hint.setAttribute('role', 'status')
  const text = doc.createElement('span')
  const width = doc.createElement('span')
  width.className = 'cf-mono'
  width.textContent = `${stripWidth}px`
  text.append('統一圖片寬度（', width, ' 置中）· 已消除白縫與大小跳動')
  hint.append(rulerIcon(doc), text)
  return hint
}

/**
 * 從視窗頂端（`scrollTop`）往下或往上找最近的頁面交界，回傳該頁索引；沒有時回傳 -1。
 * `tops` 為各頁頂端在捲動內容中的位置，依頁序遞增。
 */
export function boundaryPage(
  tops: readonly number[],
  scrollTop: number,
  direction: 1 | -1,
): number {
  if (direction > 0) return tops.findIndex((top) => top > scrollTop + BOUNDARY_EPSILON)
  return tops.findLastIndex((top) => top < scrollTop - BOUNDARY_EPSILON)
}

export function createStripLayout(viewport: HTMLElement): Layout {
  const doc = viewport.ownerDocument
  let strip: HTMLElement | null = null
  let pageEls: HTMLElement[] = []
  let observer: IntersectionObserver | null = null
  let releaser: ImageReleaser | null = null
  let settings: Settings | null = null
  const crossing = new Set<number>()
  let current = -1
  let hint: HTMLElement | null = null
  let hintTimers: ReturnType<typeof setTimeout>[] = []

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

  function hideHint(): void {
    for (const timer of hintTimers) clearTimeout(timer)
    hintTimers = []
    hint?.remove()
    hint = null
  }

  /** 頂部提示條：停留 2 秒後淡出並移除。 */
  function showHint(stripWidth: number): void {
    hideHint()
    const el = renderUnifyHint(doc, stripWidth)
    hint = el
    viewport.append(el)
    hintTimers = [
      setTimeout(() => el.classList.add('cf-hint--out'), UNIFY_HINT_DURATION),
      setTimeout(hideHint, UNIFY_HINT_DURATION + UNIFY_HINT_FADE),
    ]
  }

  function teardown(): void {
    hideHint()
    observer?.disconnect()
    observer = null
    releaser?.destroy()
    releaser = null
    crossing.clear()
    strip?.remove()
    strip = null
    pageEls = []
  }

  function applySettings(): void {
    if (!strip || !settings) return
    strip.style.setProperty('--cf-strip-width', `${settings.stripWidth}px`)
    strip.toggleAttribute('data-unify', settings.unifyWidth)
  }

  /** 頁面頂端在捲動內容中的位置（放大時要先還原，量到的才是未變形的位置）。 */
  function pageTop(el: HTMLElement): number {
    return (
      el.getBoundingClientRect().top - viewport.getBoundingClientRect().top + viewport.scrollTop
    )
  }

  /** 套用會改變頁面高度的變更，並讓視窗頂端停在同一頁的同一比例位置。 */
  function keepPosition(change: () => void): void {
    const scrollTop = viewport.scrollTop
    const tops = pageEls.map(pageTop)
    const index = Math.max(
      tops.findLastIndex((top) => top <= scrollTop + BOUNDARY_EPSILON),
      0,
    )
    const el = pageEls[index]
    const before = el?.getBoundingClientRect().height ?? 0
    const ratio = before > 0 ? (scrollTop - tops[index]!) / before : 0
    change()
    if (!el || scrollTop <= 0) return
    const after = el.getBoundingClientRect().height
    viewport.scrollTo({ top: pageTop(el) + ratio * after, behavior: 'auto' })
  }

  function goToBoundary(direction: 1 | -1): void {
    const target = boundaryPage(pageEls.map(pageTop), viewport.scrollTop, direction)
    if (target >= 0) layout.goTo(target)
    else if (direction < 0) layout.goTo(0)
  }

  viewport.addEventListener('scroll', resolve, { passive: true })

  const layout: Layout = {
    render(pages, nextSettings) {
      teardown()
      settings = nextSettings
      strip = doc.createElement('div')
      strip.className = 'cf-strip'
      applySettings()
      pageEls = pages.map((page, index) => renderPage(doc, page, index))
      strip.append(...pageEls)
      viewport.append(strip)

      releaser = createImageReleaser(
        viewport,
        pageEls.map((el, index) => ({
          target: el,
          img: el.querySelector('img')!,
          src: pages[index]!.src,
        })),
      )

      // 上下邊界各內縮 50%，只剩一條中線：跨過中線的頁面就是目前頁
      observer = new IntersectionObserver(onIntersect, {
        root: viewport,
        rootMargin: '-50% 0px -50% 0px',
      })
      for (const el of pageEls) observer.observe(el)
      setCurrent(pageEls.length > 0 ? 0 : -1)
      if (nextSettings.unifyWidth && pageEls.length > 0) showHint(nextSettings.stripWidth)
    },
    update(nextSettings) {
      const previous = settings
      settings = nextSettings
      const resized =
        previous?.stripWidth !== nextSettings.stripWidth ||
        previous.unifyWidth !== nextSettings.unifyWidth
      if (strip && pageEls.length > 0 && resized) keepPosition(applySettings)
      else applySettings()
      if (!strip || pageEls.length === 0) return
      if (!nextSettings.unifyWidth) hideHint()
      else if (!previous?.unifyWidth || previous.stripWidth !== nextSettings.stripWidth) {
        showHint(nextSettings.stripWidth)
      }
    },
    goTo(index) {
      if (pageEls.length === 0) return
      const target = Math.min(Math.max(Math.trunc(index), 0), pageEls.length - 1)
      viewport.scrollTo({ top: pageTop(pageEls[target]!), behavior: 'auto' })
      setCurrent(target)
    },
    next() {
      goToBoundary(1)
    },
    prev() {
      goToBoundary(-1)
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
  return layout
}
