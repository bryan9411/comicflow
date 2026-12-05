import { detectGeneric } from '@/src/engine/detect'
import type { SiteAdapter } from './types'

/** 通用自動偵測：不靠網站規則，適用於所有網站，是最後的退路。 */
export const genericAdapter: SiteAdapter = {
  id: 'generic',
  name: '自動偵測',
  matches: () => true,
  detect: (doc, url) => Promise.resolve(detectGeneric(doc, url.href)),
}
