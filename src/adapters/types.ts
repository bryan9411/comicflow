import type { ChapterData, DetectResult } from '@/src/core/types'

/**
 * 網站適配器：專屬適配器、使用者自訂規則與通用引擎都實作這個介面，
 * 由 `registry` 依優先順序挑選。
 */
export interface SiteAdapter {
  /** 例如 `'manhuaren'`。 */
  id: string
  /** 顯示給使用者的名稱，例如「漫畫人」。 */
  name: string
  matches(url: URL): boolean
  detect(doc: Document, url: URL): Promise<DetectResult>
  /** 降級或純淨模式時要隱藏的原站元素。 */
  purifySelectors?: string[]
  /** 從下一話的 HTML 解出頁面清單、話數與再下一話網址，供預取下一話使用。 */
  parseChapterHtml?(
    html: string,
    url: URL,
  ): Promise<Pick<ChapterData, 'pages' | 'nextUrl' | 'chapterLabel'> | null>
  /**
   * 圖片 CDN 會核對章節 Referer 時宣告；預載下一話圖片時改用
   * `fetch(no-cors)` 帶下一話網址（見 docs/design/001 第 3 節）。
   */
  preloadReferrer?: 'next-chapter'
}
