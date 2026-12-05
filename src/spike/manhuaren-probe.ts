/**
 * 技術驗證探勘（1-2-02）：在內容腳本的隔離世界列出圖片、Canvas 與下一話連結。
 * 只讀取 DOM，不修改頁面。1-3-02 刪除。
 */

const NEXT_TEXT = /下一[话話章回]|next\s*(chapter|episode)?/i
const MAX_IMAGES = 40

export interface ImageInfo {
  index: number
  className: string
  src: string
  data: Record<string, string>
  naturalWidth: number
  naturalHeight: number
  complete: boolean
}

export interface LinkInfo {
  text: string
  href: string
  /** `javascript:pushHistory('/m123/')` 之類的連結，解析出的實際網址。 */
  resolved: string | null
}

export interface IsolatedProbeResult {
  url: string
  title: string
  images: { total: number; large: number; listed: ImageInfo[] }
  canvases: { width: number; height: number }[]
  nextLinks: LinkInfo[]
  /** 隔離世界看不到頁面的 `var`，這裡應為 false。 */
  pageVarsVisible: boolean
}

/** 把網址中的 `key=` 參數遮掉，方便使用者貼回結果。 */
export function redactUrl(url: string): string {
  return url.replace(/([?&]key=)[^&#]*/gi, '$1…')
}

/** 從 `javascript:fn('/path/')` 之類的連結中取出第一個字串參數並轉成絕對網址。 */
export function resolveScriptHref(href: string, base: string): string | null {
  if (!href.toLowerCase().startsWith('javascript:')) {
    try {
      return new URL(href, base).href
    } catch {
      return null
    }
  }
  const match = /\(\s*['"]([^'"]+)['"]/.exec(href)
  if (!match?.[1]) return null
  try {
    return new URL(match[1], base).href
  } catch {
    return null
  }
}

function dataAttributes(el: HTMLElement): Record<string, string> {
  const data: Record<string, string> = {}
  for (const [key, value] of Object.entries(el.dataset)) {
    if (value !== undefined) data[key] = redactUrl(value)
  }
  return data
}

export function probeIsolatedWorld(doc: Document = document): IsolatedProbeResult {
  const imgs = Array.from(doc.querySelectorAll('img'))
  const listed = imgs.slice(0, MAX_IMAGES).map<ImageInfo>((img, index) => ({
    index,
    className: img.className,
    src: redactUrl(img.currentSrc || img.src),
    data: dataAttributes(img),
    naturalWidth: img.naturalWidth,
    naturalHeight: img.naturalHeight,
    complete: img.complete,
  }))

  const nextLinks = Array.from(doc.querySelectorAll('a'))
    .filter((a) => NEXT_TEXT.test(a.textContent ?? '') || NEXT_TEXT.test(a.title))
    .map<LinkInfo>((a) => {
      const href = a.getAttribute('href') ?? ''
      return {
        text: (a.textContent ?? '').trim().slice(0, 30),
        href,
        resolved: resolveScriptHref(href, doc.baseURI),
      }
    })

  return {
    url: doc.location?.href ?? '',
    title: doc.title,
    images: {
      total: imgs.length,
      large: imgs.filter((img) => img.naturalWidth >= 300).length,
      listed,
    },
    canvases: Array.from(doc.querySelectorAll('canvas')).map((c) => ({
      width: c.width,
      height: c.height,
    })),
    nextLinks,
    pageVarsVisible: 'newImgs' in window,
  }
}

export interface ImageLoadResult {
  url: string
  referrerPolicy: string
  ok: boolean
  naturalWidth: number
  naturalHeight: number
  ms: number
}

/** 用 `new Image()` 直接載入圖片，比較帶與不帶 Referer 是否都能載入（防盜連檢查）。 */
export function testImageLoad(
  url: string,
  referrerPolicy: ReferrerPolicy | '' = '',
  timeoutMs = 15000,
): Promise<ImageLoadResult> {
  const started = performance.now()
  return new Promise((resolve) => {
    const img = new Image()
    if (referrerPolicy) img.referrerPolicy = referrerPolicy
    const done = (ok: boolean) => {
      clearTimeout(timer)
      resolve({
        url: redactUrl(url),
        referrerPolicy: referrerPolicy || '(default)',
        ok,
        naturalWidth: img.naturalWidth,
        naturalHeight: img.naturalHeight,
        ms: Math.round(performance.now() - started),
      })
    }
    const timer = setTimeout(() => done(false), timeoutMs)
    img.onload = () => done(true)
    img.onerror = () => done(false)
    img.src = url
  })
}
