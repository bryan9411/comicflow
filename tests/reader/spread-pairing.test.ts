import { describe, expect, it } from 'vitest'
import {
  isWidePage,
  pairPages,
  spreadIndexOfPage,
  spreadPages,
  type PairOptions,
  type Spread,
  type SpreadPage,
} from '@/src/reader/spread-pairing'

const TALL = { width: 800, height: 1200 }
const WIDE = { width: 1600, height: 1200 }
const ON: PairOptions = { wideDetect: true, blankOffset: false }

/** 建立 n 頁直式頁面；`wide` 列出的索引為寬圖。 */
function pages(n: number, wide: number[] = []): SpreadPage[] {
  return Array.from({ length: n }, (_, index) => ({
    index,
    ...(wide.includes(index) ? WIDE : TALL),
  }))
}

const pair = (first: number | 'blank', second: number): Spread => ({ kind: 'pair', first, second })
const single = (index: number): Spread => ({ kind: 'single', index })
const wide = (index: number): Spread => ({ kind: 'wide', index })

describe('isWidePage', () => {
  it('寬高比達 1.1 視為寬圖', () => {
    expect(isWidePage({ index: 0, width: 1100, height: 1000 })).toBe(true)
    expect(isWidePage({ index: 0, width: 1099, height: 1000 })).toBe(false)
  })

  it('尺寸未知或無效視為非寬圖', () => {
    expect(isWidePage({ index: 0 })).toBe(false)
    expect(isWidePage({ index: 0, width: 1600 })).toBe(false)
    expect(isWidePage({ index: 0, width: 1600, height: 0 })).toBe(false)
  })
})

describe('pairPages', () => {
  it('偶數頁兩兩配對', () => {
    expect(pairPages(pages(4), ON)).toEqual([pair(0, 1), pair(2, 3)])
  })

  it('奇數頁最後一頁落單輸出 single', () => {
    expect(pairPages(pages(5), ON)).toEqual([pair(0, 1), pair(2, 3), single(4)])
  })

  it('沒有頁面時回傳空陣列', () => {
    expect(pairPages([], ON)).toEqual([])
    expect(pairPages([], { wideDetect: true, blankOffset: true })).toEqual([])
  })

  it('第 1 頁是寬圖：單獨置中，之後從第 2 頁開始配對', () => {
    expect(pairPages(pages(5, [0]), ON)).toEqual([wide(0), pair(1, 2), pair(3, 4)])
  })

  it('中間有寬圖：落單的前一頁輸出 single，寬圖之後重新配對', () => {
    expect(pairPages(pages(7, [3]), ON)).toEqual([
      pair(0, 1),
      single(2),
      wide(3),
      pair(4, 5),
      single(6),
    ])
  })

  it('寬圖前剛好配完一組時不會多出 single', () => {
    expect(pairPages(pages(5, [2]), ON)).toEqual([pair(0, 1), wide(2), pair(3, 4)])
  })

  it('連續兩張寬圖各自單獨置中', () => {
    expect(pairPages(pages(6, [2, 3]), ON)).toEqual([pair(0, 1), wide(2), wide(3), pair(4, 5)])
  })

  it('最後一頁是寬圖', () => {
    expect(pairPages(pages(4, [3]), ON)).toEqual([pair(0, 1), single(2), wide(3)])
  })

  describe('blankOffset', () => {
    const BLANK: PairOptions = { wideDetect: true, blankOffset: true }

    it('開啟時第 1 組為空白頁＋第 1 頁，後面的配對整體位移', () => {
      expect(pairPages(pages(4), BLANK)).toEqual([pair('blank', 0), pair(1, 2), single(3)])
    })

    it('只影響第一個寬圖之前的頁面，寬圖之後照常配對', () => {
      expect(pairPages(pages(7, [3]), BLANK)).toEqual([
        pair('blank', 0),
        pair(1, 2),
        wide(3),
        pair(4, 5),
        single(6),
      ])
    })

    it('第 1 頁就是寬圖時捨棄空白頁', () => {
      expect(pairPages(pages(3, [0]), BLANK)).toEqual([wide(0), pair(1, 2)])
    })

    it('只有一頁時配成空白頁＋第 1 頁', () => {
      expect(pairPages(pages(1), BLANK)).toEqual([pair('blank', 0)])
    })

    it('關閉時不插入空白頁', () => {
      expect(pairPages(pages(3), ON)).toEqual([pair(0, 1), single(2)])
    })
  })

  it('wideDetect 關閉時寬圖也參與一般配對', () => {
    const off: PairOptions = { wideDetect: false, blankOffset: false }
    expect(pairPages(pages(5, [0, 3]), off)).toEqual([pair(0, 1), pair(2, 3), single(4)])
  })

  it('尺寸未知的頁面視為直式頁參與配對', () => {
    const unknown: SpreadPage[] = [{ index: 0 }, { index: 1 }, { index: 2, ...WIDE }, { index: 3 }]
    expect(pairPages(unknown, ON)).toEqual([pair(0, 1), wide(2), single(3)])
  })

  it('使用頁面自己的 index，而非陣列位置', () => {
    const offset: SpreadPage[] = [10, 11, 12].map((index) => ({ index, ...TALL }))
    expect(pairPages(offset, ON)).toEqual([pair(10, 11), single(12)])
  })
})

describe('spreadPages', () => {
  it('回傳該組實際存在的頁索引，不含空白佔位', () => {
    expect(spreadPages(pair(2, 3))).toEqual([2, 3])
    expect(spreadPages(pair('blank', 0))).toEqual([0])
    expect(spreadPages(single(4))).toEqual([4])
    expect(spreadPages(wide(5))).toEqual([5])
  })
})

describe('spreadIndexOfPage', () => {
  const spreads = pairPages(pages(7, [3]), { wideDetect: true, blankOffset: true })
  // [blank+0, 1+2, wide 3, 4+5, single 6]

  it('找出包含該頁的組', () => {
    expect(spreadIndexOfPage(spreads, 0)).toBe(0)
    expect(spreadIndexOfPage(spreads, 1)).toBe(1)
    expect(spreadIndexOfPage(spreads, 2)).toBe(1)
    expect(spreadIndexOfPage(spreads, 3)).toBe(2)
    expect(spreadIndexOfPage(spreads, 5)).toBe(3)
    expect(spreadIndexOfPage(spreads, 6)).toBe(4)
  })

  it('找不到時回傳開頭不超過該頁的最後一組', () => {
    expect(spreadIndexOfPage(spreads, 99)).toBe(4)
    expect(spreadIndexOfPage(spreads, -1)).toBe(0)
  })

  it('沒有任何組時回傳 -1', () => {
    expect(spreadIndexOfPage([], 0)).toBe(-1)
  })
})
