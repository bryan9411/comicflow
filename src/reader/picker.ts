/**
 * 指給我看：在原網頁上點一張漫畫圖，產生並儲存這個網站的自訂規則。
 *
 * 所有暫時元素都放在一個 Shadow DOM host 內（不攔截滑鼠的高亮框＋頂部提示條），
 * 結束時整個移除；不改動原站任何元素。
 *
 * 游標移動時用 `elementsFromPoint` 找最上層、寬度 ≥ 200px 的 `<img>`（略過蓋在圖上的透明元素），
 * 以 `buildRuleFromImage` 預估同組圖片一併高亮。點擊在 capture 階段攔下（不觸發原站連結），
 * 儲存規則後結束並回傳規則與張數；Esc 或提示條上的「取消」結束且不儲存。
 */

import { applyRule, buildRuleFromImage } from '@/src/adapters/custom-rule'
import { saveRule } from '@/src/core/site-registry'
import type { SiteRule } from '@/src/core/types'
import pickerCss from './picker.css?inline'

export const PICKER_HOST_TAG = 'comicflow-picker'
/** 寬度小於此值（px）的圖片不能點選（圖示、頭像、廣告小圖）。 */
export const PICKER_MIN_WIDTH = 200

export const PICKER_MESSAGE = '點一下漫畫圖片，ComicFlow 會記住這個網站的規則'
export const PICKER_NO_SRC_MESSAGE = '這張圖片還沒載入，等它出現後再點一次'
export const PICKER_SAVE_FAILED_MESSAGE = '無法儲存規則，請再點一次'

export interface PickResult {
  rule: SiteRule
  /** 規則在本頁找到的圖片張數（去除重複網址）。 */
  count: number
}

export interface PickerOptions {
  /** 規則儲存的網站來源（`https://example.com`）。 */
  origin: string
  /** 已儲存規則時呼叫；此時 picker 已結束。 */
  onPick(result: PickResult): void
  /** 按 Esc 或「取消」時呼叫；此時 picker 已結束。 */
  onCancel(): void
  baseUrl?: string
  /** 測試用替換。 */
  save?: (origin: string, rule: SiteRule) => Promise<void>
  hitTest?: (x: number, y: number) => Element[]
}

export interface Picker {
  readonly active: boolean
  /** 結束並移除所有暫時元素，不呼叫 `onPick`／`onCancel`。 */
  destroy(): void
}

/** 取點擊位置最上層、寬度夠大的 `<img>`；`elements` 由上到下排列。 */
export function pickableImageAt(
  elements: readonly Element[],
  minWidth: number = PICKER_MIN_WIDTH,
): HTMLImageElement | null {
  for (const el of elements) {
    if (el.localName !== 'img') continue
    if (el.getBoundingClientRect().width < minWidth) continue
    return el as HTMLImageElement
  }
  return null
}

/** 規則在頁面上選到的 `<img>` 元素（含尚未有網址的），依文件順序。 */
export function ruleImages(doc: Document, rule: SiteRule): HTMLImageElement[] {
  const found = new Set<HTMLImageElement>()
  try {
    for (const container of doc.querySelectorAll(rule.containerSelector)) {
      for (const el of container.querySelectorAll(rule.imageSelector)) {
        if (el.localName === 'img') found.add(el as HTMLImageElement)
      }
    }
  } catch {
    return []
  }
  return [...found]
}

interface Preview {
  img: HTMLImageElement
  rule: SiteRule
  group: HTMLImageElement[]
  count: number
}

const SVG_NS = 'http://www.w3.org/2000/svg'
/** Material Symbols Outlined：ads_click（與 Popup「指給我看」按鈕相同）。 */
const ADS_CLICK_PATH =
  'M468-240q-96-5-162-74t-66-166q0-100 70-170t170-70q97 0 166 66t74 162l-84-25q-13-54-56-88.5T480-640q-66 0-113 47t-47 113q0 57 34.5 100t88.5 56l25 84Zm48 158q-9 2-18 2h-18q-83 0-156-31.5T197-197q-54-54-85.5-127T80-480q0-83 31.5-156T197-763q54-54 127-85.5T480-880q83 0 156 31.5T763-763q54 54 85.5 127T880-480v18q0 9-2 18l-78-24v-12q0-134-93-227t-227-93q-134 0-227 93t-93 227q0 134 93 227t227 93h12l24 78Zm305 22L650-231 600-80 480-480l400 120-151 50 171 171-79 79Z'

/** 點選期間攔下的滑鼠事件，避免觸發原站的連結與翻頁。 */
const BLOCKED_EVENTS = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'auxclick'] as const

export function startPicker(doc: Document, options: PickerOptions): Picker {
  const {
    origin,
    onPick,
    onCancel,
    baseUrl = doc.baseURI,
    save = saveRule,
    hitTest = (x, y) => doc.elementsFromPoint(x, y),
  } = options
  const win = doc.defaultView ?? window

  const host = doc.createElement(PICKER_HOST_TAG)
  const shadow = host.attachShadow({ mode: 'open' })
  const style = doc.createElement('style')
  style.textContent = pickerCss

  const layer = doc.createElement('div')
  layer.className = 'cf-picker-layer'

  const bar = doc.createElement('div')
  bar.className = 'cf-picker-bar'
  bar.setAttribute('role', 'dialog')
  bar.setAttribute('aria-label', '指給我看')
  const icon = doc.createElementNS(SVG_NS, 'svg')
  icon.setAttribute('viewBox', '0 -960 960 960')
  icon.setAttribute('aria-hidden', 'true')
  const path = doc.createElementNS(SVG_NS, 'path')
  path.setAttribute('d', ADS_CLICK_PATH)
  icon.append(path)
  const message = doc.createElement('span')
  message.className = 'cf-picker-message'
  message.setAttribute('role', 'status')
  message.textContent = PICKER_MESSAGE
  const cancel = doc.createElement('button')
  cancel.type = 'button'
  cancel.className = 'cf-picker-cancel'
  const key = doc.createElement('kbd')
  key.textContent = 'Esc'
  cancel.append('取消', key)
  bar.append(icon, message, cancel)

  shadow.append(style, layer, bar)
  doc.documentElement.append(host)

  let active = true
  let preview: Preview | null = null
  let saving = false
  let pointer: { x: number; y: number } | null = null
  let frame = 0
  let boxes: HTMLElement[] = []
  let tag: HTMLElement | null = null

  function setMessage(text: string, warn = false): void {
    message.textContent = text
    bar.toggleAttribute('data-warn', warn)
  }

  function previewOf(img: HTMLImageElement): Preview {
    if (preview?.img === img) return preview
    const rule = buildRuleFromImage(img, baseUrl)
    const group = ruleImages(doc, rule)
    if (!group.includes(img)) group.push(img)
    return { img, rule, group, count: applyRule(doc, rule, baseUrl).length }
  }

  function clearBoxes(): void {
    for (const box of boxes) box.remove()
    boxes = []
    tag?.remove()
    tag = null
  }

  /** 依目前的預覽重畫高亮框（捲動、縮放視窗後位置會變）。 */
  function draw(): void {
    clearBoxes()
    if (!preview) return
    for (const img of preview.group) {
      const rect = img.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) continue
      if (rect.bottom < 0 || rect.top > win.innerHeight) continue
      const box = doc.createElement('div')
      box.className = img === preview.img ? 'cf-picker-box cf-picker-box--target' : 'cf-picker-box'
      box.style.cssText = `left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${rect.height}px`
      layer.append(box)
      boxes.push(box)
      if (img === preview.img) {
        const label = doc.createElement('div')
        label.className = 'cf-picker-tag'
        const count = doc.createElement('span')
        count.className = 'cf-picker-num'
        count.textContent = String(preview.count)
        label.append('同組 ', count, ' 張')
        // 圖片上緣捲出視窗時，標籤停在視窗內
        label.style.cssText = `left:${Math.max(rect.left, 0)}px;top:${Math.max(rect.top, 0)}px`
        tag = label
      }
    }
    if (tag) layer.append(tag)
  }

  function update(): void {
    frame = 0
    if (!active || !pointer) return
    const img = pickableImageAt(hitTest(pointer.x, pointer.y))
    preview = img ? previewOf(img) : null
    draw()
  }

  function schedule(): void {
    if (frame) return
    frame = win.requestAnimationFrame(update)
  }

  /** 事件是否發生在提示條（Shadow DOM 內）上：交給提示條自己處理。 */
  function fromPicker(event: Event): boolean {
    return event.composedPath().includes(host)
  }

  function onMove(event: MouseEvent): void {
    if (fromPicker(event)) return
    pointer = { x: event.clientX, y: event.clientY }
    schedule()
  }

  function block(event: Event): void {
    if (fromPicker(event)) return
    event.preventDefault()
    event.stopImmediatePropagation()
  }

  function onClick(event: MouseEvent): void {
    if (fromPicker(event)) return
    event.preventDefault()
    event.stopImmediatePropagation()
    if (event.button !== 0 || saving) return
    const img = pickableImageAt(hitTest(event.clientX, event.clientY))
    if (!img) return
    preview = previewOf(img)
    draw()
    const { rule, count } = preview
    if (count === 0) {
      setMessage(PICKER_NO_SRC_MESSAGE, true)
      return
    }
    saving = true
    save(origin, rule).then(
      () => {
        if (!active) return
        destroy()
        onPick({ rule, count })
      },
      (error: unknown) => {
        console.error('[ComicFlow] 儲存自訂規則失敗', error)
        saving = false
        if (active) setMessage(PICKER_SAVE_FAILED_MESSAGE, true)
      },
    )
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.key !== 'Escape' || event.defaultPrevented) return
    event.preventDefault()
    event.stopImmediatePropagation()
    cancelPick()
  }

  function cancelPick(): void {
    if (!active) return
    destroy()
    onCancel()
  }

  cancel.addEventListener('click', cancelPick)
  doc.addEventListener('mousemove', onMove, { capture: true, passive: true })
  doc.addEventListener('click', onClick, { capture: true })
  for (const type of BLOCKED_EVENTS) doc.addEventListener(type, block, { capture: true })
  win.addEventListener('keydown', onKeyDown, { capture: true })
  win.addEventListener('scroll', schedule, { capture: true, passive: true })
  win.addEventListener('resize', schedule, { passive: true })

  function destroy(): void {
    if (!active) return
    active = false
    if (frame) win.cancelAnimationFrame(frame)
    frame = 0
    doc.removeEventListener('mousemove', onMove, { capture: true })
    doc.removeEventListener('click', onClick, { capture: true })
    for (const type of BLOCKED_EVENTS) doc.removeEventListener(type, block, { capture: true })
    win.removeEventListener('keydown', onKeyDown, { capture: true })
    win.removeEventListener('scroll', schedule, { capture: true })
    win.removeEventListener('resize', schedule)
    host.remove()
  }

  return {
    get active() {
      return active
    },
    destroy,
  }
}
