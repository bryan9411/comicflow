/**
 * 閱讀器開啟期間鎖住原站：停止原站捲動，退出時完整還原。
 *
 * 對原站只做兩件事——在 `<html>` 加 `data-comicflow-active`、插入一支 `<style data-comicflow>`；
 * 原站 DOM 一律不刪除、不搬移。
 */

export const ACTIVE_ATTR = 'data-comicflow-active'
const LOCK_STYLE_ID = 'comicflow-page-lock'

const LOCK_CSS = 'html, body { overflow: hidden !important; }'

interface LockState {
  scrollX: number
  scrollY: number
  style: HTMLStyleElement
}

let state: LockState | null = null

/** 鎖住原站捲動並記錄目前位置；已鎖住時不重複處理。 */
export function lockPage(doc: Document = document): void {
  if (state) return
  const win = doc.defaultView ?? window
  const style = doc.createElement('style')
  style.id = LOCK_STYLE_ID
  style.setAttribute('data-comicflow', '')
  style.textContent = LOCK_CSS
  ;(doc.head ?? doc.documentElement).append(style)
  doc.documentElement.setAttribute(ACTIVE_ATTR, '')
  state = { scrollX: win.scrollX, scrollY: win.scrollY, style }
}

/** 移除鎖定用的屬性與樣式，並把原站捲回鎖定前的位置。 */
export function unlockPage(doc: Document = document): void {
  if (!state) return
  const { scrollX, scrollY, style } = state
  state = null
  style.remove()
  doc.documentElement.removeAttribute(ACTIVE_ATTR)
  // `instant` 蓋過原站可能設定的 `scroll-behavior: smooth`
  ;(doc.defaultView ?? window).scrollTo({ left: scrollX, top: scrollY, behavior: 'instant' })
}

export function isPageLocked(): boolean {
  return state !== null
}
