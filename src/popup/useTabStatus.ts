import { useCallback, useEffect, useState } from 'preact/hooks'
import { browser } from 'wxt/browser'
import { injectReader } from '@/src/core/inject'
import { sendToTab, type StatusResponse } from '@/src/core/messages'
import { siteOriginOf } from '@/src/core/permissions'
import {
  clearRule,
  forgetSiteWithPermission,
  getRule,
  readRemembered,
  rememberSiteWithPermission,
  type RememberResult,
} from '@/src/core/site-registry'

/** `restricted`：此頁面不允許擴充套件注入；`failed`：注入或通訊失敗。 */
export type TabError = 'restricted' | 'failed'

export type SiteError = NonNullable<RememberResult['error']>

/** 「記住此網站」的狀態，一律與實際網站權限一致。 */
export interface SiteState {
  remembered: boolean
  /** 讀取紀錄或權限操作進行中。 */
  busy: boolean
  error: SiteError | null
  /** 剛取消記住、且此網站有「指給我看」的規則：詢問是否一併清除。 */
  askClearRule: boolean
  /** 此網站有「指給我看」的自訂規則。 */
  hasRule: boolean
}

const INITIAL_SITE: SiteState = {
  remembered: false,
  busy: true,
  error: null,
  askClearRule: false,
  hasRule: false,
}

export interface TabState {
  tabId: number | null
  origin: string | null
  status: StatusResponse | null
  loading: boolean
  error: TabError | null
}

const INITIAL: TabState = { tabId: null, origin: null, status: null, loading: true, error: null }

/**
 * 開啟 Popup 即啟動：先問內容腳本狀態，沒有內容腳本就注入後再問一次；
 * 已注入但不在沉浸模式時進入（點擊擴充圖示一律進入閱讀器）。
 */
async function startReader(): Promise<TabState> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true })
  const tabId = tab?.id ?? null
  const origin = siteOriginOf(tab?.url)
  const done = (rest: Pick<TabState, 'status' | 'error'>): TabState => ({
    tabId,
    origin,
    loading: false,
    ...rest,
  })
  if (tabId === null || !origin) return done({ status: null, error: 'restricted' })

  let response = await sendToTab(tabId, { type: 'GET_STATUS' })
  if (!response.injected) {
    const injected = await injectReader(tabId)
    if (!injected.ok) {
      return done({
        status: null,
        error: injected.reason === 'restricted' ? 'restricted' : 'failed',
      })
    }
    response = await sendToTab(tabId, { type: 'GET_STATUS' })
    if (!response.injected) return done({ status: null, error: 'failed' })
  }

  let status = response
  if (!status.active && status.detect !== 'none') {
    const entered = await sendToTab(tabId, { type: 'ENTER_READER' })
    if ('ok' in entered && entered.ok) status = { ...status, active: true }
  }
  return done({ status, error: null })
}

export function useTabStatus() {
  const [state, setState] = useState<TabState>(INITIAL)
  const [site, setSite] = useState<SiteState>(INITIAL_SITE)

  useEffect(() => {
    let cancelled = false
    startReader()
      .catch((error: unknown): TabState => {
        console.error('[ComicFlow] 啟動閱讀器失敗', error)
        return { ...INITIAL, loading: false, error: 'failed' }
      })
      .then(async (next) => {
        if (cancelled) return
        setState(next)
        if (!next.origin || next.error) return
        const [remembered, rule] = await Promise.all([
          readRemembered(next.origin),
          getRule(next.origin),
        ])
        if (cancelled) return
        setSite({ ...INITIAL_SITE, remembered, busy: false, hasRule: Boolean(rule) })
      })
      .catch((error: unknown) => console.error('[ComicFlow] 讀取網站紀錄失敗', error))
    return () => {
      cancelled = true
    }
  }, [])

  /** 純淨沉浸模式開關：目前分頁的進出狀態。 */
  const setActive = useCallback(
    (active: boolean) => {
      const { tabId, status } = state
      if (tabId === null || !status) return
      setState((s) => (s.status ? { ...s, status: { ...s.status, active } } : s))
      const revert = () =>
        setState((s) => (s.status ? { ...s, status: { ...s.status, active: !active } } : s))
      sendToTab(tabId, { type: active ? 'ENTER_READER' : 'EXIT_READER' }).then(
        (result) => {
          if (!('ok' in result) || !result.ok) revert()
        },
        (error: unknown) => {
          console.error('[ComicFlow] 切換純淨沉浸模式失敗', error)
          revert()
        },
      )
    },
    [state],
  )

  /**
   * 單站記憶開關。必須在點擊事件中同步呼叫（權限請求需要使用者手勢）。
   * 紀錄寫入後由背景腳本監聽 storage／permissions 變化執行 syncContentScripts，
   * 不在 Popup 內直接註冊，以免與背景的同步佇列重複註冊同一個 id。
   */
  const setRemembered = useCallback(
    (remember: boolean) => {
      const { origin } = state
      if (!origin || site.busy) return
      const pending = remember
        ? rememberSiteWithPermission(origin)
        : forgetSiteWithPermission(origin)
      setSite((s) => ({ ...s, remembered: remember, busy: true, error: null, askClearRule: false }))
      pending
        .then(async ({ remembered, error }) => {
          const hasRule = Boolean(await getRule(origin))
          const askClearRule = !remember && !remembered && hasRule
          setSite({ remembered, busy: false, error: error ?? null, askClearRule, hasRule })
        })
        .catch(async (error: unknown) => {
          console.error('[ComicFlow] 更新記住此網站失敗', error)
          const remembered = await readRemembered(origin).catch(() => !remember)
          setSite((s) => ({
            ...s,
            remembered,
            busy: false,
            error: remember ? 'denied' : 'remove-failed',
            askClearRule: false,
          }))
        })
    },
    [state, site.busy],
  )

  /** 清除此網站的自訂規則；目前閱讀器的結果不變，重新整理後才改用其他偵測方式。 */
  const clearSiteRule = useCallback(async () => {
    const { origin } = state
    if (!origin) return
    try {
      await clearRule(origin)
      setSite((s) => ({ ...s, hasRule: false }))
    } catch (error) {
      console.error('[ComicFlow] 清除自訂規則失敗', error)
      throw error
    }
  }, [state])

  /** 回答「同時清除指給我看的規則？」。 */
  const answerClearRule = useCallback(
    (clear: boolean) => {
      const { origin } = state
      setSite((s) => ({ ...s, askClearRule: false }))
      if (!clear || !origin) return
      clearSiteRule().catch(() => {})
    },
    [state, clearSiteRule],
  )

  return { ...state, setActive, site, setRemembered, answerClearRule, clearSiteRule }
}
