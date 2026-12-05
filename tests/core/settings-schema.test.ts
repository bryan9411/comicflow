import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SETTINGS,
  STRIP_WIDTH_RANGE,
  clampToRange,
  normalizeSettings,
} from '@/src/core/settings-schema'

describe('normalizeSettings', () => {
  it('空物件回傳全部預設值', () => {
    expect(normalizeSettings({})).toEqual(DEFAULT_SETTINGS)
  })

  it('非物件（undefined、null、陣列、字串）回傳全部預設值', () => {
    for (const raw of [undefined, null, [], 'strip', 42]) {
      expect(normalizeSettings(raw)).toEqual(DEFAULT_SETTINGS)
    }
  })

  it('預設值符合規格', () => {
    expect(DEFAULT_SETTINGS).toEqual({
      mode: 'strip',
      direction: 'rtl',
      autoEnter: true,
      darkBackground: true,
      unifyWidth: true,
      stripWidth: 760,
      wideDetect: true,
      blankOffset: false,
      preloadCount: 2,
      hudAutoHide: true,
    })
  })

  it('保留合法值', () => {
    const raw = {
      mode: 'spread',
      direction: 'ltr',
      autoEnter: false,
      darkBackground: false,
      unifyWidth: false,
      stripWidth: 1000,
      wideDetect: false,
      blankOffset: true,
      preloadCount: 3,
      hudAutoHide: false,
    }
    expect(normalizeSettings(raw)).toEqual(raw)
  })

  it('數值超出範圍時夾回範圍內', () => {
    expect(normalizeSettings({ stripWidth: 5000 }).stripWidth).toBe(1400)
    expect(normalizeSettings({ stripWidth: 100 }).stripWidth).toBe(480)
    expect(normalizeSettings({ preloadCount: 9 }).preloadCount).toBe(3)
    expect(normalizeSettings({ preloadCount: 0 }).preloadCount).toBe(1)
  })

  it('數值四捨五入到步進', () => {
    expect(normalizeSettings({ stripWidth: 771 }).stripWidth).toBe(780)
    expect(normalizeSettings({ stripWidth: 769 }).stripWidth).toBe(760)
    expect(normalizeSettings({ preloadCount: 2.4 }).preloadCount).toBe(2)
  })

  it('型別錯誤或非有限數字改回預設值', () => {
    const s = normalizeSettings({
      mode: 'foo',
      direction: 1,
      autoEnter: 'yes',
      stripWidth: '900',
      preloadCount: Number.NaN,
    })
    expect(s.mode).toBe('strip')
    expect(s.direction).toBe('rtl')
    expect(s.autoEnter).toBe(true)
    expect(s.stripWidth).toBe(760)
    expect(s.preloadCount).toBe(2)
    expect(normalizeSettings({ stripWidth: Infinity }).stripWidth).toBe(760)
  })

  it('丟棄未知欄位、缺漏欄位補預設', () => {
    const s = normalizeSettings({ mode: 'single', extra: 'x' })
    expect(s).toEqual({ ...DEFAULT_SETTINGS, mode: 'single' })
    expect(s).not.toHaveProperty('extra')
  })
})

describe('clampToRange', () => {
  it('結果一定落在步進上且不超過上限', () => {
    for (let v = 400; v <= 1500; v += 7) {
      const out = clampToRange(v, STRIP_WIDTH_RANGE)
      expect(out).toBeGreaterThanOrEqual(480)
      expect(out).toBeLessThanOrEqual(1400)
      expect((out - 480) % 20).toBe(0)
    }
  })
})
