/**
 * 底部極簡半透明 HUD：只顯示話數與頁數進度，兩側各一顆翻頁按鈕。
 * 條漫模式另在右上角常駐一個小頁碼（話數＋頁數），捲動時不必叫出 HUD 也看得到。
 *
 * 放在閱讀器 Shadow root 中、與 `.cf-viewport` 同層（不受 Alt＋滾輪放大影響），
 * 監聽容器的 `pagechange` 更新頁數。
 *
 * `hudAutoHide` 開啟時，滑鼠靜止 2 秒或離開視窗下方 160px 區域後淡出；
 * 移到下方區域或按翻頁鍵（`reveal()`）時淡入。滑鼠停在 HUD 上或 HUD 內有焦點時不淡出。
 * 只切換透明度，不動尺寸與位置。
 *
 * 下一話（監聽 `nextchapterchange`）：預取 `ready` 時頁數右側加琥珀金小點與「第 353 話就緒」；
 * 讀到最後一頁且有下一話時，HUD 淡入並固定顯示「秒開跳轉第 353 話」按鈕（未就緒時為「前往第 353 話」），
 * 此時就緒狀態改由按鈕上的小點表示，不重複顯示文字。
 */

import type { Settings } from '@/src/core/settings-schema'
import type { ChapterData, ReaderMode } from '@/src/core/types'
import hudCss from './hud.css?inline'
import { NEXT_CHAPTER_EVENT, type NextChapterStatus } from '@/src/preload/next-chapter'
import { PAGE_CHANGE_EVENT, type PageChangeEvent } from './layouts/types'
import { isLastPage, resolveAction, type NavAction } from './navigation'

/** 滑鼠靜止多久（ms）後淡出。 */
export const HUD_IDLE_DELAY = 2000
/** 視窗下方多高（px）的範圍內移動滑鼠會叫出 HUD。 */
export const HUD_ZONE_HEIGHT = 160

/** 頁數文字：單頁「P. 15 / 18」、雙頁「P. 14–15 / 18」；頁碼從 1 起。 */
export function formatPageLabel(pages: readonly number[], total: number): string {
  if (pages.length === 0) return `P. – / ${total}`
  const first = Math.min(...pages) + 1
  const last = Math.max(...pages) + 1
  return first === last ? `P. ${first} / ${total}` : `P. ${first}–${last} / ${total}`
}

/** 頁數前的模式說明：只有條漫加「條漫捲動」。 */
export function modePrefix(mode: ReaderMode): string | null {
  return mode === 'strip' ? '條漫捲動' : null
}

/** 作品名與話數，例如「黑色五葉草 · 第 352 話」；沒有話數時只顯示作品名。 */
export function formatChapterLabel(chapter: Pick<ChapterData, 'title' | 'chapterLabel'>): string {
  return chapter.chapterLabel ? `${chapter.title} · ${chapter.chapterLabel}` : chapter.title
}

export interface TextRun {
  text: string
  /** 數字段落，用 JetBrains Mono 顯示。 */
  mono: boolean
}

/** 把文字切成數字與非數字段落（話數的數字用等寬字）。 */
export function splitDigits(text: string): TextRun[] {
  const runs: TextRun[] = []
  for (const match of text.matchAll(/(\d+(?:\.\d+)?)|(\D+)/g)) {
    runs.push({ text: match[0], mono: match[1] !== undefined })
  }
  return runs
}

/** 條漫右上角常駐頁碼的頁數部分：「3 / 18」；還沒有目前頁時以破折號佔位。 */
export function formatBadgePages(pages: readonly number[], total: number): string {
  const page = pages.length === 0 ? '–' : String(Math.min(...pages) + 1)
  return `${page} / ${total}`
}

/** 下一話的稱呼：有話數時用話數（「第 353 話」），沒有時為「下一話」。 */
export function nextChapterName(next: Pick<NextChapterStatus, 'label'>): string {
  return next.label ?? '下一話'
}

/** 預取完成的提示：「第 353 話就緒」。 */
export function formatNextReady(next: Pick<NextChapterStatus, 'label'>): string {
  return `${nextChapterName(next)}就緒`
}

/** 換話按鈕文字：已就緒「秒開跳轉第 353 話」，尚未預取或預取失敗「前往第 353 話」。 */
export function formatJumpLabel(next: Pick<NextChapterStatus, 'label' | 'state'>): string {
  return `${next.state === 'ready' ? '秒開跳轉' : '前往'}${nextChapterName(next)}`
}

/** 游標是否在叫出 HUD 的視窗下方區域。 */
export function inHudZone(clientY: number, viewportHeight: number): boolean {
  return clientY >= viewportHeight - HUD_ZONE_HEIGHT
}

/** 按鈕的動作與文字：左右按鈕與 ←／→ 鍵一致（RTL 時左邊是下一頁）。 */
function buttonAction(side: 'left' | 'right', settings: Settings): NavAction | null {
  return resolveAction(side === 'left' ? 'ArrowLeft' : 'ArrowRight', settings)
}

function actionLabel(action: NavAction | null): string {
  return action === 'next' ? '下一頁' : '上一頁'
}

const SVG_NS = 'http://www.w3.org/2000/svg'

function icon(doc: Document, d: string): SVGSVGElement {
  const svg = doc.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  const path = doc.createElementNS(SVG_NS, 'path')
  path.setAttribute('d', d)
  svg.append(path)
  return svg
}

function chevron(doc: Document, side: 'left' | 'right'): SVGSVGElement {
  return icon(doc, side === 'left' ? 'M14.5 6 8.5 12l6 6' : 'M9.5 6l6 6-6 6')
}

function arrow(doc: Document): SVGSVGElement {
  return icon(doc, 'M5 12h13M13 7l5 5-5 5')
}

export interface Hud {
  readonly element: HTMLElement
  /** 目前是否顯示（沒有淡出）。 */
  readonly visible: boolean
  /** 套用模式、方向與自動淡出設定。 */
  update(settings: Settings): void
  /** 淡入並重新計時（按翻頁鍵時呼叫）。 */
  reveal(): void
  destroy(): void
}

export interface HudOptions {
  /** 按下 HUD 的翻頁按鈕。 */
  onNavigate(action: NavAction): void
  /** 建立時的下一話狀態；之後由 `nextchapterchange` 更新。沒有下一話時為 null。 */
  nextChapter?: NextChapterStatus | null
  /** 按下換話按鈕。 */
  onNextChapter?(): void
  /** HUD 放置的位置；預設為 viewport 所在的 Shadow root（沒有時放進 viewport）。 */
  container?: ParentNode
}

export function createHud(
  viewport: HTMLElement,
  chapter: ChapterData,
  initial: Settings,
  {
    onNavigate,
    nextChapter = null,
    onNextChapter = () => {},
    container = viewport.parentNode ?? viewport,
  }: HudOptions,
): Hud {
  const doc = viewport.ownerDocument
  const win = doc.defaultView
  const total = chapter.pages.length
  let settings = initial
  let pages: number[] = []
  let next = nextChapter

  const style = doc.createElement('style')
  style.textContent = hudCss

  const nav = doc.createElement('nav')
  nav.className = 'cf-hud'
  nav.setAttribute('aria-label', '閱讀進度')

  function button(side: 'left' | 'right'): HTMLButtonElement {
    const el = doc.createElement('button')
    el.type = 'button'
    el.className = 'cf-hud-btn'
    el.append(chevron(doc, side))
    // 滑鼠點擊不搶走閱讀器焦點，快捷鍵照常可用；鍵盤仍可用 Tab 移到按鈕
    el.addEventListener('mousedown', (event) => event.preventDefault())
    el.addEventListener('click', () => {
      const action = buttonAction(side, settings)
      if (action) onNavigate(action)
    })
    return el
  }

  const left = button('left')
  const right = button('right')

  /** 把文字放進 `parent`，數字段落包成等寬字。 */
  function appendDigits(parent: HTMLElement, text: string): void {
    for (const run of splitDigits(text)) {
      if (!run.mono) {
        parent.append(run.text)
        continue
      }
      const num = doc.createElement('span')
      num.className = 'cf-mono'
      num.textContent = run.text
      parent.append(num)
    }
  }

  const chapterEl = doc.createElement('span')
  chapterEl.className = 'cf-hud-chapter'
  const titleEl = doc.createElement('span')
  titleEl.className = 'cf-hud-title'
  titleEl.textContent = chapter.title
  chapterEl.title = formatChapterLabel(chapter)
  chapterEl.append(titleEl)
  if (chapter.chapterLabel) {
    const labelEl = doc.createElement('span')
    labelEl.className = 'cf-hud-episode'
    labelEl.append(' · ')
    appendDigits(labelEl, chapter.chapterLabel)
    chapterEl.append(labelEl)
  }

  const divider = doc.createElement('span')
  divider.className = 'cf-hud-divider'
  divider.setAttribute('aria-hidden', 'true')

  const progress = doc.createElement('span')
  progress.className = 'cf-hud-progress'
  const modeEl = doc.createElement('span')
  modeEl.className = 'cf-hud-mode'
  const pageEl = doc.createElement('span')
  pageEl.className = 'cf-hud-pages cf-mono'
  progress.append(modeEl, pageEl)

  function dot(): HTMLSpanElement {
    const el = doc.createElement('span')
    el.className = 'cf-hud-dot'
    el.setAttribute('aria-hidden', 'true')
    return el
  }

  // 預取完成：頁數右側的琥珀金小點與「第 353 話就緒」
  const readyEl = doc.createElement('span')
  readyEl.className = 'cf-hud-ready'
  readyEl.setAttribute('role', 'status')
  const readyText = doc.createElement('span')
  readyEl.append(dot(), readyText)

  // 最後一頁的換話按鈕
  const jump = doc.createElement('button')
  jump.type = 'button'
  jump.className = 'cf-hud-jump'
  const jumpDot = dot()
  const jumpText = doc.createElement('span')
  jump.append(jumpDot, jumpText, arrow(doc))
  jump.addEventListener('mousedown', (event) => event.preventDefault())
  jump.addEventListener('click', () => onNextChapter())

  nav.append(left, chapterEl, divider, progress, readyEl, jump, right)

  // 條漫右上角的常駐頁碼；內容與 HUD 重複，對輔助技術隱藏
  const badge = doc.createElement('div')
  badge.className = 'cf-badge'
  badge.setAttribute('aria-hidden', 'true')
  if (chapter.chapterLabel) {
    const episode = doc.createElement('span')
    episode.className = 'cf-badge-episode'
    appendDigits(episode, chapter.chapterLabel)
    badge.append(episode, ' · ')
  }
  const badgePages = doc.createElement('span')
  badgePages.className = 'cf-badge-pages cf-mono'
  badge.append(badgePages)

  container.append(style, nav, badge)

  function renderProgress(): void {
    const prefix = modePrefix(settings.mode)
    modeEl.hidden = prefix === null
    modeEl.textContent = prefix ? `${prefix} · ` : ''
    pageEl.textContent = formatPageLabel(pages, total)
    badge.hidden = settings.mode !== 'strip'
    badgePages.textContent = formatBadgePages(pages, total)
  }

  /** 讀到最後一頁且有下一話：顯示換話按鈕並固定顯示 HUD。 */
  function atChapterEnd(): boolean {
    return next !== null && isLastPage(pages, total)
  }

  function renderNext(): void {
    const ready = next?.state === 'ready'
    const end = atChapterEnd()
    readyEl.hidden = !ready || end
    readyText.replaceChildren()
    if (next && ready) appendDigits(readyText, formatNextReady(next))
    jump.hidden = !end
    jumpDot.hidden = !ready
    jumpText.replaceChildren()
    if (next) appendDigits(jumpText, formatJumpLabel(next))
  }

  function renderButtons(): void {
    for (const [el, side] of [
      [left, 'left'],
      [right, 'right'],
    ] as const) {
      const label = actionLabel(buttonAction(side, settings))
      el.setAttribute('aria-label', label)
      el.title = label
    }
  }

  // --- 淡入淡出 ---

  let visible = true
  let hovering = false
  let idleTimer: ReturnType<typeof setTimeout> | null = null

  function clearIdle(): void {
    if (idleTimer !== null) clearTimeout(idleTimer)
    idleTimer = null
  }

  function setVisible(next: boolean): void {
    visible = next
    nav.toggleAttribute('data-hidden', !next)
  }

  function hide(): void {
    clearIdle()
    if (!settings.hudAutoHide || hovering || atChapterEnd() || nav.matches(':focus-within')) return
    setVisible(false)
  }

  function show(): void {
    setVisible(true)
    clearIdle()
    if (settings.hudAutoHide && !hovering && !atChapterEnd()) {
      idleTimer = setTimeout(hide, HUD_IDLE_DELAY)
    }
  }

  function onMouseMove(event: MouseEvent): void {
    if (inHudZone(event.clientY, win?.innerHeight ?? 0)) show()
    else hide()
  }

  /** 移出視窗（relatedTarget 為 null）時淡出。 */
  function onMouseOut(event: MouseEvent): void {
    if (event.relatedTarget === null) hide()
  }

  function onPageChange(event: Event): void {
    const wasEnd = atChapterEnd()
    pages = [...(event as PageChangeEvent).detail.pages]
    renderProgress()
    renderNext()
    // 進入或離開最後一頁：淡入（離開時重新計時淡出）
    if (wasEnd !== atChapterEnd()) show()
  }

  function onNextChapterChange(event: Event): void {
    next = (event as CustomEvent<NextChapterStatus>).detail
    renderNext()
    if (atChapterEnd()) show()
  }

  nav.addEventListener('mouseenter', () => {
    hovering = true
    show()
  })
  nav.addEventListener('mouseleave', () => {
    hovering = false
    show()
  })
  nav.addEventListener('focusin', () => show())
  nav.addEventListener('focusout', () => show())
  doc.addEventListener('mousemove', onMouseMove)
  doc.addEventListener('mouseout', onMouseOut)
  viewport.addEventListener(PAGE_CHANGE_EVENT, onPageChange)
  viewport.addEventListener(NEXT_CHAPTER_EVENT, onNextChapterChange)

  renderProgress()
  renderNext()
  renderButtons()
  show()

  return {
    element: nav,
    get visible() {
      return visible
    },
    update(next) {
      settings = next
      renderProgress()
      renderButtons()
      show()
    },
    reveal: show,
    destroy() {
      clearIdle()
      doc.removeEventListener('mousemove', onMouseMove)
      doc.removeEventListener('mouseout', onMouseOut)
      viewport.removeEventListener(PAGE_CHANGE_EVENT, onPageChange)
      viewport.removeEventListener(NEXT_CHAPTER_EVENT, onNextChapterChange)
      nav.remove()
      badge.remove()
      style.remove()
    },
  }
}
