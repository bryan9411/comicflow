import type { StatusResponse } from '@/src/core/messages'
import { useSettings } from '@/src/popup/useSettings'
import { useTabStatus, type TabError } from '@/src/popup/useTabStatus'
import { Toggle } from '@/src/ui/components/Toggle'
import { Close, MenuBook, Warning } from '@/src/ui/icons'
import { LayoutSettings } from './LayoutSettings'
import { NextChapterCard } from './NextChapterCard'
import { SiteCard, hostOf } from './SiteCard'
import { SiteTools } from './SiteTools'

function Subtitle({ origin, status }: { origin: string | null; status: StatusResponse | null }) {
  if (!origin) return null
  const host = hostOf(origin)
  // 有話數時顯示話數（等寬數字）；沒有時退回作品名
  const extra = status?.chapterLabel ? (
    <span class="popup-header__episode">{status.chapterLabel}</span>
  ) : (
    status?.title
  )
  return (
    <span class="popup-header__sub" title={status?.title ?? host}>
      {host}
      {extra && <> · {extra}</>}
    </span>
  )
}

function Header({ origin, status }: { origin: string | null; status: StatusResponse | null }) {
  return (
    <header class="popup-header">
      <span class="popup-header__mark">
        <MenuBook size={18} />
      </span>
      <div class="popup-header__text">
        <h1 class="popup-header__title">ComicFlow</h1>
        <Subtitle origin={origin} status={status} />
      </div>
      <button type="button" class="popup-close" aria-label="關閉" onClick={() => window.close()}>
        <Close size={18} />
      </button>
    </header>
  )
}

const ERROR_COPY: Record<TabError, { title: string; body: string }> = {
  restricted: {
    title: '此頁面無法使用 ComicFlow',
    body: '瀏覽器內建頁面、擴充功能商店與本機檔案不開放擴充套件讀取。請在漫畫網站的閱讀頁開啟。',
  },
  failed: {
    title: '無法在此分頁啟動 ComicFlow',
    body: '重新整理頁面後再點一次擴充圖示。',
  },
}

function Notice({ error }: { error: TabError }) {
  const { title, body } = ERROR_COPY[error]
  return (
    <section class="popup-notice" role="status">
      <Warning size={18} class="popup-notice__icon" />
      <div class="popup-notice__text">
        <h2 class="popup-notice__title">{title}</h2>
        <p class="popup-notice__body">{body}</p>
      </div>
    </section>
  )
}

function immersiveDescription(loading: boolean, status: StatusResponse | null): string | undefined {
  if (loading) return '啟動中…'
  if (status?.detect === 'none') return '此頁沒有找到漫畫圖片'
  return undefined
}

export function App() {
  const {
    tabId,
    origin,
    status,
    loading,
    error,
    setActive,
    site,
    setRemembered,
    answerClearRule,
    clearSiteRule,
  } = useTabStatus()
  const { settings, update } = useSettings()

  return (
    <main class="popup" aria-busy={loading}>
      <Header origin={origin} status={status} />

      {error ? (
        <Notice error={error} />
      ) : (
        <>
          <Toggle
            label="純淨沉浸模式"
            description={immersiveDescription(loading, status)}
            checked={status?.active ?? false}
            disabled={loading || !status || status.detect === 'none'}
            onChange={setActive}
          />
          {tabId !== null && !loading && status && status.detect !== 'none' && (
            <NextChapterCard tabId={tabId} next={status.nextChapter} />
          )}
          {settings && <LayoutSettings settings={settings} onChange={update} />}
          {origin && !loading && (
            <SiteCard
              origin={origin}
              status={status}
              site={site}
              onRememberChange={setRemembered}
              onAnswerClearRule={answerClearRule}
            />
          )}
          {tabId !== null && !loading && (
            <SiteTools
              tabId={tabId}
              status={status}
              hasRule={site.hasRule}
              onClearRule={clearSiteRule}
            />
          )}
        </>
      )}

      <footer class="popup-keys" aria-label="快捷鍵">
        <span>←/→·WASD</span>
        <span>Alt+滾輪放大</span>
        <span>v/Esc 沉浸</span>
      </footer>
    </main>
  )
}
