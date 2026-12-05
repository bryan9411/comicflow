import { useId } from 'preact/hooks'
import type { StatusResponse } from '@/src/core/messages'
import type { SiteError, SiteState } from '@/src/popup/useTabStatus'
import '@/src/ui/components/components.css'
import { Warning } from '@/src/ui/icons'

/** 顯示用的網域：去掉 `www.`。 */
export function hostOf(origin: string): string {
  return new URL(origin).hostname.replace(/^www\./, '')
}

/** 有專屬適配器時顯示「漫畫人 (manhuaren.com)」，否則只顯示網域。 */
function siteName(origin: string, status: StatusResponse | null): string {
  const host = hostOf(origin)
  return status?.detect === 'adapter' && status.adapterName
    ? `${status.adapterName} (${host})`
    : host
}

/** 已記住時說明目前由哪種方式取得漫畫頁。 */
function engineText(status: StatusResponse | null): string | null {
  switch (status?.detect) {
    case 'adapter':
      return '適配器運作中'
    case 'custom':
      return '自訂規則運作中'
    case 'generic':
    case 'force':
      return '自動聚類運作中'
    case 'canvas':
      return '降級模式運作中'
    default:
      return null
  }
}

function statusText(site: SiteState, status: StatusResponse | null): string {
  if (!site.remembered) return '未記住 · 點擊圖示時才啟動'
  const engine = engineText(status)
  return engine ? `已記住此網站 · ${engine}` : '已記住此網站'
}

const ERROR_TEXT: Record<SiteError, string> = {
  denied: '未取得此網站權限',
  'remove-failed': '無法移除此網站權限',
}

export interface SiteCardProps {
  origin: string
  status: StatusResponse | null
  site: SiteState
  /** 必須在點擊事件中同步呼叫（權限請求需要使用者手勢）。 */
  onRememberChange: (remember: boolean) => void
  onAnswerClearRule: (clear: boolean) => void
}

/**
 * 網站狀態卡片（預覽稿 04 的「單站記憶」卡片）：網站名稱、記住狀態與單站記憶開關。
 * 取消記住且有「指給我看」的規則時，在卡片內詢問是否一併清除（不用 confirm()）。
 */
export function SiteCard({ origin, status, site, onRememberChange, onAnswerClearRule }: SiteCardProps) {
  const id = useId()
  const labelId = `${id}-label`
  const statusId = `${id}-status`
  const askId = `${id}-ask`
  const name = siteName(origin, status)

  return (
    <section class="site-card" data-remembered={site.remembered ? '' : undefined}>
      <div class="site-card__row">
        <div class="site-card__text">
          <h2 class="site-card__name" title={name}>
            {name}
          </h2>
          <p id={statusId} class="site-card__status">
            {statusText(site, status)}
          </p>
        </div>
        <label class="site-card__switch" data-disabled={site.busy ? '' : undefined}>
          <span id={labelId} class="site-card__switch-label">
            單站記憶
          </span>
          <button
            type="button"
            role="switch"
            class="cf-switch"
            aria-checked={site.remembered}
            aria-labelledby={labelId}
            aria-describedby={statusId}
            disabled={site.busy}
            onClick={() => onRememberChange(!site.remembered)}
          >
            <span class="cf-switch__thumb" aria-hidden="true" />
          </button>
        </label>
      </div>

      <div class="site-card__live" aria-live="polite">
        {site.error && (
          <p class="site-card__error">
            <Warning size={14} />
            {ERROR_TEXT[site.error]}
          </p>
        )}
        {site.askClearRule && (
          <div class="site-card__confirm" role="group" aria-labelledby={askId}>
            <span id={askId} class="site-card__ask">
              同時清除指給我看的規則？
            </span>
            <div class="site-card__actions">
              <button type="button" class="site-card__btn" onClick={() => onAnswerClearRule(false)}>
                保留
              </button>
              <button
                type="button"
                class="site-card__btn site-card__btn--danger"
                onClick={() => onAnswerClearRule(true)}
              >
                清除規則
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
