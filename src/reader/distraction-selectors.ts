/**
 * 降級模式要隱藏的通用干擾元素：導覽列、側欄、頁尾、留言、推薦、下載與 App 提示、廣告 iframe。
 * 專屬適配器的 `purifySelectors` 會再加上該網站特有的元素。
 */
export const DISTRACTION_SELECTORS: readonly string[] = [
  'header',
  'nav',
  'aside',
  'footer',
  '[class*="comment" i]',
  '[id*="comment" i]',
  '[class*="recommend" i]',
  '[class*="download" i]',
  '[class*="app-tip" i]',
  'iframe[src*="ad"]',
]
