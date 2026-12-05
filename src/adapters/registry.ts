import type { DetectResult } from '@/src/core/types'
import { genericAdapter } from './generic'
import { manhuarenAdapter } from './manhuaren'
import type { SiteAdapter } from './types'

/** 已註冊的專屬適配器。 */
export const SITE_ADAPTERS: readonly SiteAdapter[] = [manhuarenAdapter]

export interface Detection {
  result: DetectResult
  /** 產生結果的適配器；全部都找不到時為通用引擎。 */
  adapter: SiteAdapter
}

/**
 * 依優先順序列出這個網址要嘗試的偵測器：
 * 符合的專屬適配器 → 使用者自訂規則（有時） → 通用引擎。
 *
 * @param customRule 由該網站的自訂規則建立的適配器。
 * @param adapters 可替換的專屬適配器清單（測試用）。
 */
export function resolveDetector(
  url: URL,
  customRule?: SiteAdapter | null,
  adapters: readonly SiteAdapter[] = SITE_ADAPTERS,
): SiteAdapter[] {
  return [...adapters.filter((adapter) => adapter.matches(url)), customRule, genericAdapter].filter(
    (adapter): adapter is SiteAdapter => Boolean(adapter),
  )
}

/**
 * 依序嘗試偵測器，採用第一個不是 `none` 的結果；
 * 偵測器回傳 `none` 或丟出錯誤時退回下一個（最後是通用引擎）。
 */
export async function runDetection(
  chain: readonly SiteAdapter[],
  doc: Document,
  url: URL,
): Promise<Detection> {
  for (const adapter of chain) {
    try {
      const result = await adapter.detect(doc, url)
      if (result.kind !== 'none') return { result, adapter }
    } catch (error) {
      console.warn(`[ComicFlow] ${adapter.id} 偵測失敗，改用下一個`, error)
    }
  }
  return { result: { kind: 'none' }, adapter: genericAdapter }
}
