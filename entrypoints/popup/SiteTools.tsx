import { useState } from 'preact/hooks'
import { sendToTab } from '@/src/core/messages'
import { AdsClick, PhotoLibrary, Warning } from '@/src/ui/icons'

export interface SiteToolsProps {
  tabId: number
  disabled?: boolean
}

type Tool = 'START_PICKER' | 'FORCE_CAPTURE'

const ERROR_TEXT = {
  START_PICKER: '無法啟動指給我看，重新整理頁面後再試',
  FORCE_CAPTURE: '無法強制擷取，重新整理頁面後再試',
  'no-images': '本頁找不到足夠大的圖片',
} as const

type ErrorKey = keyof typeof ERROR_TEXT

/**
 * 網站工具（預覽稿 04 單站記憶卡片下方的按鈕列）：自動偵測不準時的保底工具。
 * 「指給我看」通知內容腳本進入點選模式後關閉 Popup，讓使用者直接在網頁上點圖；
 * 「強制擷取本頁大圖」讓閱讀器改用本頁所有大圖，成功進入閱讀器後關閉 Popup。
 */
export function SiteTools({ tabId, disabled = false }: SiteToolsProps) {
  const [busy, setBusy] = useState<Tool | null>(null)
  const [error, setError] = useState<ErrorKey | null>(null)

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

  return (
    <section class="site-tools" aria-label="網站工具">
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
      {error && (
        <p class="site-tools__error" role="status">
          <Warning size={14} />
          {ERROR_TEXT[error]}
        </p>
      )}
    </section>
  )
}
