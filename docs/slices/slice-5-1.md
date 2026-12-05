# slice-5-1 節制預載

> 階段：slice-5 預載與換話
> 上一個子切片：slice-4-3 網站工具｜下一個子切片：slice-5-2 下一話預取與換話

## 目標

只在背景預載接下來 1～3 張圖片（依 `preloadCount`），只放在記憶體、自動釋放離目前頁很遠的圖片，不佔硬碟、不拖慢網頁。

## 必讀

- `docs/PROMPT.md` 的「## 5. 節制預載與秒開換話」

## 完成條件

- 任何時刻同時進行的預載請求 ≤ `preloadCount`；翻頁時取消已不需要的預載。
- 長篇條漫捲到後段時，前面遠離視窗的圖片會被釋放（DOM 中保留佔位尺寸，不跳動），捲回來時重新載入。
- 沒有寫入任何 Cache Storage、IndexedDB 或 `chrome.storage`。

---

## Commits

### 5-1-01 feat: 圖片預載佇列
- **UI**：否
- **預計檔案**（4）：`src/preload/image-queue.ts`、`src/reader/controller.ts`、`entrypoints/popup/LayoutSettings.tsx`、`tests/preload/image-queue.test.ts`
- **實作重點**：
  - `createPreloadQueue({ max })`：`setWindow(urls: string[])` 傳入「目前頁之後的 N 張」；以 `new Image()` ＋ `img.decode()` 載入；不在新視窗內的進行中請求設 `img.src = ''` 取消並移除參考；完成的保留在 `Map` 中直到移出視窗。
  - 載入成功後回報自然尺寸給 controller（雙頁配對可提早取得寬圖資訊）。
  - `controller` 在 `pagechange` 時更新視窗；`preloadCount` 變更時更新 `max`。
  - Popup `LayoutSettings` 新增一列「節制預載」：Segmented `1`／`2`／`3` 張，說明「僅暫存於記憶體 · 保留原站紀錄」。
- **驗證**：`pnpm test`（以假的 Image 類別驗證同時請求數上限、視窗移動時取消、完成後釋放）。

### 5-1-02 feat: 遠離視窗的頁面自動釋放
- **UI**：否
- **預計檔案**（4）：`src/reader/virtualize.ts`、`src/reader/layouts/strip.ts`、`src/reader/layouts/single.ts`、`tests/reader/virtualize.test.ts`
- **實作重點**：
  - 條漫：用 `IntersectionObserver`（`rootMargin: '300% 0px'`）決定哪些頁要掛 `src`；離開範圍且已知尺寸的頁面改回不帶 `src` 的 `<img>`（保留 `aspect-ratio` 佔位），回到範圍時重新設定 `src`（瀏覽器 HTTP 快取會命中，不重新下載）。
  - 單頁／雙頁：DOM 只保留目前組與前後各 1 組，其餘移除。
  - 每話頁數 ≤ 30 時不做釋放（避免無謂閃爍）。
- **驗證**：`pnpm test`（模擬交叉觀察回呼，驗證 src 掛上與移除）；手動在長條漫頁面用 DevTools Memory 或 Elements 面板確認遠處圖片無 src。
