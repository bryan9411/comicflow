/**
 * 翻頁與捲動快捷鍵的對應（純函式，不碰 DOM）。
 *
 * | 按鍵            | 條漫                     | 單頁／雙頁（LTR） | 單頁／雙頁（RTL） |
 * |-----------------|--------------------------|-------------------|-------------------|
 * | `→` / `D`       | 下一頁（捲到下一頁頂端） | 下一頁            | 上一頁            |
 * | `←` / `A`       | 上一頁                   | 上一頁            | 下一頁            |
 * | `↓` / `S`       | 捲動 15% 視窗高          | 下一頁            | 下一頁            |
 * | `↑` / `W`       | 捲動 -15% 視窗高         | 上一頁            | 上一頁            |
 * | `Space`         | 平滑捲動 85% 視窗高      | 下一頁            | 下一頁            |
 * | `Shift+Space`   | 平滑捲動 -85%            | 上一頁            | 上一頁            |
 */

import type { Direction, ReaderMode } from '@/src/core/types'
import { STRIP_STEP_RATIO } from './layouts/strip'

export type NavAction = 'next' | 'prev' | 'scrollDown' | 'scrollUp' | 'pageDown' | 'pageUp'

export interface NavContext {
  mode: ReaderMode
  direction: Direction
  /** 是否按著 Shift（只影響空白鍵）。 */
  shift?: boolean
}

/** 在最後一頁按「下一頁」時，於 `.cf-viewport` 發出的事件（5-2 接上換話）。 */
export const CHAPTER_END_EVENT = 'chapterend'

/** `↓`／`↑` 每次捲動的視窗高度比例。 */
export const LINE_SCROLL_RATIO = 0.15
/** 空白鍵每次捲動的視窗高度比例，與條漫的 `next()`／`prev()` 一致。 */
export const PAGE_SCROLL_RATIO = STRIP_STEP_RATIO

/** 所有翻頁與捲動快捷鍵的 `event.key`（字母含大小寫：Caps Lock 或 Shift 時為大寫）。 */
export const NAVIGATION_KEYS: readonly string[] = [
  'ArrowRight',
  'ArrowLeft',
  'ArrowDown',
  'ArrowUp',
  'd',
  'D',
  'a',
  'A',
  's',
  'S',
  'w',
  'W',
  ' ',
]

type Key = 'right' | 'left' | 'down' | 'up' | 'space'

function normalizeKey(key: string): Key | null {
  switch (key) {
    case 'ArrowRight':
    case 'd':
    case 'D':
      return 'right'
    case 'ArrowLeft':
    case 'a':
    case 'A':
      return 'left'
    case 'ArrowDown':
    case 's':
    case 'S':
      return 'down'
    case 'ArrowUp':
    case 'w':
    case 'W':
      return 'up'
    case ' ':
      return 'space'
    default:
      return null
  }
}

/** 依閱讀模式與方向，把 `event.key` 轉成動作；不是快捷鍵時回傳 null。 */
export function resolveAction(
  key: string,
  { mode, direction, shift = false }: NavContext,
): NavAction | null {
  const k = normalizeKey(key)
  if (!k) return null

  if (mode === 'strip') {
    switch (k) {
      case 'right':
        return 'next'
      case 'left':
        return 'prev'
      case 'down':
        return 'scrollDown'
      case 'up':
        return 'scrollUp'
      case 'space':
        return shift ? 'pageUp' : 'pageDown'
    }
  }

  switch (k) {
    case 'right':
      return direction === 'rtl' ? 'prev' : 'next'
    case 'left':
      return direction === 'rtl' ? 'next' : 'prev'
    case 'down':
      return 'next'
    case 'up':
      return 'prev'
    case 'space':
      return shift ? 'prev' : 'next'
  }
}

/** 捲動動作的位移（px，正值往下）；翻頁動作回傳 0。 */
export function scrollDelta(action: NavAction, viewportHeight: number): number {
  switch (action) {
    case 'scrollDown':
      return Math.round(viewportHeight * LINE_SCROLL_RATIO)
    case 'scrollUp':
      return -Math.round(viewportHeight * LINE_SCROLL_RATIO)
    case 'pageDown':
      return Math.round(viewportHeight * PAGE_SCROLL_RATIO)
    case 'pageUp':
      return -Math.round(viewportHeight * PAGE_SCROLL_RATIO)
    default:
      return 0
  }
}

/** 目前可見頁是否已包含本話最後一頁。 */
export function isLastPage(current: readonly number[], total: number): boolean {
  return total > 0 && current.includes(total - 1)
}
