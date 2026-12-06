import { useRef, useState } from 'preact/hooks'
import { sendToTab } from '@/src/core/messages'
import type { NextChapterStatus } from '@/src/preload/next-chapter'
import { formatJumpLabel, splitDigits } from '@/src/reader/hud'
import { ArrowForward, Warning } from '@/src/ui/icons'

export interface NextChapterCardProps {
  tabId: number
  /** 下一話；沒有下一話時為 undefined。 */
  next: NextChapterStatus | undefined
}

/** 話數的數字用等寬字。 */
function Digits({ text }: { text: string }) {
  return (
    <>
      {splitDigits(text).map((run, index) =>
        run.mono ? (
          <span key={index} class="next-card__num">
            {run.text}
          </span>
        ) : (
          run.text
        ),
      )}
    </>
  )
}

function Title({ next }: { next: NextChapterStatus | undefined }) {
  if (next?.state === 'ready') {
    return (
      <>
        預載換話不漏記 · <span class="next-card__keep">下一話已於記憶體暫存就緒</span>
      </>
    )
  }
  // 尚未解析到話數時只寫「下一話」，不寫成「下一話：下一話」
  if (next) return next.label ? <Digits text={`下一話：${next.label}`} /> : <>下一話</>
  return <>預載換話不漏記</>
}

/**
 * 下一話卡片（預覽稿 03「預載換話不漏記」）：預取完成時以琥珀金小點標示就緒，
 * 主按鈕送 `GO_NEXT_CHAPTER` 後關閉 Popup，由內容腳本以實際網址換話。
 * 尚未預取或預取失敗時照樣可換話（只是沒有快取秒開）；沒有下一話時按鈕停用。
 */
export function NextChapterCard({ tabId, next }: NextChapterCardProps) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  /** 同步防重複：連點時 state 還沒重新渲染。 */
  const sending = useRef(false)
  const ready = next?.state === 'ready'

  function fail() {
    sending.current = false
    setFailed(true)
    setBusy(false)
  }

  function jump() {
    if (sending.current) return
    sending.current = true
    setBusy(true)
    setFailed(false)
    sendToTab(tabId, { type: 'GO_NEXT_CHAPTER' })
      .then((response) => {
        if ('ok' in response && response.ok) {
          window.close()
          return
        }
        fail()
      })
      .catch((error: unknown) => {
        console.error('[ComicFlow] 換話失敗', error)
        fail()
      })
  }

  return (
    <section class="next-card" data-ready={ready || undefined} aria-label="下一話">
      <div class="next-card__head">
        <span class="next-card__dot" aria-hidden="true" />
        <h2 class="next-card__title">
          <Title next={next} />
        </h2>
      </div>
      <p class="next-card__body">
        一次僅預載下 1–3 張圖片不佔硬碟；跳轉採實際網址切換並搭配快取秒開，保留原站閱讀紀錄。
      </p>
      <button type="button" class="next-card__btn" disabled={!next} aria-busy={busy} onClick={jump}>
        {next ? (
          <>
            <Digits text={formatJumpLabel(next)} />
            <ArrowForward size={16} />
          </>
        ) : (
          '已是最新一話'
        )}
      </button>
      {failed && (
        <p class="next-card__error" role="status">
          <Warning size={14} />
          無法換話，重新整理頁面後再試
        </p>
      )}
    </section>
  )
}
