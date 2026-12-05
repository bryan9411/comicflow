# slice-5-2 下一話預取與換話

> ⚠️ 預取方式（5-2-01）與換話後重新進入的做法（5-2-02）會在 **1-3-01** 依決策紀錄 `docs/design/001-*.md` 更新；實作前確認此註記已改為「已依 001 更新」。

> 階段：slice-5 預載與換話
> 上一個子切片：slice-5-1 節制預載｜下一個子切片：slice-6-1 端對端測試

## 目標

讀到本話尾聲時在背景預取下一話；換話時用實際網址跳轉（`location.assign`），靠瀏覽器快取達到秒開，跳轉後自動回到閱讀器同一模式的第一頁，且原網站閱讀紀錄正確更新。

## 必讀

- `docs/design/001-injection-image-source-and-chapter-switch.md` 的「預取方式」「注入與自動重新進入」兩節
- `docs/design/mockups/03-spread-and-next-chapter.html` 的下一話就緒卡片（grep `預載換話不漏記`）

## 完成條件

- 讀到最後 3 頁（或條漫進度 ≥ 80%）時開始預取下一話；HUD 顯示「第 353 話就緒」。
- 最後一頁再按下一頁，或點 HUD／Popup 的「秒開跳轉」，跳轉到下一話並自動進入閱讀器。
- 5-2-H1 確認漫畫人閱讀紀錄已更新到新的一話。

---

## Commits

### 5-2-01 feat: 下一話資源預取
- **UI**：否
- **預計檔案**（4）：`src/preload/next-chapter.ts`、`src/reader/controller.ts`、`src/adapters/generic.ts`、`tests/preload/next-chapter.test.ts`
- **實作重點**（暫定，1-3-01 會依 001 改寫）：
  - 觸發條件：分頁模式 `currentPage` 進入最後 3 頁；條漫捲動進度 ≥ 80%。每話只觸發一次。
  - 沒有 `nextUrl` 時不做事；`nextUrl` 必須與目前頁同源，否則不預取。
  - 預取文件：在 `document.head` 插入 `<link rel="prefetch" href="nextUrl" data-comicflow>`（或 001 決定的方式）。
  - 預取圖片：適配器有 `parseChapterHtml` 時，以 `fetch(nextUrl, { credentials: 'include' })` 取得 HTML 解析出前 `preloadCount` 張圖，交給一個獨立的 `createPreloadQueue`；通用引擎則用 `DOMParser` 解析後跑 `detectGeneric` 取前幾張。
  - 狀態：`idle → prefetching → ready | failed`，透過事件通知 HUD 與 `GET_STATUS`（新增 `nextChapter?: { label?: string; state }`）。
- **驗證**：`pnpm test`（觸發條件、同源檢查、狀態轉換，`fetch` 用 mock）。

### 5-2-02 feat: 實際網址換話與自動重新進入
- **UI**：否
- **預計檔案**（5）：`src/preload/chapter-switch.ts`、`src/reader/controller.ts`、`entrypoints/reader.content.ts`、`src/core/messages.ts`、`tests/preload/chapter-switch.test.ts`
- **實作重點**（暫定，1-3-01 會依 001 改寫）：
  - `goToNextChapter()`：在頁面 `sessionStorage` 寫入 `comicflow:resume = { mode, at: Date.now() }`，然後 `location.assign(nextUrl)`。**不得**用 `history.pushState` 或在同一頁載入下一話內容。
  - 新頁面載入時（已記住網站的註冊腳本）：若 `comicflow:resume` 存在且 60 秒內，略過 `autoEnter` 判斷直接進入閱讀器並清除該鍵。
  - 未記住的網站：依 001 結論處理（例如第一次換話前提示「記住此網站，換話後即可自動進入」並提供在 Popup 一鍵記住）。
  - 3-4-01 的 `chapterend` 事件改為呼叫 `goToNextChapter()`；沒有下一話時提示「已是最新一話」。
  - 新增訊息 `GO_NEXT_CHAPTER` 供 Popup 使用。
- **驗證**：`pnpm test`（resume 標記寫入與過期判斷、無下一話時不跳轉）；手動在 fixture 兩話之間跳轉。

### 5-2-03 feat: HUD 下一話就緒提示與換話按鈕
- **UI**：是
- **預計檔案**（4）：`src/reader/hud.ts`、`src/reader/hud.css`、`entrypoints/popup/NextChapterCard.tsx`、`entrypoints/popup/App.tsx`
- **實作重點**：
  - HUD：預取 `ready` 時在頁數右側加一個琥珀金小點與「第 353 話就緒」（mono），最後一頁時 HUD 自動淡入並顯示「秒開跳轉第 353 話 →」按鈕。
  - Popup：參考預覽稿 03 的卡片——標題「預載換話不漏記 · 下一話已於記憶體暫存就緒」、說明「一次僅預載下 1–3 張圖片不佔硬碟；跳轉採實際網址切換並搭配快取秒開，保留原站閱讀紀錄。」、緋紅主按鈕「秒開跳轉第 353 話」（送 `GO_NEXT_CHAPTER` 後 `window.close()`）。沒有下一話或尚未預取時按鈕停用並顯示原因。
- **驗證**：`pnpm build`；手動在 fixture 與漫畫人讀到最後一頁確認 HUD 與 Popup 顯示。

### 👤 5-2-H1 實機驗收換話與閱讀紀錄
- 在漫畫人（已記住網站）連續讀 3 話，每次換話用不同方式（最後一頁按 →、HUD 按鈕、Popup 按鈕）。
- 確認：換話後自動進入閱讀器且模式不變、DevTools Network 中下一話文件與前幾張圖來自快取、漫畫人網站的閱讀紀錄停在最後讀的那一話。
- 未記住網站時換話的行為符合 001 的決策。回報結果，有問題由 Claude 開 fix Commit。
