# slice-6-1 端對端測試

> 階段：slice-6 品質與上架
> 上一個子切片：slice-5-2 下一話預取與換話｜下一個子切片：slice-6-2 上架準備

## 目標

用 Playwright 在真實 Chromium 載入擴充套件，對本機測試頁跑一次完整流程，防止之後修改把主要功能弄壞。

## 必讀

無

## 完成條件

- `pnpm test:e2e` 在本機通過，涵蓋：進入閱讀器、三種模式切換、翻頁快捷鍵、換話後自動重新進入。

---

## Commits

### 6-1-01 test: Playwright 載入擴充套件的端對端測試
- **UI**：否
- **預計檔案**（7）：`package.json`、`playwright.config.ts`、`tests/e2e/extension.ts`、`tests/e2e/reader.spec.ts`、`dev/fixtures/chapter-1.html`、`dev/fixtures/chapter-2.html`、`wxt.config.ts`
- **實作重點**：
  - 安裝 `@playwright/test`；script `test:e2e`：先 `wxt build --mode e2e` 再 `playwright test`。
  - 因為 Playwright 無法點擊工具列圖示觸發 activeTab，`wxt.config.ts` 只在 `mode === 'e2e'` 時額外加入 `host_permissions: ['http://localhost:5174/*']`；正式建置**絕不**包含。測試開始時由 service worker 把 `http://localhost:5174` 寫入 site-registry 並 `syncContentScripts()`，走「已記住網站」路徑。
  - `tests/e2e/extension.ts`：以 `chromium.launchPersistentContext` 帶 `--disable-extensions-except`／`--load-extension` 載入 `.output/chrome-mv3-e2e/`，取得 service worker 與 extension id；`webServer` 啟動 `pnpm dev:fixtures`。
  - `chapter-1.html`、`chapter-2.html`：各 8 張本機產生的佔位圖、互相以「下一話」連結，第 5 張為寬圖。
  - `reader.spec.ts`：進入閱讀器（host 元素存在、背景 `#121215`）→ 透過 `chrome.storage.local` 切換三種模式並檢查 DOM → 雙頁模式第 5 張單獨置中 → 按 → 到最後一頁再按 → 換到 chapter-2 並自動進入 → Esc 後原頁面還原。
- **驗證**：`pnpm test:e2e` 通過；`pnpm build` 產生的正式 manifest 不含 `host_permissions`（測試中加一條斷言讀取 `.output/chrome-mv3/manifest.json`）。
