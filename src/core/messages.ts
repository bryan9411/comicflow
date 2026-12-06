import { browser, type Browser } from 'wxt/browser'
import type { NextChapterStatus } from '@/src/preload/next-chapter'
import type { ChapterSource } from './types'

/** Popup 送給內容腳本的訊息。 */
export type ReaderRequest =
  | { type: 'GET_STATUS' }
  | { type: 'ENTER_READER' }
  | { type: 'EXIT_READER' }
  /** 指給我看 */
  | { type: 'START_PICKER' }
  | { type: 'FORCE_CAPTURE' }
  /** 跳轉到下一話（Popup 的「秒開跳轉」）。 */
  | { type: 'GO_NEXT_CHAPTER' }

export type ReaderMessageType = ReaderRequest['type']

/** 目前頁面的偵測狀態；`pending` 表示偵測尚未完成。 */
export type DetectState = ChapterSource | 'canvas' | 'none' | 'pending'

export interface StatusResponse {
  injected: true
  /** 是否在純淨沉浸模式中 */
  active: boolean
  detect: DetectState
  adapterName?: string
  title?: string
  chapterLabel?: string
  pageCount?: number
  currentPage?: number
  /** 下一話網址與預取狀態；沒有下一話時省略。 */
  nextChapter?: NextChapterStatus
}

export interface ActionResponse {
  ok: boolean
  reason?: string
}

export interface ResponseMap {
  GET_STATUS: StatusResponse
  ENTER_READER: ActionResponse
  EXIT_READER: ActionResponse
  START_PICKER: ActionResponse
  FORCE_CAPTURE: ActionResponse
  GO_NEXT_CHAPTER: ActionResponse
}

/** 分頁中沒有內容腳本（尚未注入或無法注入）。 */
export interface NotInjectedResponse {
  injected: false
}

export const NOT_IMPLEMENTED: ActionResponse = Object.freeze({
  ok: false,
  reason: 'not-implemented',
})

const MESSAGE_TYPES: readonly ReaderMessageType[] = [
  'GET_STATUS',
  'ENTER_READER',
  'EXIT_READER',
  'START_PICKER',
  'FORCE_CAPTURE',
  'GO_NEXT_CHAPTER',
]

export function isReaderRequest(value: unknown): value is ReaderRequest {
  return (
    typeof value === 'object' &&
    value !== null &&
    (MESSAGE_TYPES as readonly unknown[]).includes((value as { type?: unknown }).type)
  )
}

/** Chrome 在分頁沒有接收端，或接收端沒有回應時丟出的錯誤。 */
function isNoReceiverError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return /Receiving end does not exist|message port closed/i.test(message)
}

/** 送訊息給分頁的內容腳本；找不到接收端時回傳 `{ injected: false }` 而不是丟錯。 */
export async function sendToTab<T extends ReaderMessageType>(
  tabId: number,
  msg: Extract<ReaderRequest, { type: T }>,
): Promise<ResponseMap[T] | NotInjectedResponse> {
  try {
    const response = (await browser.tabs.sendMessage(tabId, msg)) as ResponseMap[T] | undefined
    return response ?? { injected: false }
  } catch (error) {
    if (isNoReceiverError(error)) return { injected: false }
    throw error
  }
}

type Handler<T extends ReaderMessageType> = (
  msg: Extract<ReaderRequest, { type: T }>,
) => ResponseMap[T] | Promise<ResponseMap[T]>

/** 每個內容腳本都必須回答 `GET_STATUS`；其他訊息可以之後再接上。 */
export type ReaderHandlers = { GET_STATUS: Handler<'GET_STATUS'> } & {
  [K in Exclude<ReaderMessageType, 'GET_STATUS'>]?: Handler<K>
}

/**
 * 內容腳本端註冊訊息處理；未實作的訊息回 `{ ok: false, reason: 'not-implemented' }`，
 * 不屬於 ComicFlow 的訊息不處理。回傳取消註冊函式。
 */
export function onMessage(handlers: ReaderHandlers): () => void {
  const listener = (
    msg: unknown,
    _sender: Browser.runtime.MessageSender,
    sendResponse: (response: unknown) => void,
  ): true | undefined => {
    if (!isReaderRequest(msg)) return undefined
    const handler = handlers[msg.type] as
      ((m: ReaderRequest) => unknown | Promise<unknown>) | undefined
    if (!handler) {
      sendResponse(NOT_IMPLEMENTED)
      return true
    }
    Promise.resolve()
      .then(() => handler(msg))
      .then(sendResponse, (error: unknown) => {
        console.error('[ComicFlow] message handler failed', msg.type, error)
        sendResponse({ ok: false, reason: 'error' } satisfies ActionResponse)
      })
    // 回傳 true 表示由這個監聽器回應，並讓 Chrome 保留回應通道等非同步處理完成。
    return true
  }
  browser.runtime.onMessage.addListener(listener)
  return () => browser.runtime.onMessage.removeListener(listener)
}

/**
 * 內容腳本送給背景腳本的訊息。
 * `CHAPTER_SWITCH`：即將以 `location.assign(url)` 換話，未記住的網站由背景腳本在新頁面載入完成時重新注入。
 */
export type BackgroundRequest = { type: 'CHAPTER_SWITCH'; url: string }

export interface BackgroundResponseMap {
  /** `reinject`：背景腳本是否會在新頁面重新注入（已記住的網站由註冊的內容腳本自行進入）。 */
  CHAPTER_SWITCH: { reinject: boolean }
}

export function isBackgroundRequest(value: unknown): value is BackgroundRequest {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { type?: unknown }).type === 'CHAPTER_SWITCH' &&
    typeof (value as { url?: unknown }).url === 'string'
  )
}

/** 送訊息給背景腳本；沒有接收端時回傳 `undefined` 而不是丟錯。 */
export async function sendToBackground<T extends BackgroundRequest['type']>(
  msg: Extract<BackgroundRequest, { type: T }>,
): Promise<BackgroundResponseMap[T] | undefined> {
  try {
    return (await browser.runtime.sendMessage(msg)) as BackgroundResponseMap[T] | undefined
  } catch (error) {
    if (isNoReceiverError(error)) return undefined
    throw error
  }
}
