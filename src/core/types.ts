/** 一張漫畫頁圖片。寬高為已知的自然尺寸，載入前可能未知。 */
export interface PageImage {
  index: number
  src: string
  width?: number
  height?: number
}

/** 取得圖片的來源：專屬適配器、自訂規則、通用自動偵測、強制擷取。 */
export type ChapterSource = 'adapter' | 'custom' | 'generic' | 'force'

/** 一話的內容與前後話連結。 */
export interface ChapterData {
  title: string
  chapterLabel?: string
  pages: PageImage[]
  nextUrl?: string
  prevUrl?: string
  source: ChapterSource
}

/** 偵測結果：找到圖片、偵測到 Canvas 繪製（只能降級）、或什麼都沒找到。 */
export type DetectResult =
  | { kind: 'images'; chapter: ChapterData }
  | { kind: 'canvas'; title: string; nextUrl?: string }
  | { kind: 'none' }

/** 條漫模式／單頁模式／雙頁並排。 */
export type ReaderMode = 'strip' | 'single' | 'spread'

/** 日漫右開 (RTL)／左開 (LTR)。 */
export type Direction = 'rtl' | 'ltr'

/**
 * 使用者以「指給我看」建立的網站規則：在 `containerSelector` 的每個容器中，
 * 以 `imageSelector`（相對於容器，可用 `:scope`）取出漫畫頁圖片。
 */
export interface SiteRule {
  containerSelector: string
  imageSelector: string
}
