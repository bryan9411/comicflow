/**
 * 雙頁並排：一次顯示一組 `Spread`（見 spread-pairing.ts）。
 *
 * - `pair`：兩頁並排、合計適應視窗高度、中間無縫；日漫右開 (RTL) 時閱讀順序在前的頁在右邊。
 *   空白補償的佔位頁渲染為與另一頁同比例的透明區塊。
 * - `single`／`wide`：單獨置中完整顯示；進入寬圖時頂部提示 2 秒。
 *
 * 圖片尺寸未知時先等前幾頁解碼取得尺寸再配對；之後頁面載入發現新的寬圖時重新配對，
 * 並保持目前頁可見。DOM 中只保留目前這組與前後各 1 組的 `<img>`（前後組隱藏）。
 */

import type { Settings } from '@/src/core/settings-schema'
import type { PageImage } from '@/src/core/types'
import {
  isWidePage,
  pairPages,
  spreadIndexOfPage,
  spreadPages,
  type Spread,
  type SpreadPage,
} from '../spread-pairing'
import { clickZoneAction } from './single'
import { PAGE_CHANGE_EVENT, type Layout, type PageChangeDetail } from './types'

/** 目前這組前後各保留幾組隱藏的 `<img>`。 */
export const SPREAD_NEIGHBORS = 1
/** 尺寸未知時，配對前先解碼的頁數。 */
export const SPREAD_PROBE_PAGES = 4
/** 等待解碼的上限，逾時就用已知尺寸先配對。 */
export const SPREAD_PROBE_TIMEOUT = 2000
export const WIDE_HINT_DURATION = 2000
const WIDE_HINT_FADE = 240

export interface Size {
  width: number
  height: number
}

/** 取得圖片的原始尺寸；失敗時回傳 null。 */
export type Measure = (src: string) => Promise<Size | null>

export interface SpreadLayoutOptions {
  /** 測試用替換：預設以記憶體中的 `new Image()` 解碼取得尺寸。 */
  measure?: Measure
  probeTimeout?: number
}

/** 以記憶體中的圖片解碼取得原始尺寸（不寫入任何儲存空間）。 */
export const measureByDecode: Measure = async (src) => {
  const img = new Image()
  img.decoding = 'async'
  img.src = src
  try {
    await img.decode()
  } catch {
    return null
  }
  return img.naturalWidth > 0 && img.naturalHeight > 0
    ? { width: img.naturalWidth, height: img.naturalHeight }
    : null
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      () => {
        clearTimeout(timer)
        resolve(fallback)
      },
    )
  })
}

const SVG_NS = 'http://www.w3.org/2000/svg'

/** 「適應畫面」圖示（內嵌 SVG，不從網路載入；不用 innerHTML，避免原站的 Trusted Types 擋下）。 */
function fitScreenIcon(doc: Document): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('focusable', 'false')
  const path = doc.createElementNS(SVG_NS, 'path')
  path.setAttribute('fill', 'currentColor')
  path.setAttribute(
    'd',
    'M2 4h6v2H4v3H2V4Zm14 0h6v5h-2V6h-4V4ZM2 15h2v3h4v2H2v-5Zm18 0h2v5h-6v-2h4v-3ZM7 9h10v6H7V9Z',
  )
  svg.append(path)
  return svg
}

function renderWideHint(doc: Document): HTMLElement {
  const hint = doc.createElement('div')
  hint.className = 'cf-hint cf-hint--wide'
  hint.setAttribute('role', 'status')
  const text = doc.createElement('span')
  text.textContent = '偵測到雙頁大跨頁 · 已自動單獨置中顯示'
  hint.append(fitScreenIcon(doc), text)
  return hint
}

function spreadKey(spread: Spread): string {
  return spread.kind === 'pair'
    ? `pair:${spread.first}:${spread.second}`
    : `${spread.kind}:${spread.index}`
}

export function createSpreadLayout(
  viewport: HTMLElement,
  { measure = measureByDecode, probeTimeout = SPREAD_PROBE_TIMEOUT }: SpreadLayoutOptions = {},
): Layout {
  const doc = viewport.ownerDocument
  let pages: readonly PageImage[] = []
  let settings: Settings | null = null
  let stage: HTMLElement | null = null
  /** 已知的頁面尺寸（來自偵測結果、解碼或載入後的原始尺寸）。 */
  const sizes = new Map<number, Size>()
  /** 目前保留在 DOM 中的頁面圖片，重新分組時沿用，不重新載入。 */
  const imgs = new Map<number, HTMLImageElement>()
  let spreads: Spread[] = []
  let current = -1
  /** 配對完成前收到的跳頁要求。 */
  let pendingPage = 0
  /** 每次 render／destroy 遞增，丟棄過期的解碼結果。 */
  let generation = 0
  let hint: HTMLElement | null = null
  let hintTimers: ReturnType<typeof setTimeout>[] = []
  /** 上一次顯示的寬圖頁索引，同一張寬圖重新配對時不重複提示。 */
  let lastWide: number | null = null
  /**
   * 重新配對時要保持可見的頁：使用者最後翻到的那一組閱讀順序在前的頁。
   * 重新配對本身不更新它，來回切換空白頁補償才不會每次往前偏一頁。
   */
  let anchor = 0

  function spreadPagesInput(): SpreadPage[] {
    return pages.map((page) => ({ index: page.index, ...sizes.get(page.index) }))
  }

  function pair(): Spread[] {
    if (!settings) return []
    return pairPages(spreadPagesInput(), {
      wideDetect: settings.wideDetect,
      blankOffset: settings.blankOffset,
    })
  }

  function emit(): void {
    const detail: PageChangeDetail = { pages: layout.currentPage() }
    viewport.dispatchEvent(new CustomEvent(PAGE_CHANGE_EVENT, { detail }))
  }

  function hideHint(): void {
    for (const timer of hintTimers) clearTimeout(timer)
    hintTimers = []
    hint?.remove()
    hint = null
  }

  /** 頂部提示條：停留 2 秒後淡出並移除。 */
  function showWideHint(): void {
    hideHint()
    const el = renderWideHint(doc)
    hint = el
    viewport.append(el)
    hintTimers = [
      setTimeout(() => el.classList.add('cf-hint--out'), WIDE_HINT_DURATION),
      setTimeout(hideHint, WIDE_HINT_DURATION + WIDE_HINT_FADE),
    ]
  }

  /** 頁面載入後記錄原始尺寸；發現新的寬圖時重新配對。 */
  function onImageLoad(img: HTMLImageElement, index: number): void {
    if (!img.naturalWidth || !img.naturalHeight) return
    const before = sizes.get(index)
    const size = { width: img.naturalWidth, height: img.naturalHeight }
    sizes.set(index, size)
    const wasWide = before ? isWidePage({ index, ...before }) : false
    if (settings?.wideDetect && wasWide !== isWidePage({ index, ...size })) repair()
    else updateBlankRatio()
  }

  function pageImg(index: number): HTMLImageElement {
    let img = imgs.get(index)
    if (img) return img
    const page = pages[index]!
    img = doc.createElement('img')
    img.className = 'cf-spread-page'
    img.dataset.index = String(index)
    img.decoding = 'async'
    img.alt = `第 ${index + 1} 頁`
    img.draggable = false
    const size = sizes.get(index)
    if (size) {
      img.width = size.width
      img.height = size.height
    }
    const el = img
    img.addEventListener('load', () => onImageLoad(el, index), { once: true })
    img.src = page.src
    imgs.set(index, img)
    return img
  }

  /** 空白佔位頁沿用同組另一頁的比例；尺寸未知時用常見的漫畫比例。 */
  function blankRatio(partner: number): string {
    const size = sizes.get(partner)
    return size ? `${size.width} / ${size.height}` : '2 / 3'
  }

  function updateBlankRatio(): void {
    const blank = stage?.querySelector<HTMLElement>('.cf-spread-blank')
    const partner = Number(blank?.dataset.partner)
    if (blank && Number.isInteger(partner)) blank.style.aspectRatio = blankRatio(partner)
  }

  function renderGroup(spread: Spread): HTMLElement {
    const group = doc.createElement('div')
    group.className = 'cf-spread-group'
    group.dataset.kind = spread.kind
    group.dataset.key = spreadKey(spread)
    if (spread.kind !== 'pair') {
      group.append(pageImg(spread.index))
      return group
    }
    for (const slot of [spread.first, spread.second]) {
      if (slot === 'blank') {
        const blank = doc.createElement('div')
        blank.className = 'cf-spread-blank'
        blank.dataset.partner = String(spread.second)
        blank.setAttribute('aria-hidden', 'true')
        blank.style.aspectRatio = blankRatio(spread.second)
        group.append(blank)
      } else group.append(pageImg(slot))
    }
    return group
  }

  /** 顯示指定組：重建目前組與前後組的外框（圖片沿用），只讓目前組可見。 */
  function show(target: number, force = false): void {
    if (!stage || spreads.length === 0) return
    const next = Math.min(Math.max(Math.trunc(target), 0), spreads.length - 1)
    if (next === current && !force) return
    current = next
    anchor = spreadPages(spreads[next]!)[0] ?? anchor

    const from = Math.max(next - SPREAD_NEIGHBORS, 0)
    const to = Math.min(next + SPREAD_NEIGHBORS, spreads.length - 1)
    const keep = new Set<number>()
    for (let i = from; i <= to; i++) for (const p of spreadPages(spreads[i]!)) keep.add(p)
    for (const [i, img] of imgs) {
      if (!keep.has(i)) {
        img.remove()
        imgs.delete(i)
      }
    }

    const groups: HTMLElement[] = []
    for (let i = from; i <= to; i++) {
      const group = renderGroup(spreads[i]!)
      group.hidden = i !== next
      for (const img of group.querySelectorAll('img')) {
        img.setAttribute('fetchpriority', i === next ? 'high' : 'low')
      }
      groups.push(group)
    }
    stage.replaceChildren(...groups)

    const spread = spreads[next]!
    if (spread.kind === 'wide') {
      if (lastWide !== spread.index) showWideHint()
      lastWide = spread.index
    } else {
      // 離開寬圖時提示跟著消失，不留在一般的兩頁上
      hideHint()
      lastWide = null
    }

    viewport.scrollTo({ top: 0, left: 0, behavior: 'auto' })
    emit()
  }

  /** 依目前的尺寸與設定重新配對，保持使用者最後翻到的頁可見。 */
  function repair(): void {
    if (!stage || current < 0) return
    const keep = anchor
    spreads = pair()
    show(spreadIndexOfPage(spreads, keep), true)
    anchor = keep
  }

  function applyDirection(): void {
    if (stage && settings) stage.dataset.direction = settings.direction
  }

  /** 尺寸未知時先解碼前幾頁，再配對並顯示。 */
  function start(): void {
    const token = generation
    const unknown = pages
      .slice(0, SPREAD_PROBE_PAGES)
      .filter((page) => !sizes.has(page.index))
    const begin = () => {
      if (token !== generation || !stage) return
      spreads = pair()
      show(spreadIndexOfPage(spreads, pendingPage))
    }
    if (unknown.length === 0) {
      begin()
      return
    }
    void Promise.all(
      unknown.map(async (page) => {
        const size = await withTimeout(measure(page.src), probeTimeout, null)
        if (token === generation && size) sizes.set(page.index, size)
      }),
    ).then(begin)
  }

  function onClick(event: MouseEvent): void {
    if (!settings || event.button !== 0) return
    const rect = viewport.getBoundingClientRect()
    const action = clickZoneAction(event.clientX - rect.left, rect.width, settings.direction)
    if (action === 'next') layout.next()
    else if (action === 'prev') layout.prev()
  }

  function teardown(): void {
    generation++
    hideHint()
    stage?.remove()
    stage = null
    imgs.clear()
    sizes.clear()
    spreads = []
    current = -1
    pendingPage = 0
    lastWide = null
    anchor = 0
  }

  viewport.addEventListener('click', onClick)

  const layout: Layout = {
    render(nextPages, nextSettings) {
      teardown()
      pages = nextPages
      settings = nextSettings
      for (const page of pages) {
        if (page.width && page.height) {
          sizes.set(page.index, { width: page.width, height: page.height })
        }
      }
      stage = doc.createElement('div')
      stage.className = 'cf-spread'
      applyDirection()
      viewport.append(stage)
      start()
    },
    update(nextSettings) {
      const previous = settings
      settings = nextSettings
      applyDirection()
      if (
        previous &&
        (previous.wideDetect !== nextSettings.wideDetect ||
          previous.blankOffset !== nextSettings.blankOffset)
      ) {
        repair()
      }
    },
    goTo(index) {
      if (current < 0) {
        pendingPage = index
        return
      }
      show(spreadIndexOfPage(spreads, index))
    },
    next() {
      if (current >= 0 && current < spreads.length - 1) show(current + 1)
    },
    prev() {
      if (current > 0) show(current - 1)
    },
    currentPage() {
      const spread = spreads[current]
      return spread ? spreadPages(spread) : []
    },
    destroy() {
      teardown()
      viewport.removeEventListener('click', onClick)
      pages = []
      settings = null
    },
  }
  return layout
}
