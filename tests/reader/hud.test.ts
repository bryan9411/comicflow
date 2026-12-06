import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS, type Settings } from '@/src/core/settings-schema'
import type { ChapterData } from '@/src/core/types'
import {
  createHud,
  formatBadgePages,
  formatChapterLabel,
  formatPageLabel,
  HUD_IDLE_DELAY,
  HUD_ZONE_HEIGHT,
  inHudZone,
  modePrefix,
  splitDigits,
  type Hud,
} from '@/src/reader/hud'
import { PAGE_CHANGE_EVENT } from '@/src/reader/layouts/types'

describe('formatPageLabel', () => {
  it('單頁顯示一個頁碼（從 1 起）', () => {
    expect(formatPageLabel([14], 18)).toBe('P. 15 / 18')
  })

  it('雙頁顯示頁碼範圍，順序不影響', () => {
    expect(formatPageLabel([13, 14], 18)).toBe('P. 14–15 / 18')
    expect(formatPageLabel([14, 13], 18)).toBe('P. 14–15 / 18')
  })

  it('雙頁並排的跨頁寬圖與落單頁只有一頁', () => {
    expect(formatPageLabel([17], 18)).toBe('P. 18 / 18')
  })

  it('還沒有目前頁時以破折號佔位', () => {
    expect(formatPageLabel([], 18)).toBe('P. – / 18')
  })
})

describe('formatBadgePages', () => {
  it('顯示目前頁（從 1 起）與總頁數', () => {
    expect(formatBadgePages([2], 18)).toBe('3 / 18')
  })

  it('還沒有目前頁時以破折號佔位', () => {
    expect(formatBadgePages([], 18)).toBe('– / 18')
  })
})

describe('modePrefix', () => {
  it('只有條漫加「條漫捲動」', () => {
    expect(modePrefix('strip')).toBe('條漫捲動')
    expect(modePrefix('single')).toBeNull()
    expect(modePrefix('spread')).toBeNull()
  })
})

describe('formatChapterLabel', () => {
  it('作品名與話數以「·」連接', () => {
    expect(formatChapterLabel({ title: '黑色五葉草', chapterLabel: '第 352 話' })).toBe(
      '黑色五葉草 · 第 352 話',
    )
  })

  it('沒有話數時只顯示作品名', () => {
    expect(formatChapterLabel({ title: '測試漫畫' })).toBe('測試漫畫')
  })
})

describe('splitDigits', () => {
  it('把數字切成等寬段落', () => {
    expect(splitDigits('第352话')).toEqual([
      { text: '第', mono: false },
      { text: '352', mono: true },
      { text: '话', mono: false },
    ])
  })

  it('小數話數視為一段數字', () => {
    expect(splitDigits('第 10.5 話')).toEqual([
      { text: '第 ', mono: false },
      { text: '10.5', mono: true },
      { text: ' 話', mono: false },
    ])
  })

  it('沒有數字時整段為一般文字', () => {
    expect(splitDigits('番外篇')).toEqual([{ text: '番外篇', mono: false }])
  })
})

describe('inHudZone', () => {
  it('視窗下方 160px 內才算', () => {
    expect(inHudZone(1000 - HUD_ZONE_HEIGHT, 1000)).toBe(true)
    expect(inHudZone(999, 1000)).toBe(true)
    expect(inHudZone(1000 - HUD_ZONE_HEIGHT - 1, 1000)).toBe(false)
  })
})

describe('createHud', () => {
  const CHAPTER: ChapterData = {
    title: '黑色五葉草',
    chapterLabel: '第 352 話',
    pages: Array.from({ length: 18 }, (_, index) => ({
      index,
      src: `https://example.com/${index}.jpg`,
    })),
    source: 'adapter',
  }

  let container: HTMLElement
  let viewport: HTMLElement
  let hud: Hud | null = null
  const onNavigate = vi.fn()

  function setup(settings: Partial<Settings> = {}): Hud {
    hud = createHud(viewport, CHAPTER, { ...DEFAULT_SETTINGS, ...settings }, { onNavigate })
    return hud
  }

  function pageChange(pages: number[]): void {
    viewport.dispatchEvent(new CustomEvent(PAGE_CHANGE_EVENT, { detail: { pages } }))
  }

  function moveMouse(clientY: number): void {
    document.dispatchEvent(new MouseEvent('mousemove', { clientY }))
  }

  const bottom = () => window.innerHeight - 10
  const top = () => 10
  const text = (selector: string) => hud!.element.querySelector(selector)!.textContent
  const buttons = () => [...hud!.element.querySelectorAll('button')]

  beforeEach(() => {
    vi.useFakeTimers()
    container = document.createElement('div')
    viewport = document.createElement('div')
    container.append(viewport)
    document.body.append(container)
    onNavigate.mockClear()
  })

  afterEach(() => {
    hud?.destroy()
    hud = null
    container.remove()
    vi.useRealTimers()
  })

  it('放在 viewport 旁邊，不放進捲動容器', () => {
    setup()
    expect(hud!.element.parentNode).toBe(container)
    expect(viewport.contains(hud!.element)).toBe(false)
    expect(container.querySelector('style')?.textContent).toContain('.cf-hud')
  })

  it('顯示作品名與話數，話數數字用等寬字', () => {
    setup()
    expect(text('.cf-hud-chapter')).toBe('黑色五葉草 · 第 352 話')
    expect(hud!.element.querySelector('.cf-hud-episode .cf-mono')!.textContent).toBe('352')
  })

  it('條漫：頁數前加「條漫捲動 ·」並隨 pagechange 更新', () => {
    setup({ mode: 'strip' })
    pageChange([14])
    expect(text('.cf-hud-progress')).toBe('條漫捲動 · P. 15 / 18')
  })

  it('單頁與雙頁不加模式說明', () => {
    setup({ mode: 'spread' })
    pageChange([13, 14])
    expect(text('.cf-hud-progress')).toBe('P. 14–15 / 18')
    hud!.update({ ...DEFAULT_SETTINGS, mode: 'single' })
    pageChange([14])
    expect(text('.cf-hud-progress')).toBe('P. 15 / 18')
    expect(hud!.element.querySelector<HTMLElement>('.cf-hud-mode')!.hidden).toBe(true)
  })

  describe('條漫右上角常駐頁碼', () => {
    const badge = () => container.querySelector<HTMLElement>('.cf-badge')!

    it('條漫顯示話數與頁數，數字用等寬字，隨 pagechange 更新', () => {
      setup({ mode: 'strip' })
      pageChange([2])
      expect(badge().hidden).toBe(false)
      expect(badge().textContent).toBe('第 352 話 · 3 / 18')
      expect(badge().querySelector('.cf-badge-episode .cf-mono')!.textContent).toBe('352')
      expect(badge().querySelector('.cf-badge-pages')!.classList).toContain('cf-mono')
      pageChange([9])
      expect(badge().textContent).toBe('第 352 話 · 10 / 18')
    })

    it('沒有話數時只顯示頁數', () => {
      hud = createHud(
        viewport,
        { ...CHAPTER, chapterLabel: undefined },
        { ...DEFAULT_SETTINGS, mode: 'strip' },
        { onNavigate },
      )
      pageChange([0])
      expect(badge().textContent).toBe('1 / 18')
    })

    it('不隨 HUD 淡出，單頁與雙頁隱藏，切回條漫再顯示', () => {
      setup({ mode: 'strip' })
      vi.advanceTimersByTime(HUD_IDLE_DELAY)
      expect(hud!.visible).toBe(false)
      expect(badge().hidden).toBe(false)
      hud!.update({ ...DEFAULT_SETTINGS, mode: 'single' })
      expect(badge().hidden).toBe(true)
      hud!.update({ ...DEFAULT_SETTINGS, mode: 'strip' })
      expect(badge().hidden).toBe(false)
    })

    it('放在 viewport 旁邊，destroy 時一併移除', () => {
      setup({ mode: 'strip' })
      expect(badge().parentNode).toBe(container)
      hud!.destroy()
      hud = null
      expect(container.querySelector('.cf-badge')).toBeNull()
    })
  })

  it('按鈕與 ←／→ 鍵一致：RTL 時左邊是下一頁', () => {
    setup({ mode: 'spread', direction: 'rtl' })
    const [left, right] = buttons()
    expect(left!.getAttribute('aria-label')).toBe('下一頁')
    left!.click()
    expect(onNavigate).toHaveBeenLastCalledWith('next')
    right!.click()
    expect(onNavigate).toHaveBeenLastCalledWith('prev')

    hud!.update({ ...DEFAULT_SETTINGS, mode: 'spread', direction: 'ltr' })
    expect(left!.getAttribute('aria-label')).toBe('上一頁')
    left!.click()
    expect(onNavigate).toHaveBeenLastCalledWith('prev')
  })

  it('條漫的按鈕不受方向影響', () => {
    setup({ mode: 'strip', direction: 'rtl' })
    buttons()[1]!.click()
    expect(onNavigate).toHaveBeenLastCalledWith('next')
  })

  describe('自動淡出', () => {
    it('進入時顯示，靜止 2 秒後淡出', () => {
      setup()
      expect(hud!.visible).toBe(true)
      vi.advanceTimersByTime(HUD_IDLE_DELAY - 1)
      expect(hud!.visible).toBe(true)
      vi.advanceTimersByTime(1)
      expect(hud!.visible).toBe(false)
      expect(hud!.element.hasAttribute('data-hidden')).toBe(true)
    })

    it('在下方區域移動時保持顯示，停下 2 秒後淡出', () => {
      setup()
      vi.advanceTimersByTime(HUD_IDLE_DELAY)
      moveMouse(bottom())
      expect(hud!.visible).toBe(true)
      vi.advanceTimersByTime(HUD_IDLE_DELAY - 500)
      moveMouse(bottom())
      vi.advanceTimersByTime(HUD_IDLE_DELAY - 500)
      expect(hud!.visible).toBe(true)
      vi.advanceTimersByTime(500)
      expect(hud!.visible).toBe(false)
    })

    it('離開下方區域立即淡出', () => {
      setup()
      moveMouse(top())
      expect(hud!.visible).toBe(false)
    })

    it('滑鼠移出視窗時淡出', () => {
      setup()
      document.dispatchEvent(new MouseEvent('mouseout', { relatedTarget: null }))
      expect(hud!.visible).toBe(false)
    })

    it('按翻頁鍵（reveal）時淡入並重新計時', () => {
      setup()
      moveMouse(top())
      hud!.reveal()
      expect(hud!.visible).toBe(true)
      vi.advanceTimersByTime(HUD_IDLE_DELAY)
      expect(hud!.visible).toBe(false)
    })

    it('滑鼠停在 HUD 上時不淡出', () => {
      setup()
      hud!.element.dispatchEvent(new MouseEvent('mouseenter'))
      vi.advanceTimersByTime(HUD_IDLE_DELAY * 3)
      expect(hud!.visible).toBe(true)
      hud!.element.dispatchEvent(new MouseEvent('mouseleave'))
      vi.advanceTimersByTime(HUD_IDLE_DELAY)
      expect(hud!.visible).toBe(false)
    })

    it('關閉 hudAutoHide 時一直顯示', () => {
      setup({ hudAutoHide: false })
      vi.advanceTimersByTime(HUD_IDLE_DELAY * 3)
      moveMouse(top())
      expect(hud!.visible).toBe(true)
    })

    it('開關即時切換', () => {
      setup({ hudAutoHide: false })
      hud!.update({ ...DEFAULT_SETTINGS, hudAutoHide: true })
      vi.advanceTimersByTime(HUD_IDLE_DELAY)
      expect(hud!.visible).toBe(false)
    })
  })

  it('destroy 移除元素與監聽', () => {
    setup()
    const el = hud!.element
    hud!.destroy()
    hud = null
    expect(el.isConnected).toBe(false)
    expect(container.querySelector('style')).toBeNull()
    pageChange([3]) // 不應拋錯
    vi.advanceTimersByTime(HUD_IDLE_DELAY)
  })
})
