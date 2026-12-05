/**
 * 閱讀版面的共同介面：條漫模式、單頁模式、雙頁並排各自實作。
 *
 * 版面把頁面渲染進閱讀器的捲動容器（`.cf-viewport`），並在目前頁改變時
 * 於容器上發出 `pagechange` 事件，供 HUD 與快捷鍵使用。
 */

import type { Settings } from '@/src/core/settings-schema'
import type { PageImage } from '@/src/core/types'

export interface Layout {
  /** 渲染整話頁面；重複呼叫會取代先前的內容。 */
  render(pages: readonly PageImage[], settings: Settings): void
  /** 套用新的設定（閱讀寬度、統一寬度等），不重新渲染頁面。 */
  update(settings: Settings): void
  /** 跳到指定頁（索引從 0 起）。 */
  goTo(index: number): void
  next(): void
  prev(): void
  /** 目前可見頁的索引：條漫為視窗中央那一頁，雙頁並排可能有兩頁。 */
  currentPage(): number[]
  /** 移除渲染的內容與所有監聽。 */
  destroy(): void
}

export const PAGE_CHANGE_EVENT = 'pagechange'

export interface PageChangeDetail {
  pages: number[]
}

export type PageChangeEvent = CustomEvent<PageChangeDetail>
