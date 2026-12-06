/**
 * 單頁模式：一次只顯示一頁，等比縮放到完整放進視窗（適應螢幕高度），不需捲動。
 *
 * DOM 中只保留目前頁與前後各 1 頁的 `<img>`（前後頁隱藏），換頁時直接切換顯示，
 * 前後頁已在背景載入完成；範圍外的頁面直接移除，讓瀏覽器釋放記憶體。
 * 更後面的頁面由預載佇列（`src/preload/image-queue.ts`）只在記憶體中預載。
 *
 * 點擊畫面左右三分之一翻頁，方向依閱讀方向：日漫右開 (RTL) 點左邊是下一頁。
 */

import type { Settings } from '@/src/core/settings-schema'
import type { Direction, PageImage } from '@/src/core/types'
import { PAGE_CHANGE_EVENT, type Layout, type PageChangeDetail } from './types'

/** 目前頁前後各保留幾頁隱藏的 `<img>`。 */
export const SINGLE_NEIGHBORS = 1

export type ClickAction = 'next' | 'prev'

/**
 * 依點擊位置決定翻頁方向：左右三分之一翻頁，中間不處理（留給 HUD）。
 * `x` 為相對於畫面左緣的位置。
 */
export function clickZoneAction(
  x: number,
  width: number,
  direction: Direction,
): ClickAction | null {
  if (width <= 0) return null
  const ratio = x / width
  const side = ratio < 1 / 3 ? 'left' : ratio > 2 / 3 ? 'right' : null
  if (!side) return null
  const forward = direction === 'rtl' ? 'left' : 'right'
  return side === forward ? 'next' : 'prev'
}

function renderPage(doc: Document, page: PageImage, index: number): HTMLImageElement {
  const img = doc.createElement('img')
  img.className = 'cf-single-page'
  img.dataset.index = String(index)
  img.decoding = 'async'
  img.alt = `第 ${index + 1} 頁`
  img.draggable = false
  if (page.width && page.height) {
    img.width = page.width
    img.height = page.height
  }
  img.src = page.src
  return img
}

export function createSingleLayout(viewport: HTMLElement): Layout {
  const doc = viewport.ownerDocument
  let pages: readonly PageImage[] = []
  let settings: Settings | null = null
  let stage: HTMLElement | null = null
  /** 目前保留在 DOM 中的頁面（目前頁與前後頁）。 */
  const imgs = new Map<number, HTMLImageElement>()
  let current = -1

  function emit(): void {
    const detail: PageChangeDetail = { pages: current < 0 ? [] : [current] }
    viewport.dispatchEvent(new CustomEvent(PAGE_CHANGE_EVENT, { detail }))
  }

  /** 顯示指定頁：補上前後頁、移除範圍外的頁面，只讓目前頁可見。 */
  function show(index: number): void {
    if (!stage || pages.length === 0) return
    const target = Math.min(Math.max(Math.trunc(index), 0), pages.length - 1)
    if (target === current) return
    current = target

    const from = Math.max(target - SINGLE_NEIGHBORS, 0)
    const to = Math.min(target + SINGLE_NEIGHBORS, pages.length - 1)
    for (const [i, img] of imgs) {
      if (i < from || i > to) {
        img.remove()
        imgs.delete(i)
      }
    }
    for (let i = from; i <= to; i++) {
      let img = imgs.get(i)
      if (!img) {
        img = renderPage(doc, pages[i]!, i)
        imgs.set(i, img)
        stage.append(img)
      }
      img.hidden = i !== target
      img.setAttribute('fetchpriority', i === target ? 'high' : 'low')
    }
    viewport.scrollTo({ top: 0, left: 0, behavior: 'auto' })
    emit()
  }

  function onClick(event: MouseEvent): void {
    if (!settings || event.button !== 0) return
    const rect = viewport.getBoundingClientRect()
    const action = clickZoneAction(event.clientX - rect.left, rect.width, settings.direction)
    if (action === 'next') layout.next()
    else if (action === 'prev') layout.prev()
  }

  function teardown(): void {
    stage?.remove()
    stage = null
    imgs.clear()
    current = -1
  }

  viewport.addEventListener('click', onClick)

  const layout: Layout = {
    render(nextPages, nextSettings) {
      teardown()
      pages = nextPages
      settings = nextSettings
      stage = doc.createElement('div')
      stage.className = 'cf-single'
      viewport.append(stage)
      show(0)
    },
    update(nextSettings) {
      settings = nextSettings
    },
    goTo(index) {
      show(index)
    },
    next() {
      if (current < pages.length - 1) show(current + 1)
    },
    prev() {
      if (current > 0) show(current - 1)
    },
    currentPage() {
      return current < 0 ? [] : [current]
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
