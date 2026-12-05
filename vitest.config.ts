import { defineConfig } from 'vitest/config'
import { WxtVitest } from 'wxt/testing/vitest-plugin'

export default defineConfig({
  plugins: [WxtVitest()],
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.ts'],
    // 閱讀器樣式以 ?inline 放進 Shadow DOM，測試要拿到實際內容
    css: { include: [/src\/reader\/.+\.css/] },
  },
})
