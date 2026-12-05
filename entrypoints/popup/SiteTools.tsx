import { useState } from 'preact/hooks'
import { sendToTab } from '@/src/core/messages'
import { AdsClick, Warning } from '@/src/ui/icons'

export interface SiteToolsProps {
  tabId: number
  disabled?: boolean
}

/**
 * 網站工具（預覽稿 04 單站記憶卡片下方的按鈕列）：自動偵測不準時的保底工具。
 * 「指給我看」通知內容腳本進入點選模式後關閉 Popup，讓使用者直接在網頁上點圖。
 */
export function SiteTools({ tabId, disabled = false }: SiteToolsProps) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  function startPicker() {
    setBusy(true)
    setFailed(false)
    sendToTab(tabId, { type: 'START_PICKER' })
      .then((response) => {
        if ('ok' in response && response.ok) {
          window.close()
          return
        }
        setFailed(true)
      })
      .catch((error: unknown) => {
        console.error('[ComicFlow] 啟動指給我看失敗', error)
        setFailed(true)
      })
      .finally(() => setBusy(false))
  }

  return (
    <section class="site-tools" aria-label="網站工具">
      <div class="site-tools__grid">
        <button
          type="button"
          class="site-tools__btn"
          disabled={disabled || busy}
          onClick={startPicker}
        >
          <AdsClick size={16} class="site-tools__icon site-tools__icon--picker" />
          指給我看（視覺指定）
        </button>
      </div>
      {failed && (
        <p class="site-tools__error" role="status">
          <Warning size={14} />
          無法啟動指給我看，重新整理頁面後再試
        </p>
      )}
    </section>
  )
}
