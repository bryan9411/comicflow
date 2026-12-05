/**
 * 雙頁並排的配對演算法（純函式）。
 *
 * 依序把頁面兩兩配成一組；「跨頁寬圖自動偵測」開啟時，寬圖單獨成一組並置中，
 * 寬圖之後重新開始配對。「雙頁空白頁對齊補償」在最前面插入一個空白佔位頁，
 * 讓第一個寬圖之前的頁面左右互換。
 *
 * 閱讀方向不影響配對，只影響版面左右順序（由雙頁版面處理）。
 */

export interface SpreadPage {
  index: number
  width?: number
  height?: number
}

export interface PairOptions {
  /** 跨頁寬圖自動偵測：寬圖單獨成一組。關閉時寬圖也參與一般配對。 */
  wideDetect: boolean
  /** 雙頁空白頁對齊補償：在最前面插入一個空白佔位頁。 */
  blankOffset: boolean
}

export type Spread =
  /** `first` 為閱讀順序在前的頁；空白補償的佔位頁只會出現在第一組的 `first`。 */
  | { kind: 'pair'; first: number | 'blank'; second: number }
  | { kind: 'single'; index: number }
  | { kind: 'wide'; index: number }

/** 寬高比達到此值視為跨頁寬圖。 */
export const WIDE_RATIO = 1.1

/** 是否為跨頁寬圖；尺寸未知視為非寬圖。 */
export function isWidePage(page: SpreadPage): boolean {
  const { width, height } = page
  if (!width || !height || width <= 0 || height <= 0) return false
  return width / height >= WIDE_RATIO
}

export function pairPages(pages: readonly SpreadPage[], opts: PairOptions): Spread[] {
  const spreads: Spread[] = []
  let pending: number | 'blank' | null = opts.blankOffset ? 'blank' : null

  /** 輸出落單的前一頁；只有空白頁落單時直接捨棄（單獨顯示空白沒有意義）。 */
  const flush = () => {
    if (typeof pending === 'number') spreads.push({ kind: 'single', index: pending })
    pending = null
  }

  for (const page of pages) {
    if (opts.wideDetect && isWidePage(page)) {
      flush()
      spreads.push({ kind: 'wide', index: page.index })
      continue
    }
    if (pending === null) {
      pending = page.index
    } else {
      spreads.push({ kind: 'pair', first: pending, second: page.index })
      pending = null
    }
  }
  flush()
  return spreads
}

/** 一組中實際存在的頁索引（不含空白佔位），依閱讀順序。 */
export function spreadPages(spread: Spread): number[] {
  if (spread.kind !== 'pair') return [spread.index]
  return [spread.first, spread.second].filter((p): p is number => p !== 'blank')
}

/**
 * 找出包含指定頁的那一組，供切換模式或重新配對時保留位置。
 * 找不到時回傳最後一組開頭不超過該頁的組（頁索引不連續時），`spreads` 為空時回傳 -1。
 */
export function spreadIndexOfPage(spreads: readonly Spread[], pageIndex: number): number {
  if (spreads.length === 0) return -1
  let fallback = 0
  for (let i = 0; i < spreads.length; i++) {
    const pages = spreadPages(spreads[i]!)
    if (pages.includes(pageIndex)) return i
    if (pages.length > 0 && Math.min(...pages) <= pageIndex) fallback = i
  }
  return fallback
}
