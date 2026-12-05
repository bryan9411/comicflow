import { useCallback, useEffect, useState } from 'preact/hooks'
import { browser } from 'wxt/browser'
import { injectReader } from '@/src/core/inject'
import { sendToTab, type StatusResponse } from '@/src/core/messages'
import {
  hasSitePermission,
  removeSitePermission,
  requestSitePermission,
  siteOriginOf,
} from '@/src/core/permissions'
import { forgetSite, getSite, rememberSite } from '@/src/core/site-registry'

/** `restricted`：此頁面不允許擴充套件注入；`failed`：注入或通訊失敗。 */
export type TabError = 'restricted' | 'failed'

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

/**
 * 1-2-01 的記住此網站流程（4-1-03 改寫為 SiteCard）。
 * `permissions.request` 必須在任何 await 之前呼叫才保有使用者手勢；紀錄先寫入，
 * Popup 若因權限對話框被關閉，背景腳本仍能依權限變化完成註冊。
 */
async function applyRemember(origin: string, remember: boolean): Promise<boolean> {
  if (remember) {
    const remembered = rememberSite(origin)
    const granted = await requestSitePermission(origin)
    await remembered
    if (!granted) await forgetSite(origin)
    return granted
  }
  await forgetSite(origin)
  await removeSitePermission(origin)
  return false
}

export function useTabStatus() {
  const [state, setState] = useState<TabState>(INITIAL)
  const [remembered, setRememberedState] = useState(false)
  const [rememberBusy, setRememberBusy] = useState(true)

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
        const site = await getSite(next.origin)
        const granted = Boolean(site?.remembered) && (await hasSitePermission(next.origin))
        if (cancelled) return
        setRememberedState(granted)
        setRememberBusy(false)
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

  /** 必須在點擊事件中同步呼叫（權限請求需要使用者手勢）。 */
  const setRemembered = useCallback(
    (remember: boolean) => {
      const { origin } = state
      if (!origin || rememberBusy) return
      setRememberedState(remember)
      setRememberBusy(true)
      applyRemember(origin, remember)
        .then(setRememberedState, (error: unknown) => {
          console.error('[ComicFlow] 更新記住此網站失敗', error)
          setRememberedState(!remember)
        })
        .finally(() => setRememberBusy(false))
    },
    [state, rememberBusy],
  )

  return { ...state, setActive, remembered, rememberBusy, setRemembered }
}
