# slice-5-2 下一話預取與換話

> 已依 001 更新：不預取 HTML、圖片預載方式由適配器宣告決定（5-2-01）；未記住的網站換話後由背景腳本重新注入（5-2-02）。

> 階段：slice-5 預載與換話
> 上一個子切片：slice-5-1 節制預載｜下一個子切片：slice-6-1 端對端測試

## 目標

讀到本話尾聲時在背景解析下一話並預載前幾張圖；換話時用實際網址跳轉（`location.assign`），靠瀏覽器快取中的圖片達到秒開（章節 HTML 無法被快取，見 001），跳轉後不論是否記住網站都自動回到閱讀器同一模式的第一頁，且原網站閱讀紀錄正確更新。

## 必讀

- `docs/design/001-injection-image-source-and-chapter-switch.md` 的「1. 注入與自動重新進入」「3. 預取方式與換話」兩節
- `docs/design/mockups/03-spread-and-next-chapter.html` 的下一話就緒卡片（grep `預載換話不漏記`）

## 完成條件

- 讀到最後 3 頁（或條漫進度 ≥ 80%）時開始預取下一話；HUD 顯示「第 353 話就緒」。
- 最後一頁再按下一頁，或點 HUD／Popup 的「秒開跳轉」，跳轉到下一話並自動進入閱讀器（已記住與未記住的網站都一樣）。
- 5-2-H1 確認漫畫人閱讀紀錄已更新到新的一話。

---

## Commits

### 5-2-01 feat: 下一話資源預取
- **UI**：否
- **預計檔案**（4）：`src/preload/next-chapter.ts`、`src/reader/controller.ts`、`src/adapters/generic.ts`、`tests/preload/next-chapter.test.ts`
- **實作重點**（依 001 第 3 節）：
  - 觸發條件：分頁模式 `currentPage` 進入最後 3 頁；條漫捲動進度 ≥ 80%。每話只觸發一次。
  - 沒有 `nextUrl` 時不做事；`nextUrl` 必須與目前頁同源，否則不預取。
  - **不預取 HTML 文件**：不插入 `<link rel="prefetch">`（實測不會命中）。
  - 解析下一話：`fetch(nextUrl, { credentials: 'include' })` 取 HTML（只為解析，不期待被快取）。適配器有 `parseChapterHtml` 時用它；通用引擎用 `DOMParser` 解析後跑 `detectGeneric`（`generic.ts` 加上 `parseChapterHtml`）。解析不到圖片視為 `failed`。
  - 預載前 `preloadCount` 張（1～3）：
    - 適配器宣告 `preloadReferrer: 'next-chapter'` 時：`fetch(圖, { mode: 'no-cors', referrer: nextUrl })`，回應是 opaque，**不讀取內容、不自行儲存**，只讓瀏覽器 HTTP 快取保留。
    - 其他：`new Image()`（交給獨立的 `createPreloadQueue`）。失敗就放棄，不重試、不改 Referer。
    - 兩種方式包成 `preloadImage(url, { referrer? }): Promise<boolean>`，方便測試替換。
  - 狀態：`idle → prefetching → ready | failed`；至少一張圖預載成功才是 `ready`。透過事件通知 HUD 與 `GET_STATUS`（新增 `nextChapter?: { label?: string; url: string; state }`）。`failed` 時仍保留 `url`，換話照常可用。
- **驗證**：`pnpm test`（觸發條件、同源檢查、依 `preloadReferrer` 選擇預載方式、狀態轉換，`fetch`／`Image` 用 mock）。

### 5-2-02a feat: 實際網址換話與換話後自動進入
- **UI**：否
- **預計檔案**（6）：`src/preload/chapter-switch.ts`、`src/reader/controller.ts`、`entrypoints/reader.content.ts`、`src/core/messages.ts`、`tests/preload/chapter-switch.test.ts`、`tests/reader/navigation.test.ts`
- **實作重點**（依 001 第 1 節）：
  - `goToNextChapter()`：在頁面 `sessionStorage` 寫入 `comicflow:resume = { mode, from: location.href, at: Date.now() }` → 送 `CHAPTER_SWITCH` 給背景腳本（等回應最多 300 ms，逾時或沒有接收端照樣跳轉）→ `location.assign(nextUrl)`。**不得**用 `history.pushState` 或在同一頁載入下一話內容。換話進行中再按不重複觸發。
  - 新頁面的內容腳本（註冊注入或背景注入都一樣）：若 `comicflow:resume` 存在且 60 秒內，略過 `autoEnter` 判斷，以相同模式直接進入閱讀器並清除該鍵；過期的標記直接清除。
  - 3-4-01 的 `chapterend` 事件改為呼叫 `goToNextChapter()`；沒有下一話時提示「已是最新一話」（取代「已是本話最後一頁」）。
  - 新增訊息 `GO_NEXT_CHAPTER`（Popup → 內容腳本）與 `CHAPTER_SWITCH`（內容腳本 → 背景，背景端在 5-2-02b 接上）。
- **驗證**：
  - `pnpm test`：resume 標記寫入、讀取後清除與過期判斷、無下一話時不跳轉、背景逾時或沒有接收端仍跳轉；最後一頁按下一頁呼叫換話、無下一話時提示「已是最新一話」。
  - 實機（Claude 以 CDP 載入擴充套件）：**已記住**（測試版 manifest 預先加上 `host_permissions`）的 fixture 與漫畫人上各跳轉一次，自動進入閱讀器且模式不變，頁面 Console 只出現一次注入。

### 5-2-02b feat: 未記住網站換話後由背景腳本重新注入
- **UI**：否
- **預計檔案**（3）：`src/core/reinject.ts`、`entrypoints/background.ts`、`tests/core/reinject.test.ts`
- **實作重點**（依 001 第 1 節）：
  - `src/core/reinject.ts`（背景腳本用，`fakeBrowser` 測試）：
    - 收到 `CHAPTER_SWITCH`：該來源已記住（有網站權限）就不做事；否則把 `{ tabId, origin, at }` 存進 `chrome.storage.session`（service worker 可能在跳轉期間被終止，不能只放記憶體）。
    - `tabs.onUpdated` 中該分頁 `status: 'complete'` 且紀錄在 60 秒內：移除紀錄 → 用 4-1-02 的 `injectReader(tabId)` 注入。失敗（跨網域、activeTab 已收回）靜默放棄並 `console.info` 一行。超過 60 秒的紀錄直接丟棄。
    - `tabs.onRemoved` 時移除該分頁紀錄。
  - `background.ts` 在頂層註冊上述監聽。
- **驗證**：
  - `pnpm test`：`reinject` 的已記住不登記、未記住登記後於 `complete` 注入、逾時丟棄、分頁關閉清除。
  - 實機（Claude 以 CDP 載入擴充套件）：**未記住**的 fixture 與漫畫人上各跳轉一次，同一分頁自動進入閱讀器且模式不變，頁面 Console 只出現一次注入（沒有重複注入）。

### 5-2-03 feat: HUD 下一話就緒提示與換話按鈕
- **UI**：是
- **預計檔案**（4）：`src/reader/hud.ts`、`src/reader/hud.css`、`entrypoints/popup/NextChapterCard.tsx`、`entrypoints/popup/App.tsx`
- **實作重點**：
  - HUD：預取 `ready` 時在頁數右側加一個琥珀金小點與「第 353 話就緒」（mono），最後一頁時 HUD 自動淡入並顯示「秒開跳轉第 353 話 →」按鈕。
  - Popup：參考預覽稿 03 的卡片——標題「預載換話不漏記 · 下一話已於記憶體暫存就緒」、說明「一次僅預載下 1–3 張圖片不佔硬碟；跳轉採實際網址切換並搭配快取秒開，保留原站閱讀紀錄。」、緋紅主按鈕「秒開跳轉第 353 話」（送 `GO_NEXT_CHAPTER` 後 `window.close()`）。只有沒有下一話時按鈕停用並顯示「已是最新一話」；尚未預取或預取失敗（`failed`）時按鈕仍可用，標題改為「下一話：第 353 話」、不顯示「就緒」。
- **驗證**：`pnpm build`；手動在 fixture 與漫畫人讀到最後一頁確認 HUD 與 Popup 顯示。

### 👤 5-2-H1 實機驗收換話與閱讀紀錄
- 由 Claude 以 CDP 載入擴充套件執行（見 `CLAUDE.md`「自己測試，不交給使用者」）。
- 在漫畫人**已記住**網站時連續讀 3 話，每次換話用不同方式（最後一頁按 →、HUD 按鈕、Popup 按鈕）。
- 確認：換話後自動進入閱讀器且模式不變；Network 中下一話前幾張圖 `fromDiskCache: true`（HTML 是一般網路請求，屬預期）；每次換話都有 `POST userdata.ashx`，閱讀紀錄停在最後讀的那一話。
- **未記住**網站再換話 2 次：同一分頁換話後自動進入閱讀器（背景腳本重新注入），沒有重複注入。
- 已記住網站的「記住」步驟需要權限對話框，無頭模式無法回應，用預先加上 `host_permissions` 的測試版 manifest；回報中註明。有問題由 Claude 開 fix Commit。
