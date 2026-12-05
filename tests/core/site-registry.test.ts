import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'
import { originPattern, siteOriginOf } from '@/src/core/permissions'
import {
  READER_SCRIPT_FILE,
  READER_SCRIPT_ID,
  clearRule,
  forgetSite,
  getRule,
  getSite,
  listRememberedSites,
  rememberSite,
  saveRule,
  syncContentScripts,
} from '@/src/core/site-registry'
import type { SiteRule } from '@/src/core/types'

const MANHUAREN = 'https://www.manhuaren.com'
const OTHER = 'https://example.com'

describe('permissions', () => {
  it('從網址取出 http／https 網站來源', () => {
    expect(siteOriginOf('https://www.manhuaren.com/m1377592/')).toBe(MANHUAREN)
    expect(siteOriginOf('http://localhost:5174/a.html')).toBe('http://localhost:5174')
    expect(siteOriginOf('chrome://extensions/')).toBeNull()
    expect(siteOriginOf('not a url')).toBeNull()
    expect(siteOriginOf(undefined)).toBeNull()
  })

  it('產生單一網站的 match pattern', () => {
    expect(originPattern('https://www.manhuaren.com/m1377592/')).toBe('https://www.manhuaren.com/*')
    expect(originPattern(MANHUAREN)).toBe('https://www.manhuaren.com/*')
    expect(originPattern('http://localhost:5174')).toBe('http://localhost/*')
  })
})

describe('site-registry', () => {
  beforeEach(() => {
    fakeBrowser.reset()
  })

  it('記住網站後可以讀出與列出', async () => {
    await rememberSite(MANHUAREN, 1000)
    expect(await getSite(MANHUAREN)).toEqual({ remembered: true, rememberedAt: 1000 })
    expect(await listRememberedSites()).toEqual([MANHUAREN])
  })

  it('忘記網站後保留紀錄但不再列出', async () => {
    await rememberSite(MANHUAREN, 1000)
    await rememberSite(OTHER, 2000)
    await forgetSite(MANHUAREN)
    expect(await getSite(MANHUAREN)).toEqual({ remembered: false, rememberedAt: 1000 })
    expect(await listRememberedSites()).toEqual([OTHER])
  })

  it('忘記不存在的網站不會建立紀錄', async () => {
    await forgetSite(OTHER)
    expect(await getSite(OTHER)).toBeUndefined()
  })
})

describe('自訂規則', () => {
  const RULE: SiteRule = {
    containerSelector: '#reader',
    imageSelector: ':scope > div.page-item img',
  }

  beforeEach(() => {
    fakeBrowser.reset()
  })

  it('未記住的網站也能存規則，且不會因此被記住', async () => {
    await saveRule(OTHER, RULE)
    expect(await getRule(OTHER)).toEqual(RULE)
    expect(await getSite(OTHER)).toEqual({ remembered: false, rememberedAt: 0, rule: RULE })
    expect(await listRememberedSites()).toEqual([])
  })

  it('記住、忘記網站都保留規則；清除規則保留記住狀態', async () => {
    await rememberSite(MANHUAREN, 1000)
    await saveRule(MANHUAREN, RULE)
    await rememberSite(MANHUAREN, 2000)
    expect(await getSite(MANHUAREN)).toEqual({ remembered: true, rememberedAt: 2000, rule: RULE })

    await forgetSite(MANHUAREN)
    expect(await getRule(MANHUAREN)).toEqual(RULE)

    await clearRule(MANHUAREN)
    expect(await getSite(MANHUAREN)).toEqual({ remembered: false, rememberedAt: 2000 })
  })

  it('新規則覆蓋舊規則；清除不存在的規則不會建立紀錄', async () => {
    await saveRule(OTHER, RULE)
    const next: SiteRule = { containerSelector: 'section.pages', imageSelector: ':scope > img' }
    await saveRule(OTHER, next)
    expect(await getRule(OTHER)).toEqual(next)

    await clearRule(MANHUAREN)
    expect(await getSite(MANHUAREN)).toBeUndefined()
  })
})

describe('syncContentScripts', () => {
  let granted: Set<string>
  let registered: boolean
  const register = vi.fn()
  const update = vi.fn()
  const unregister = vi.fn()

  beforeEach(() => {
    fakeBrowser.reset()
    granted = new Set()
    registered = false
    register.mockReset().mockImplementation(async () => {
      registered = true
    })
    update.mockReset().mockResolvedValue(undefined)
    unregister.mockReset().mockImplementation(async () => {
      registered = false
    })

    const permissions = fakeBrowser.permissions as unknown as Record<string, unknown>
    permissions.contains = async ({ origins }: { origins: string[] }) =>
      origins.every((o) => granted.has(o))
    const scripting = fakeBrowser.scripting as unknown as Record<string, unknown>
    scripting.getRegisteredContentScripts = async () =>
      registered ? [{ id: READER_SCRIPT_ID }] : []
    scripting.registerContentScripts = register
    scripting.updateContentScripts = update
    scripting.unregisterContentScripts = unregister
  })

  it('只註冊已記住且有權限的網站', async () => {
    await rememberSite(MANHUAREN)
    await rememberSite(OTHER)
    granted.add('https://www.manhuaren.com/*')

    await syncContentScripts()

    expect(register).toHaveBeenCalledWith([
      {
        id: READER_SCRIPT_ID,
        js: [READER_SCRIPT_FILE],
        matches: ['https://www.manhuaren.com/*'],
        runAt: 'document_idle',
        persistAcrossSessions: true,
      },
    ])
  })

  it('已註冊時改為更新', async () => {
    await rememberSite(MANHUAREN)
    granted.add('https://www.manhuaren.com/*')
    await syncContentScripts()
    await syncContentScripts()

    expect(register).toHaveBeenCalledTimes(1)
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('沒有可用網站時移除註冊', async () => {
    await rememberSite(MANHUAREN)
    granted.add('https://www.manhuaren.com/*')
    await syncContentScripts()

    await forgetSite(MANHUAREN)
    await syncContentScripts()

    expect(unregister).toHaveBeenCalledWith({ ids: [READER_SCRIPT_ID] })
  })

  it('沒有註冊也沒有網站時不呼叫任何註冊 API', async () => {
    await syncContentScripts()
    expect(register).not.toHaveBeenCalled()
    expect(unregister).not.toHaveBeenCalled()
  })

  it('同時觸發時依序執行，不重複註冊', async () => {
    await rememberSite(MANHUAREN)
    granted.add('https://www.manhuaren.com/*')

    await Promise.all([syncContentScripts(), syncContentScripts(), syncContentScripts()])

    expect(register).toHaveBeenCalledTimes(1)
    expect(update).toHaveBeenCalledTimes(2)
  })
})
