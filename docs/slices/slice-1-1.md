# slice-1-1 專案骨架

> 階段：slice-1 技術驗證與專案骨架
> 上一個子切片：無｜下一個子切片：slice-1-2 技術驗證原型

## 目標

建立能 `pnpm dev` 啟動、在 Chrome 載入的 WXT ＋ TypeScript 擴充套件骨架，並備齊 lint、typecheck、test 指令，讓之後每個 Commit 都能自動驗證。

## 必讀

- `CLAUDE.md` 的「產品規則」「技術與慣例」「常用指令」（已自動載入）

## 完成條件

- `pnpm install && pnpm build` 成功，`.output/chrome-mv3/manifest.json` 為 MV3。
- `pnpm lint`、`pnpm typecheck`、`pnpm test` 皆通過。

---

## Commits

### 1-1-01 chore: 建立 WXT + TypeScript 專案骨架
- **UI**：否
- **預計檔案**（7）：`package.json`、`wxt.config.ts`、`tsconfig.json`、`.gitignore`、`entrypoints/background.ts`、`entrypoints/reader.content.ts`、`README.md`（不計入：`pnpm-lock.yaml`、`.wxt/` 產生檔）
- **實作重點**：
  - 以 pnpm 安裝 `wxt`、`typescript`；`package.json` scripts：`dev`（`wxt`）、`build`（`wxt build`）、`postinstall`（`wxt prepare`）。
  - `wxt.config.ts`：`manifest.name = 'ComicFlow'`、`description = '線上漫畫純淨閱讀：條漫、單頁、雙頁並排與秒開換話'`、`permissions: ['activeTab', 'scripting', 'storage']`；只輸出 Chrome（`browser: 'chrome'`、`manifestVersion: 3`）。**不要**加 `host_permissions`。
  - `tsconfig.json` 繼承 `./.wxt/tsconfig.json`，開啟 `strict`。
  - `entrypoints/background.ts`：`defineBackground(() => {})` 空殼。
  - `entrypoints/reader.content.ts`：`defineContentScript({ registration: 'runtime', main() { console.info('[ComicFlow] reader injected') } })`，確保不會被 WXT 加進 manifest 的靜態 `content_scripts`。
  - `.gitignore`：已存在（內含 `docs/PROMPT.md`，必須保留），在後面追加 `node_modules`、`.output`、`.wxt`、`*.zip`、`.DS_Store`。
  - `README.md`：一句介紹、開發指令、載入未封裝擴充套件的步驟。
- **驗證**：`pnpm build` 成功；檢查 `.output/chrome-mv3/manifest.json` 只有上述三個 permissions、沒有 `content_scripts` 與 `host_permissions`。

### 1-1-02 chore: 加入 ESLint、Prettier、Vitest 與檢查指令
- **UI**：否
- **預計檔案**（5）：`package.json`、`eslint.config.js`、`.prettierrc.json`、`vitest.config.ts`、`tests/smoke.test.ts`
- **實作重點**：
  - ESLint flat config（`typescript-eslint` recommended）；Prettier：單引號、無分號、`printWidth: 100`。
  - Vitest 使用 WXT 提供的 `WxtVitest()` 外掛，`environment: 'jsdom'`，測試檔放 `tests/**/*.test.ts`。
  - scripts：`lint`（`eslint .`）、`format`（`prettier -w .`）、`typecheck`（`tsc --noEmit`）、`test`（`vitest run`）。
  - `tests/smoke.test.ts`：用 `fakeBrowser`（`wxt/testing`）寫入再讀出 `storage.local`，確認測試環境可用。
- **驗證**：`pnpm lint && pnpm typecheck && pnpm test` 全部通過。
