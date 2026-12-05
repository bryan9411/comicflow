/**
 * 懶載入圖片網址解析：從 `<img>` 的各種懶載入屬性找出真正的圖片網址。
 * 只讀屬性，不觸發任何下載。
 */

/** 依序嘗試的懶載入屬性（在 srcset 與 src 之前）。 */
const LAZY_ATTRS = [
  'data-src',
  'data-original',
  'data-lazy-src',
  'data-lazy',
  'data-echo',
  'data-url',
] as const

/** srcset 類屬性；data-srcset 通常才是真圖，先試。 */
const SRCSET_ATTRS = ['data-srcset', 'srcset'] as const

/** 佔位圖檔名關鍵字。 */
const PLACEHOLDER_NAME = /loading|placeholder|blank/i
/** 常見 1×1 透明圖檔名。 */
const PIXEL_NAME = /^(?:1x1|pixel|spacer|transparent|clear|space)\.(?:gif|png)$/i

/** 相對網址轉絕對網址；非 http(s) 或無法解析時回 `null`。 */
function toHttpUrl(raw: string, baseUrl: string): string | null {
  const value = raw.trim()
  if (!value) return null
  try {
    const url = new URL(value, baseUrl)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    return url.href
  } catch {
    return null
  }
}

interface SrcsetEntry {
  url: string
  /** `w` 描述的寬度。 */
  width: number | null
  /** `x` 描述的倍率；沒有描述時為 1。 */
  density: number
}

/** 依 HTML 規格的方式切開 srcset（網址本身可能含逗號）。 */
export function parseSrcset(srcset: string): SrcsetEntry[] {
  const entries: SrcsetEntry[] = []
  let i = 0
  const n = srcset.length
  while (i < n) {
    while (i < n && /[\s,]/.test(srcset[i]!)) i++
    if (i >= n) break
    let start = i
    while (i < n && !/\s/.test(srcset[i]!)) i++
    let url = srcset.slice(start, i)
    let descriptor = ''
    if (url.endsWith(',')) {
      url = url.replace(/,+$/, '')
    } else {
      start = i
      while (i < n && srcset[i] !== ',') i++
      descriptor = srcset.slice(start, i).trim()
    }
    if (!url) continue
    let width: number | null = null
    let density = 1
    for (const token of descriptor.split(/\s+/)) {
      const m = /^(\d+(?:\.\d+)?)([wx])$/i.exec(token)
      if (!m) continue
      const value = Number(m[1])
      if (m[2]!.toLowerCase() === 'w') width = value
      else density = value
    }
    entries.push({ url, width, density })
  }
  return entries
}

/** 取寬度描述最大者；都沒有 `w` 時取倍率最大者。 */
function largestFromSrcset(srcset: string, baseUrl: string): string | null {
  const resolved = parseSrcset(srcset)
    .map((entry) => ({ ...entry, href: toHttpUrl(entry.url, baseUrl) }))
    .filter((entry): entry is SrcsetEntry & { href: string } => entry.href !== null)
  if (resolved.length === 0) return null
  const withWidth = resolved.filter((entry) => entry.width !== null)
  const pool = withWidth.length > 0 ? withWidth : resolved
  const score = (entry: SrcsetEntry) => entry.width ?? entry.density
  return pool.reduce((best, entry) => (score(entry) > score(best) ? entry : best)).href
}

/** `src` 是否為佔位圖（data:、1×1 透明圖、loading／placeholder／blank 檔名）。 */
function isPlaceholderSrc(img: HTMLImageElement, href: string): boolean {
  let fileName = new URL(href).pathname.split('/').pop() ?? ''
  try {
    fileName = decodeURIComponent(fileName)
  } catch {
    // 保留未解碼的檔名
  }
  if (PLACEHOLDER_NAME.test(fileName) || PIXEL_NAME.test(fileName)) return true
  if (img.getAttribute('width') === '1' && img.getAttribute('height') === '1') return true
  if (img.complete && img.naturalWidth === 1 && img.naturalHeight === 1) return true
  return false
}

/**
 * 依序嘗試懶載入屬性、srcset、src，回傳第一個有效的絕對 http(s) 網址；都沒有則回 `null`。
 */
export function resolveImageSrc(img: HTMLImageElement, baseUrl: string): string | null {
  for (const attr of LAZY_ATTRS) {
    const raw = img.getAttribute(attr)
    if (raw === null) continue
    const href = toHttpUrl(raw, baseUrl)
    if (href) return href
  }
  for (const attr of SRCSET_ATTRS) {
    const raw = img.getAttribute(attr)
    if (raw === null) continue
    const href = largestFromSrcset(raw, baseUrl)
    if (href) return href
  }
  const src = img.getAttribute('src')
  if (src === null) return null
  const href = toHttpUrl(src, baseUrl)
  if (!href || isPlaceholderSrc(img, href)) return null
  return href
}

export interface NoscriptImage {
  /** 原本的 `<noscript>` 元素，用來定位在文件中的位置。 */
  noscript: HTMLElement
  /** 解析出的 `<img>`（惰性文件中的元素，不會下載）。 */
  img: HTMLImageElement
  src: string
}

/**
 * 備援：解析 `<noscript>` 內的 `<img>`。啟用腳本的頁面中 noscript 內容是純文字，
 * 以 `<template>` 解析成惰性 DOM，不會觸發圖片下載。
 */
export function resolveNoscriptImages(root: ParentNode, baseUrl: string): NoscriptImage[] {
  const results: NoscriptImage[] = []
  for (const noscript of root.querySelectorAll<HTMLElement>('noscript')) {
    let imgs: HTMLImageElement[] = [...noscript.querySelectorAll('img')]
    if (imgs.length === 0) {
      const text = noscript.textContent ?? ''
      if (!/<img\b/i.test(text)) continue
      const template = noscript.ownerDocument.createElement('template')
      template.innerHTML = text
      imgs = [...template.content.querySelectorAll('img')]
    }
    for (const img of imgs) {
      const src = resolveImageSrc(img, baseUrl)
      if (src) results.push({ noscript, img, src })
    }
  }
  return results
}
