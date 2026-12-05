import { useState } from 'preact/hooks'
import { sendToTab, type StatusResponse } from '@/src/core/messages'
import { AdsClick, PhotoLibrary, Warning } from '@/src/ui/icons'
import { StatusBanner } from './StatusBanner'

export interface SiteToolsProps {
  tabId: number
  status: StatusResponse | null
  /** 此網站有「指給我看」的自訂規則。 */
  hasRule: boolean
  onClearRule: () => Promise<void>
}

type Tool = 'START_PICKER' | 'FORCE_CAPTURE'

const ERROR_TEXT = {
  START_PICKER: '無法啟動指給我看，重新整理頁面後再試',
  FORCE_CAPTURE: '無法強制擷取，重新整理頁面後再試',
  'no-images': '本頁找不到足夠大的圖片',
  'clear-rule': '無法清除規則，請再試一次',
} as const

type ErrorKey = keyof typeof ERROR_TEXT

/**
 * 網站工具（預覽稿 04 單站記憶卡片下方的按鈕列）：先以狀態列說明目前的偵測方式，
 * 再提供自動偵測不準時的保底工具。
 * 「指給我看」通知內容腳本進入點選模式後關閉 Popup，讓使用者直接在網頁上點圖；
 * 「強制擷取本頁大圖」讓閱讀器改用本頁所有大圖，成功進入閱讀器後關閉 Popup。
 * 有自訂規則時另顯示一列可清除規則。
 */
export function SiteTools({ tabId, status, hasRule, onClearRule }: SiteToolsProps) {
  const [busy, setBusy] = useState<Tool | 'clear-rule' | null>(null)
  const [error, setError] = useState<ErrorKey | null>(null)
  const [ruleCleared, setRuleCleared] = useState(false)
  const disabled = !status

  function run(type: Tool) {
    setBusy(type)
    setError(null)
    sendToTab(tabId, { type })
      .then((response) => {
        if ('ok' in response && response.ok) {
          window.close()
          return
        }
        setError('reason' in response && response.reason === 'no-images' ? 'no-images' : type)
      })
      .catch((err: unknown) => {
        console.error(`[ComicFlow] ${type} 失敗`, err)
        setError(type)
      })
      .finally(() => setBusy(null))
  }

  function clearRule() {
    setBusy('clear-rule')
    setError(null)
    onClearRule()
      .then(() => setRuleCleared(true))
      .catch(() => setError('clear-rule'))
      .finally(() => setBusy(null))
  }

  return (
    <section class="site-tools" aria-label="網站工具">
      {status && <StatusBanner status={status} />}
      <div class="site-tools__grid">
        <button
          type="button"
          class="site-tools__btn"
          disabled={disabled || busy !== null}
          onClick={() => run('START_PICKER')}
        >
          <AdsClick size={16} class="site-tools__icon site-tools__icon--picker" />
          指給我看（視覺指定）
        </button>
        <button
          type="button"
          class="site-tools__btn"
          disabled={disabled || busy !== null}
          onClick={() => run('FORCE_CAPTURE')}
        >
          <PhotoLibrary size={16} class="site-tools__icon site-tools__icon--force" />
          強制擷取本頁大圖
        </button>
      </div>
      {hasRule && (
        <div class="site-tools__rule">
          <span class="site-tools__rule-text">此網站有你指定的規則</span>
          <button
            type="button"
            class="site-tools__text-btn"
            disabled={busy !== null}
            onClick={clearRule}
          >
            清除規則
          </button>
        </div>
      )}
      {ruleCleared && !hasRule && (
        <p class="site-tools__note" role="status">
          已清除規則，重新整理頁面後生效
        </p>
      )}
      {error && (
        <p class="site-tools__error" role="status">
          <Warning size={14} />
          {ERROR_TEXT[error]}
        </p>
      )}
    </section>
  )
}
