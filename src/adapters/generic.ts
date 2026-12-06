import { detectGeneric } from '@/src/engine/detect'
import type { SiteAdapter } from './types'

/** 通用自動偵測：不靠網站規則，適用於所有網站，是最後的退路。 */
export const genericAdapter: SiteAdapter = {
  id: 'generic',
  name: '自動偵測',
  matches: () => true,
  detect: (doc, url) => Promise.resolve(detectGeneric(doc, url.href)),
  /** 預取下一話：解析成不會載入資源的文件，再跑同一套偵測（只看屬性，不靠版面尺寸）。 */
  parseChapterHtml(html, url) {
    const doc = new DOMParser().parseFromString(html, 'text/html')
    const result = detectGeneric(doc, url.href)
    if (result.kind !== 'images') return Promise.resolve(null)
    const { pages, nextUrl, chapterLabel } = result.chapter
    return Promise.resolve({
      pages,
      ...(nextUrl && { nextUrl }),
      ...(chapterLabel && { chapterLabel }),
    })
  },
}
