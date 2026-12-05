import { defineConfig } from 'wxt'

export default defineConfig({
  browser: 'chrome',
  manifestVersion: 3,
  manifest: {
    name: 'ComicFlow',
    description: '線上漫畫純淨閱讀：條漫、單頁、雙頁並排與秒開換話',
    permissions: ['activeTab', 'scripting', 'storage'],
  },
})
