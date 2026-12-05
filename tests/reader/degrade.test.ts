import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readerCanvases } from '@/src/engine/canvas-detect'
import {
  DEGRADED_ATTR,
  degradeCss,
  enterDegraded,
  KEEP_ATTR,
  type DegradeHandle,
} from '@/src/reader/degrade'
import canvasHtml from '../../dev/fixtures/canvas.html?raw'

const VIEWPORT = { width: 1280, height: 800 }
let handle: DegradeHandle | null = null

function hidden(el: Element | null): boolean {
  return getComputedStyle(el!).display === 'none'
}

function load(html: string): void {
  const parsed = new DOMParser().parseFromString(html, 'text/html')
  document.head.innerHTML = parsed.head.innerHTML
  document.body.innerHTML = parsed.body.innerHTML
}

/** 載入 fixture 加上常見的干擾元素：留言區、推薦、下載提示、廣告 iframe、側欄。 */
beforeEach(() => {
  load(canvasHtml)
  document.querySelector('main')!.insertAdjacentHTML(
    'beforeend',
    `<section id="comment-list">留言</section>
     <div class="Recommend-box">推薦</div>
     <div class="app-download">下載 App</div>
     <iframe src="https://ads.example.com/ad.html"></iframe>`,
  )
  document.body.insertAdjacentHTML(
    'beforeend',
    `<aside>側欄</aside><footer>頁尾</footer><div class="site-bar">網站工具列</div>`,
  )
})

afterEach(() => {
  handle?.exit()
  handle = null
})

function enter(purifySelectors: string[] = []): DegradeHandle {
  handle = enterDegraded(document, {
    canvases: readerCanvases(document, VIEWPORT),
    purifySelectors,
  })
  return handle
}

describe('readerCanvases', () => {
  it('找出 fixture 的 3 個閱讀畫布，略過小 canvas', () => {
    document
      .querySelector('main')!
      .insertAdjacentHTML('beforeend', '<canvas width="40" height="40"></canvas>')
    expect(readerCanvases(document, VIEWPORT)).toHaveLength(3)
  })

  it('單一大 canvas 佔視窗面積 ≥ 40% 也算', () => {
    document.body.innerHTML = '<canvas width="1280" height="330"></canvas>'
    expect(readerCanvases(document, VIEWPORT)).toHaveLength(1)
    expect(readerCanvases(document, null)).toHaveLength(0)
  })
})

describe('enterDegraded', () => {
  it('隱藏導覽列、留言、推薦、下載提示、廣告、側欄與頁尾', () => {
    enter()
    for (const selector of [
      '.top-nav',
      '#comment-list',
      '.Recommend-box',
      '.app-download',
      'iframe',
      'aside',
      'footer',
    ]) {
      expect(hidden(document.querySelector(selector)), selector).toBe(true)
    }
  })

  it('canvas 與其祖先不被隱藏，即使祖先符合干擾選擇器', () => {
    document.querySelector('main')!.className = 'comment-area'
    enter()
    expect(hidden(document.querySelector('main'))).toBe(false)
    for (const canvas of document.querySelectorAll('canvas')) expect(hidden(canvas)).toBe(false)
    expect(document.querySelector('main')!.hasAttribute(KEEP_ATTR)).toBe(true)
  })

  it('canvas 本身完全不被改動', () => {
    const before = [...document.querySelectorAll('canvas')].map((c) => c.outerHTML)
    enter()
    expect([...document.querySelectorAll('canvas')].map((c) => c.outerHTML)).toEqual(before)
  })

  it('套用適配器的 purifySelectors', () => {
    enter(['.site-bar'])
    expect(hidden(document.querySelector('.site-bar'))).toBe(true)
  })

  it('背景換成深色 #121215', () => {
    enter()
    expect(document.documentElement.hasAttribute(DEGRADED_ATTR)).toBe(true)
    expect(getComputedStyle(document.body).backgroundColor).toBe('rgb(18, 18, 21)')
  })

  it('退出後樣式與屬性完全移除，原站 DOM 與進入前相同', () => {
    const before = document.documentElement.outerHTML
    enter(['.site-bar']).exit()
    expect(document.querySelectorAll('style[data-comicflow]')).toHaveLength(0)
    expect(document.querySelectorAll(`[${KEEP_ATTR}]`)).toHaveLength(0)
    expect(document.documentElement.hasAttribute(DEGRADED_ATTR)).toBe(false)
    expect(document.documentElement.outerHTML).toBe(before)
    expect(hidden(document.querySelector('.top-nav'))).toBe(false)
  })

  it('重複退出不出錯', () => {
    const h = enter()
    h.exit()
    expect(() => h.exit()).not.toThrow()
  })
})

describe('degradeCss', () => {
  it('每個選擇器各自一條規則，排除保留元素與 canvas', () => {
    const css = degradeCss(['header', '.a, .b'])
    expect(css).toContain(
      `:is(header):not([${KEEP_ATTR}]):not(canvas) { display: none !important; }`,
    )
    expect(css).toContain(`:is(.a, .b):not([${KEEP_ATTR}]):not(canvas)`)
  })
})
