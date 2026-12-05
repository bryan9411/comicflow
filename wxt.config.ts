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
    permissions: ['activeTab', 'scripting', 'storage'],
    // 安裝時不顯示警告；只在使用者按「記住此網站」時針對單一網站來源請求。
    optional_host_permissions: ['https://*/*', 'http://*/*'],
  },
})
