import preact from '@preact/preset-vite'
import { defineConfig } from 'wxt'

export default defineConfig({
  browser: 'chrome',
  manifestVersion: 3,
  vite: () => ({
    plugins: [preact()],
  }),
  manifest: {
    name: 'ComicFlow',
    description: '線上漫畫純淨閱讀：條漫、單頁、雙頁並排與秒開換話',
    // 以 116 為下限：使用到的 scripting.registerContentScripts、storage.session 等 MV3 API 均已穩定。
    minimum_chrome_version: '116',
    permissions: ['activeTab', 'scripting', 'storage'],
    // 安裝時不顯示警告；只在使用者按「記住此網站」時針對單一網站來源請求。
    optional_host_permissions: ['https://*/*', 'http://*/*'],
    // icons 由 WXT 從 public/icon/ 自動帶入；工具列圖示需另外指定。
    action: {
      default_icon: {
        16: 'icon/16.png',
        32: 'icon/32.png',
        48: 'icon/48.png',
        128: 'icon/128.png',
      },
    },
  },
})
