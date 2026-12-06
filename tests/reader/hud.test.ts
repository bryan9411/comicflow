import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS, type Settings } from '@/src/core/settings-schema'
import type { ChapterData } from '@/src/core/types'
import {
  createHud,
  formatBadgePages,
  formatChapterLabel,
  formatJumpLabel,
  formatNextReady,
  formatPageLabel,
  HUD_IDLE_DELAY,
  HUD_ZONE_HEIGHT,
  inHudZone,
  modePrefix,
  splitDigits,
  type Hud,
  type HudOptions,
} from '@/src/reader/hud'
import { PAGE_CHANGE_EVENT } from '@/src/reader/layouts/types'
import { NEXT_CHAPTER_EVENT, type NextChapterStatus } from '@/src/preload/next-chapter'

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

describe('下一話文字', () => {
  it('就緒提示用話數，沒有話數時為「下一話」', () => {
    expect(formatNextReady({ label: '第 353 話' })).toBe('第 353 話就緒')
    expect(formatNextReady({})).toBe('下一話就緒')
  })

  it('換話按鈕：就緒時「秒開跳轉」，其他狀態「前往」', () => {
    expect(formatJumpLabel({ label: '第 353 話', state: 'ready' })).toBe('秒開跳轉第 353 話')
    expect(formatJumpLabel({ label: '第 353 話', state: 'failed' })).toBe('前往第 353 話')
    expect(formatJumpLabel({ state: 'idle' })).toBe('前往下一話')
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

  function setup(
    settings: Partial<Settings> = {},
    options: Omit<HudOptions, 'onNavigate'> = {},
  ): Hud {
    hud = createHud(
      viewport,
      CHAPTER,
      { ...DEFAULT_SETTINGS, ...settings },
      { onNavigate, ...options },
    )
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
  const buttons = () => [...hud!.element.querySelectorAll<HTMLButtonElement>('.cf-hud-btn')]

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

  describe('下一話', () => {
    const NEXT: NextChapterStatus = {
      url: 'https://example.com/353',
      label: '第 353 話',
      state: 'prefetching',
    }
    const LAST = CHAPTER.pages.length - 1
    const ready = () => hud!.element.querySelector<HTMLElement>('.cf-hud-ready')!
    const jump = () => hud!.element.querySelector<HTMLButtonElement>('.cf-hud-jump')!

    function nextChange(status: NextChapterStatus): void {
      viewport.dispatchEvent(new CustomEvent(NEXT_CHAPTER_EVENT, { detail: status }))
    }

    it('預取完成才顯示就緒提示，話數數字用等寬字', () => {
      setup({}, { nextChapter: NEXT })
      pageChange([10])
      expect(ready().hidden).toBe(true)
      nextChange({ ...NEXT, state: 'ready' })
      expect(ready().hidden).toBe(false)
      expect(ready().textContent).toBe('第 353 話就緒')
      expect(ready().querySelector('.cf-mono')!.textContent).toBe('353')
      expect(ready().querySelector('.cf-hud-dot')).not.toBeNull()
    })

    it('預取失敗不顯示就緒提示', () => {
      setup({}, { nextChapter: { ...NEXT, state: 'ready' } })
      nextChange({ ...NEXT, state: 'failed' })
      expect(ready().hidden).toBe(true)
    })

    it('建立時已就緒（退出再進入、切換模式）直接顯示', () => {
      setup({}, { nextChapter: { ...NEXT, state: 'ready' } })
      expect(ready().hidden).toBe(false)
    })

    it('最後一頁才顯示換話按鈕，點擊呼叫 onNextChapter', () => {
      const onNextChapter = vi.fn()
      setup({}, { nextChapter: { ...NEXT, state: 'ready' }, onNextChapter })
      pageChange([LAST - 1])
      expect(jump().hidden).toBe(true)
      pageChange([LAST])
      expect(jump().hidden).toBe(false)
      expect(jump().textContent).toBe('秒開跳轉第 353 話')
      // 按鈕本身已表示就緒，不重複顯示就緒文字
      expect(ready().hidden).toBe(true)
      jump().click()
      expect(onNextChapter).toHaveBeenCalledTimes(1)
      pageChange([LAST - 1])
      expect(jump().hidden).toBe(true)
      expect(ready().hidden).toBe(false)
    })

    it('雙頁並排包含最後一頁也算', () => {
      setup({ mode: 'spread' }, { nextChapter: NEXT })
      pageChange([LAST - 1, LAST])
      expect(jump().hidden).toBe(false)
    })

    it('尚未就緒時按鈕為「前往」且不帶琥珀點', () => {
      setup({}, { nextChapter: { ...NEXT, state: 'failed' } })
      pageChange([LAST])
      expect(jump().textContent).toBe('前往第 353 話')
      expect(jump().querySelector<HTMLElement>('.cf-hud-dot')!.hidden).toBe(true)
    })

    it('沒有下一話時最後一頁不顯示按鈕', () => {
      setup()
      pageChange([LAST])
      expect(jump().hidden).toBe(true)
      expect(ready().hidden).toBe(true)
    })

    it('到最後一頁時淡入並固定顯示，離開後恢復自動淡出', () => {
      setup({}, { nextChapter: NEXT })
      vi.advanceTimersByTime(HUD_IDLE_DELAY)
      expect(hud!.visible).toBe(false)
      pageChange([LAST])
      expect(hud!.visible).toBe(true)
      vi.advanceTimersByTime(HUD_IDLE_DELAY * 2)
      moveMouse(top())
      expect(hud!.visible).toBe(true)
      pageChange([LAST - 1])
      expect(hud!.visible).toBe(true)
      vi.advanceTimersByTime(HUD_IDLE_DELAY)
      expect(hud!.visible).toBe(false)
    })

    it('停在最後一頁時才拿到下一話，也會淡入', () => {
      setup()
      pageChange([LAST])
      vi.advanceTimersByTime(HUD_IDLE_DELAY)
      expect(hud!.visible).toBe(false)
      nextChange({ ...NEXT, state: 'ready' })
      expect(hud!.visible).toBe(true)
      expect(jump().hidden).toBe(false)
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
    viewport.dispatchEvent(new CustomEvent(NEXT_CHAPTER_EVENT, { detail: { url: 'x', state: 'ready' } }))
    vi.advanceTimersByTime(HUD_IDLE_DELAY)
  })
})
