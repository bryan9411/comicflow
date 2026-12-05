import {
  hasSitePermission,
  removeSitePermission,
  requestSitePermission,
  siteOriginOf,
} from '@/src/core/permissions'
import { READER_SCRIPT_FILE, forgetSite, getSite, rememberSite } from '@/src/core/site-registry'

const originEl = document.querySelector<HTMLParagraphElement>('#origin')!
const statusEl = document.querySelector<HTMLParagraphElement>('#status')!
const rememberEl = document.querySelector<HTMLInputElement>('#remember')!

const UNAVAILABLE = '此頁面無法使用 ComicFlow'

async function injectReader(tabId: number): Promise<void> {
  // 先在隔離世界標記來源，閱讀器腳本執行時讀取。
  await browser.scripting.executeScript({
    target: { tabId },
    func: () => {
      window.__comicflowInjectedBy = 'popup'
    },
  })
  await browser.scripting.executeScript({
    target: { tabId },
    files: [READER_SCRIPT_FILE],
  })
}

async function onRememberChange(origin: string, checked: boolean): Promise<void> {
  if (checked) {
    // permissions.request 必須在任何 await 之前呼叫才保有使用者手勢；
    // 紀錄先寫入，Popup 若因權限對話框被關閉，背景腳本仍能依權限變化完成註冊。
    const remembered = rememberSite(origin)
    const granted = await requestSitePermission(origin)
    await remembered
    if (!granted) {
      await forgetSite(origin)
      rememberEl.checked = false
    }
    return
  }
  await forgetSite(origin)
  await removeSitePermission(origin)
}

async function init(): Promise<void> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true })
  const origin = siteOriginOf(tab?.url)
  if (tab?.id === undefined || !origin) {
    statusEl.textContent = UNAVAILABLE
    return
  }
  originEl.textContent = origin

  try {
    await injectReader(tab.id)
    statusEl.textContent = '已在此分頁啟動'
  } catch (error) {
    console.error('[ComicFlow] 注入失敗', error)
    statusEl.textContent = UNAVAILABLE
    return
  }

  const site = await getSite(origin)
  rememberEl.checked = Boolean(site?.remembered) && (await hasSitePermission(origin))
  rememberEl.disabled = false
  rememberEl.addEventListener('change', () => {
    rememberEl.disabled = true
    onRememberChange(origin, rememberEl.checked)
      .catch((error: unknown) => {
        console.error('[ComicFlow] 更新記住此網站失敗', error)
        rememberEl.checked = !rememberEl.checked
      })
      .finally(() => {
        rememberEl.disabled = false
      })
  })
}

void init()
