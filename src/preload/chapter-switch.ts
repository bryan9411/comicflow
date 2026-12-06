/**
 * 實際網址換話（見 docs/design/001 第 1、3 節）。
 *
 * 換話一律用 `location.assign(下一話)` 實際跳轉，原站才會記下閱讀紀錄；
 * 不用 `history.pushState`，也不在同一頁塞入下一話內容。跳轉前：
 * 1. 在頁面 `sessionStorage` 寫入 `comicflow:resume`（模式、來源網址、時間）；
 *    新頁面的內容腳本讀到 60 秒內的標記時略過「自動進入」設定，直接進入閱讀器。
 * 2. 送 `CHAPTER_SWITCH` 給背景腳本，讓它在未記住的網站重新注入；
 *    最多等 300 ms，逾時、沒有接收端或失敗都照樣跳轉。
 */

import { sendToBackground, type ActionResponse } from '@/src/core/messages'
import type { ReaderMode } from '@/src/core/types'

export const RESUME_KEY = 'comicflow:resume'
/** 換話標記的有效時間（ms）；超過就當作一般載入。 */
export const RESUME_TTL = 60_000
/** 等背景腳本回應 `CHAPTER_SWITCH` 的上限（ms）。 */
export const SWITCH_NOTIFY_TIMEOUT = 300

export interface ResumeMarker {
  /** 換話前的閱讀模式；不在閱讀版面中（未進入、Canvas 降級）時省略。 */
  mode?: ReaderMode
  /** 換話前的網址。 */
  from: string
  /** 寫入時間（`Date.now()`）。 */
  at: number
}

const MODES: readonly unknown[] = ['strip', 'single', 'spread'] satisfies ReaderMode[]

function isResumeMarker(value: unknown): value is ResumeMarker {
  if (typeof value !== 'object' || value === null) return false
  const { mode, from, at } = value as Record<string, unknown>
  return (
    typeof from === 'string' &&
    typeof at === 'number' &&
    Number.isFinite(at) &&
    (mode === undefined || MODES.includes(mode))
  )
}

/**
 * 讀出並清除換話標記。不存在、格式不符或超過 60 秒時回傳 null（標記一樣清除）。
 * `sessionStorage` 無法使用（網站停用儲存空間等）時視為沒有標記。
 */
export function takeResume(storage: Storage | null, now: number = Date.now()): ResumeMarker | null {
  if (!storage) return null
  let raw: string | null
  try {
    raw = storage.getItem(RESUME_KEY)
    if (raw !== null) storage.removeItem(RESUME_KEY)
  } catch {
    return null
  }
  if (raw === null) return null
  let marker: unknown
  try {
    marker = JSON.parse(raw)
  } catch {
    return null
  }
  if (!isResumeMarker(marker)) return null
  const age = now - marker.at
  return age >= 0 && age <= RESUME_TTL ? marker : null
}

export interface ChapterSwitchOptions {
  /** 目前的閱讀模式，寫進換話標記。 */
  mode?: ReaderMode
  /** 目前頁網址；預設為 `location.href`。 */
  from?: string
  /** 預設為頁面的 `sessionStorage`。 */
  storage?: Storage | null
  /** 通知背景腳本即將換話；預設送 `CHAPTER_SWITCH`。 */
  notify?: (url: string) => Promise<unknown>
  /** 實際跳轉；預設為 `location.assign`。 */
  assign?: (url: string) => void
  now?: () => number
  timeout?: number
}

function defaultStorage(): Storage | null {
  try {
    return globalThis.sessionStorage ?? null
  } catch {
    return null
  }
}

/** 等 `promise` 完成或逾時，兩者都不丟錯。 */
async function settleWithin(promise: Promise<unknown>, timeout: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined
  await Promise.race([
    promise.then(
      () => {},
      (error: unknown) => console.warn('[ComicFlow] 通知背景腳本換話失敗', error),
    ),
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, timeout)
    }),
  ])
  clearTimeout(timer)
}

/** 換話：寫入標記 → 通知背景腳本（最多等 300 ms）→ `location.assign(nextUrl)`。 */
export async function goToNextChapter(
  nextUrl: string | undefined,
  {
    mode,
    from = globalThis.location?.href ?? '',
    storage = defaultStorage(),
    notify = (url) => sendToBackground({ type: 'CHAPTER_SWITCH', url }),
    assign = (url) => globalThis.location.assign(url),
    now = Date.now,
    timeout = SWITCH_NOTIFY_TIMEOUT,
  }: ChapterSwitchOptions = {},
): Promise<ActionResponse> {
  if (!nextUrl) return { ok: false, reason: 'no-next-chapter' }

  const marker: ResumeMarker = { ...(mode && { mode }), from, at: now() }
  try {
    storage?.setItem(RESUME_KEY, JSON.stringify(marker))
  } catch (error) {
    // 寫不進標記只影響換話後是否自動進入，照樣跳轉
    console.warn('[ComicFlow] 無法寫入換話標記', error)
  }

  let notified: Promise<unknown>
  try {
    notified = notify(nextUrl)
  } catch (error) {
    notified = Promise.reject(error)
  }
  await settleWithin(notified, timeout)

  assign(nextUrl)
  return { ok: true }
}
