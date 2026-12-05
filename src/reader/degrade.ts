/**
 * Canvas 站的降級模式：漫畫頁畫在 `<canvas>` 上無法重組，只隱藏干擾元素並換成深色背景。
 *
 * 對原站只加 `data-comicflow-*` 屬性與一支 `<style data-comicflow>`，退出時完整移除。
 * 背景依「護眼深色背景」設定為 `#121215` 或 `#FFFFFF`（`data-comicflow-degraded="dark|light"`）。
 * 絕不讀取 canvas 像素，也不改動 canvas 本身（連屬性都不加）。
 */

import { DISTRACTION_SELECTORS } from './distraction-selectors'

export const DEGRADED_ATTR = 'data-comicflow-degraded'
/** 加在閱讀畫布的祖先元素上，讓它們不被干擾選擇器隱藏。 */
export const KEEP_ATTR = 'data-comicflow-keep'

export interface DegradeOptions {
  /** 要保留的閱讀畫布。 */
  canvases: readonly HTMLCanvasElement[]
  /** 適配器額外要隱藏的元素。 */
  purifySelectors?: readonly string[]
  /** 深色背景（預設）或白色背景。 */
  darkBackground?: boolean
}

export interface DegradeHandle {
  /** 切換深色／白色背景。 */
  setDarkBackground(dark: boolean): void
  /** 移除樣式與屬性，還原原站。 */
  exit(): void
}

/**
 * 每個選擇器各自一條規則：其中一個寫錯時瀏覽器只丟掉那一條，其他照常生效。
 * 以 `:is()` 包住，讓帶逗號的選擇器也一併排除保留的元素與 canvas。
 */
export function degradeCss(selectors: readonly string[]): string {
  const hide = selectors.map(
    (selector) => `:is(${selector}):not([${KEEP_ATTR}]):not(canvas) { display: none !important; }`,
  )
  return [
    ...hide,
    `html[${DEGRADED_ATTR}='dark'], html[${DEGRADED_ATTR}='dark'] body { background: #121215 !important; color: #e4e1e6 !important; color-scheme: dark; }`,
    `html[${DEGRADED_ATTR}='light'], html[${DEGRADED_ATTR}='light'] body { background: #ffffff !important; color: #1b1b1f !important; color-scheme: light; }`,
    // 畫布外圍的容器常有淺色底，改透明讓深色背景透出來
    `[${KEEP_ATTR}] { background-color: transparent !important; }`,
  ].join('\n')
}

/** 閱讀畫布的所有祖先元素（不含 canvas 本身，含 `<body>`、`<html>`）。 */
function ancestorsOf(canvases: readonly HTMLCanvasElement[]): Set<Element> {
  const result = new Set<Element>()
  for (const canvas of canvases) {
    for (let el = canvas.parentElement; el && !result.has(el); el = el.parentElement) result.add(el)
  }
  return result
}

export function enterDegraded(doc: Document, options: DegradeOptions): DegradeHandle {
  const kept = [...ancestorsOf(options.canvases)]
  for (const el of kept) el.setAttribute(KEEP_ATTR, '')
  const setDarkBackground = (dark: boolean): void =>
    doc.documentElement.setAttribute(DEGRADED_ATTR, dark ? 'dark' : 'light')
  setDarkBackground(options.darkBackground ?? true)

  const style = doc.createElement('style')
  style.setAttribute('data-comicflow', '')
  style.textContent = degradeCss([...DISTRACTION_SELECTORS, ...(options.purifySelectors ?? [])])
  ;(doc.head ?? doc.documentElement).append(style)

  let exited = false
  return {
    setDarkBackground(dark) {
      if (!exited) setDarkBackground(dark)
    },
    exit() {
      if (exited) return
      exited = true
      style.remove()
      for (const el of kept) el.removeAttribute(KEEP_ATTR)
      doc.documentElement.removeAttribute(DEGRADED_ATTR)
    },
  }
}
