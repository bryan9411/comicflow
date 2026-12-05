import { browser } from 'wxt/browser'

/** 只有 http／https 網頁可以使用 ComicFlow。 */
export function siteOriginOf(url: string | undefined): string | null {
  if (!url) return null
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null
    return parsed.origin
  } catch {
    return null
  }
}

/**
 * 網站來源轉成單一網站的 match pattern，例如 `https://www.manhuaren.com/*`。
 * Chrome 的 match pattern 不比對連接埠，因此只取主機名稱。
 */
export function originPattern(urlOrOrigin: string): string {
  const { protocol, hostname } = new URL(urlOrOrigin)
  return `${protocol}//${hostname}/*`
}

export function hasSitePermission(origin: string): Promise<boolean> {
  return browser.permissions.contains({ origins: [originPattern(origin)] })
}

/** 必須在使用者手勢中、且在任何 await 之前呼叫，否則 Chrome 會拒絕。 */
export function requestSitePermission(origin: string): Promise<boolean> {
  return browser.permissions.request({ origins: [originPattern(origin)] })
}

export function removeSitePermission(origin: string): Promise<boolean> {
  return browser.permissions.remove({ origins: [originPattern(origin)] })
}
