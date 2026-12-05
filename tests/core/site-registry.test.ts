import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeBrowser } from 'wxt/testing/fake-browser'
import { originPattern, siteOriginOf } from '@/src/core/permissions'
import {
  READER_SCRIPT_FILE,
  READER_SCRIPT_ID,
  clearRule,
  forgetSite,
  forgetSiteWithPermission,
  getRule,
  getSite,
  listRememberedSites,
  readRemembered,
  rememberSite,
  rememberSiteWithPermission,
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

  it('一般同步不修正紀錄（Popup 正在等權限對話框時不能清掉）', async () => {
    await rememberSite(MANHUAREN, 1000)
    await syncContentScripts()
    expect(await getSite(MANHUAREN)).toEqual({ remembered: true, rememberedAt: 1000 })
    expect(register).not.toHaveBeenCalled()
  })

  it('reconcile：已記住但沒有權限的網站改為未記住，有權限的照常註冊', async () => {
    await rememberSite(MANHUAREN, 1000)
    await rememberSite(OTHER, 2000)
    granted.add('https://example.com/*')

    await syncContentScripts({ reconcile: true })

    expect(await getSite(MANHUAREN)).toEqual({ remembered: false, rememberedAt: 1000 })
    expect(await listRememberedSites()).toEqual([OTHER])
    expect(register).toHaveBeenCalledWith([
      expect.objectContaining({ matches: ['https://example.com/*'] }),
    ])
  })

  it('reconcile：從 Chrome 設定移除權限後取消註冊並改為未記住', async () => {
    await rememberSite(MANHUAREN)
    granted.add('https://www.manhuaren.com/*')
    await syncContentScripts()
    expect(registered).toBe(true)

    granted.clear()
    await syncContentScripts({ reconcile: true })

    expect(unregister).toHaveBeenCalledWith({ ids: [READER_SCRIPT_ID] })
    expect(await listRememberedSites()).toEqual([])
  })

  it('同時觸發時依序執行，不重複註冊', async () => {
    await rememberSite(MANHUAREN)
    granted.add('https://www.manhuaren.com/*')

    await Promise.all([syncContentScripts(), syncContentScripts(), syncContentScripts()])

    expect(register).toHaveBeenCalledTimes(1)
    expect(update).toHaveBeenCalledTimes(2)
  })
})

describe('以實際權限為準', () => {
  let granted: Set<string>
  let calls: string[]
  let requestResult: () => Promise<boolean>
  let removeImpl: (pattern: string) => Promise<boolean>
  const PATTERN = 'https://www.manhuaren.com/*'

  beforeEach(() => {
    vi.restoreAllMocks()
    fakeBrowser.reset()
    granted = new Set()
    calls = []
    requestResult = async () => true
    removeImpl = async (pattern) => granted.delete(pattern)

    const permissions = fakeBrowser.permissions as unknown as Record<string, unknown>
    permissions.contains = async ({ origins }: { origins: string[] }) =>
      origins.every((o) => granted.has(o))
    permissions.request = ({ origins }: { origins: string[] }) => {
      calls.push('request')
      return requestResult().then((ok) => {
        if (ok) origins.forEach((o) => granted.add(o))
        return ok
      })
    }
    permissions.remove = ({ origins }: { origins: string[] }) => removeImpl(origins[0]!)
    const local = fakeBrowser.storage.local
    const get = local.get.bind(local)
    vi.spyOn(local, 'get').mockImplementation((...args: Parameters<typeof local.get>) => {
      calls.push('storage')
      return get(...args)
    })
  })

  it('readRemembered：已記住但沒有權限時修正為未記住', async () => {
    await rememberSite(MANHUAREN, 1000)
    expect(await readRemembered(MANHUAREN)).toBe(false)
    expect(await getSite(MANHUAREN)).toEqual({ remembered: false, rememberedAt: 1000 })
  })

  it('readRemembered：已記住且有權限時為記住；沒有紀錄時為未記住', async () => {
    await rememberSite(MANHUAREN, 1000)
    granted.add(PATTERN)
    expect(await readRemembered(MANHUAREN)).toBe(true)
    expect(await readRemembered(OTHER)).toBe(false)
    expect(await getSite(OTHER)).toBeUndefined()
  })

  it('記住：權限請求在讀寫紀錄之前同步發出，取得權限後記住', async () => {
    const result = rememberSiteWithPermission(MANHUAREN, 1000)
    expect(calls[0]).toBe('request')
    expect(await result).toEqual({ remembered: true })
    expect(await getSite(MANHUAREN)).toEqual({ remembered: true, rememberedAt: 1000 })
  })

  it('記住：使用者拒絕權限時改回未記住並回報 denied', async () => {
    await saveRule(MANHUAREN, { containerSelector: '#a', imageSelector: 'img' })
    requestResult = async () => false
    expect(await rememberSiteWithPermission(MANHUAREN, 1000)).toEqual({
      remembered: false,
      error: 'denied',
    })
    expect(await getSite(MANHUAREN)).toMatchObject({ remembered: false })
    expect(await getRule(MANHUAREN)).toBeDefined()
  })

  it('記住：權限請求失敗（例如沒有使用者手勢）視同拒絕', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    requestResult = () =>
      Promise.reject(new Error('This function must be called during a user gesture'))
    expect(await rememberSiteWithPermission(MANHUAREN)).toEqual({
      remembered: false,
      error: 'denied',
    })
    expect(await listRememberedSites()).toEqual([])
  })

  it('忘記：移除權限後改為未記住，保留自訂規則', async () => {
    await rememberSite(MANHUAREN, 1000)
    await saveRule(MANHUAREN, { containerSelector: '#a', imageSelector: 'img' })
    granted.add(PATTERN)

    expect(await forgetSiteWithPermission(MANHUAREN)).toEqual({ remembered: false })
    expect(granted.has(PATTERN)).toBe(false)
    expect(await getSite(MANHUAREN)).toMatchObject({ remembered: false })
    expect(await getRule(MANHUAREN)).toBeDefined()
  })

  it('忘記：權限移除失敗時維持記住並回報 remove-failed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await rememberSite(MANHUAREN, 1000)
    granted.add(PATTERN)
    removeImpl = () => Promise.reject(new Error('remove failed'))

    expect(await forgetSiteWithPermission(MANHUAREN)).toEqual({
      remembered: true,
      error: 'remove-failed',
    })
    expect(await getSite(MANHUAREN)).toEqual({ remembered: true, rememberedAt: 1000 })
  })

  it('忘記：權限還在但紀錄是未記住時，紀錄改回與權限一致', async () => {
    granted.add(PATTERN)
    removeImpl = async () => false

    expect(await forgetSiteWithPermission(MANHUAREN)).toEqual({
      remembered: true,
      error: 'remove-failed',
    })
    expect(await listRememberedSites()).toEqual([MANHUAREN])
  })
})
