import type { ComponentChildren } from 'preact'
import type { StatusResponse } from '@/src/core/messages'
import { CheckCircle, PhotoLibrary, Warning, type Icon } from '@/src/ui/icons'

/** `ok`：確定抓對（適配器、自訂規則）；`neutral`：推測或保底結果；`warn`：只能降級或找不到。 */
type Tone = 'ok' | 'neutral' | 'warn'

interface Banner {
  tone: Tone
  icon: Icon
  text: ComponentChildren
}

/** 「 · 共 N 頁」；頁數用等寬數字。沒有頁數時不顯示。 */
function pages(count: number | undefined): ComponentChildren {
  if (count === undefined) return null
  return (
    <>
      {' · 共 '}
      <span class="status-banner__num">{count}</span>
      {' 頁'}
    </>
  )
}

/** 不在中間斷行的片語（工具名稱等），讓窄欄換行落在片語之間。 */
function Keep({ children }: { children: ComponentChildren }) {
  return <span class="status-banner__keep">{children}</span>
}

function bannerOf(status: StatusResponse): Banner | null {
  switch (status.detect) {
    case 'adapter':
      return {
        tone: 'ok',
        icon: CheckCircle,
        text: (
          <>
            {status.adapterName ?? '專屬'}適配器運作中{pages(status.pageCount)}
          </>
        ),
      }
    case 'custom':
      return {
        tone: 'ok',
        icon: CheckCircle,
        text: <>使用你指定的規則{pages(status.pageCount)}</>,
      }
    case 'generic':
      return {
        tone: 'neutral',
        icon: CheckCircle,
        text: (
          <>
            自動聚類偵測{pages(status.pageCount)}
            <Keep>（不準的話用「指給我看」）</Keep>
          </>
        ),
      }
    case 'force':
      return {
        tone: 'neutral',
        icon: PhotoLibrary,
        text: <>強制擷取模式{pages(status.pageCount)}</>,
      }
    case 'canvas':
      return {
        tone: 'warn',
        icon: Warning,
        text: (
          <>
            此網站以 Canvas 繪製，已降級為<Keep>純淨去干擾樣式＋快捷鍵</Keep>
          </>
        ),
      }
    case 'none':
      return {
        tone: 'warn',
        icon: Warning,
        text: (
          <>
            找不到漫畫圖片，試試<Keep>「指給我看」</Keep>或<Keep>「強制擷取本頁大圖」</Keep>
          </>
        ),
      }
    case 'pending':
      return null
  }
}

/** 偵測狀態列：一個圖示加一句話，說明目前用哪種方式取得漫畫頁。 */
export function StatusBanner({ status }: { status: StatusResponse }) {
  const banner = bannerOf(status)
  if (!banner) return null
  const { tone, icon: IconSvg, text } = banner
  return (
    <p class="status-banner" data-tone={tone} role="status">
      <IconSvg size={16} class="status-banner__icon" />
      <span class="status-banner__text">{text}</span>
    </p>
  )
}
