import type { Direction, ReaderMode } from './types'

/** 全域閱讀設定（第一版所有排版設定都是全域）。 */
export interface Settings {
  /** 條漫模式／單頁模式／雙頁並排 */
  mode: ReaderMode
  /** 日漫右開 (RTL)／左開 (LTR) */
  direction: Direction
  /**
   * 已記住的網站載入後自動進入純淨沉浸模式。
   * Popup 上的「純淨沉浸模式」開關是目前分頁的進出狀態，不是這個設定。
   */
  autoEnter: boolean
  /** 閱讀背景 `#121215`；關閉時為 `#FFFFFF` */
  darkBackground: boolean
  /** 統一圖片寬度與無縫拼接 */
  unifyWidth: boolean
  /** 條漫模式置中閱讀寬度（px） */
  stripWidth: number
  /** 跨頁寬圖自動偵測 */
  wideDetect: boolean
  /** 雙頁空白頁對齊補償 */
  blankOffset: boolean
  /** 預載頁數 */
  preloadCount: number
  /** HUD 自動淡出 */
  hudAutoHide: boolean
}

export const READER_MODES: readonly ReaderMode[] = ['strip', 'single', 'spread']
export const DIRECTIONS: readonly Direction[] = ['rtl', 'ltr']

export interface NumberRange {
  min: number
  max: number
  step: number
}

export const STRIP_WIDTH_RANGE: NumberRange = { min: 480, max: 1400, step: 20 }
export const PRELOAD_COUNT_RANGE: NumberRange = { min: 1, max: 3, step: 1 }

export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({
  mode: 'strip',
  direction: 'ltr',
  autoEnter: true,
  darkBackground: true,
  unifyWidth: true,
  stripWidth: 760,
  wideDetect: true,
  blankOffset: false,
  preloadCount: 2,
  hudAutoHide: true,
})

/** 夾回範圍內，並四捨五入到最接近的步進（以 min 為起點）。 */
export function clampToRange(value: number, { min, max, step }: NumberRange): number {
  const clamped = Math.min(max, Math.max(min, value))
  return Math.min(max, min + Math.round((clamped - min) / step) * step)
}

function pickEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback
}

function pickBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

function pickNumber(value: unknown, range: NumberRange, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? clampToRange(value, range) : fallback
}

/**
 * 把儲存區讀到的任意值整理成完整的設定：
 * 缺漏欄位補預設值、型別錯誤改回預設值、數值夾回範圍並對齊步進；未知欄位丟棄。
 */
export function normalizeSettings(raw: unknown): Settings {
  const r: Record<string, unknown> =
    typeof raw === 'object' && raw !== null && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {}
  const d = DEFAULT_SETTINGS
  return {
    mode: pickEnum(r.mode, READER_MODES, d.mode),
    direction: pickEnum(r.direction, DIRECTIONS, d.direction),
    autoEnter: pickBoolean(r.autoEnter, d.autoEnter),
    darkBackground: pickBoolean(r.darkBackground, d.darkBackground),
    unifyWidth: pickBoolean(r.unifyWidth, d.unifyWidth),
    stripWidth: pickNumber(r.stripWidth, STRIP_WIDTH_RANGE, d.stripWidth),
    wideDetect: pickBoolean(r.wideDetect, d.wideDetect),
    blankOffset: pickBoolean(r.blankOffset, d.blankOffset),
    preloadCount: pickNumber(r.preloadCount, PRELOAD_COUNT_RANGE, d.preloadCount),
    hudAutoHide: pickBoolean(r.hudAutoHide, d.hudAutoHide),
  }
}
