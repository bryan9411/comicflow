# slice-3-1 沉浸外框與優雅降級

> 階段：slice-3 閱讀器
> 上一個子切片：slice-2-3 適配器架構與漫畫人適配器｜下一個子切片：slice-3-2 條漫模式

## 目標

建立閱讀器的外框：偵測成功後，用全螢幕 Shadow DOM 覆蓋層取代原網站畫面（深色背景、零干擾），可用 v／Esc 進出並完整還原；偵測到 Canvas 站時改走降級模式。本子切片的版面先用最簡單的「圖片直向排列」，正式版面在 slice-3-2、3-3。

## 必讀

- `docs/PROMPT.md` 的「## 3. 純淨沉浸模式（零干擾）」
- `docs/design/mockups/05-before-after.html`（只看「優化後」區塊的配色與留白）

## 完成條件

- 在 `dev/fixtures/generic-lazy.html` 與漫畫人章節頁：開 Popup 後立即進入沉浸模式；Esc 退出後原頁面捲動位置、樣式完全還原；v 再次進入。
- 在 `dev/fixtures/canvas.html`：進入降級模式（干擾元素隱藏、背景深色、v／Esc 可切換），canvas 完全不被改動。

---

## Commits

### 3-1-01 feat: Shadow DOM 閱讀器掛載與原站隱藏
- **UI**：是
- **預計檔案**（5）：`src/reader/mount.ts`、`src/reader/reader.css`、`src/reader/page-lock.ts`、`entrypoints/reader.content.ts`、`tests/reader/mount.test.ts`
- **實作重點**：
  - `mountReader(chapter): ReaderHandle`：在 `document.documentElement` 末端加入 `<comicflow-root>`，`attachShadow({ mode: 'open' })`；host 樣式 `position: fixed; inset: 0; z-index: 2147483647; all: initial`。Shadow 內含捲動容器 `.cf-viewport` 與 `.cf-pages`，先把 `chapter.pages` 依序渲染成 `<img decoding="async" loading="lazy">`（寬度上限 760px 置中，之後 3-2 取代）。
  - `reader.css` 以 `?inline` 匯入後放進 Shadow 內的 `<style>`；背景 `#121215`，文字 `#E4E1E6`，不設陰影。
  - `page-lock.ts`：`lockPage()` 記錄 `scrollX/Y`、在 `<html>` 加 `data-comicflow-active`、插入一支 `<style data-comicflow>` 讓 `html, body { overflow: hidden !important }`；`unlockPage()` 移除屬性與樣式並還原捲動位置。原站 DOM 一律不刪除、不搬移。
  - `ReaderHandle.destroy()` 移除 host 並呼叫 `unlockPage()`。
  - `reader.content.ts`：偵測結果為 `images` 時掛載。
- **驗證**：`pnpm test`（jsdom：掛載後 host 存在、`html` 有屬性；destroy 後全部移除、捲動位置還原）；手動在 fixture 頁確認。

### 3-1-02 feat: v／Esc 進出沉浸模式
- **UI**：否
- **預計檔案**（4）：`src/reader/controller.ts`、`src/reader/keyboard.ts`、`entrypoints/reader.content.ts`、`tests/reader/keyboard.test.ts`
- **實作重點**：
  - `controller.ts`：持有偵測結果與狀態 `active`，提供 `enter()`、`exit()`、`toggle()`；接上 `ENTER_READER`、`EXIT_READER` 訊息與 `GET_STATUS` 的 `active`。退出時只隱藏（`destroy` 掛載），保留偵測結果，再次進入不重新偵測。
  - `keyboard.ts`：在 `window` 以 capture 階段監聽 `keydown`；`v`／`V` 進入、`Escape` 退出（進入狀態時 `preventDefault`）。焦點在 `input`、`textarea`、`select`、`[contenteditable]` 或有 Ctrl／Cmd／Alt 修飾鍵時不處理。設計成可註冊多組按鍵的分派表，3-4-01 會擴充。
  - 從 Popup 注入時自動 `enter()`；從記住網站的註冊腳本載入時依 `settings.autoEnter` 決定。
- **驗證**：`pnpm test`：輸入框中按 v 不觸發；Ctrl+V 不觸發；Esc 只在 active 時 preventDefault。

### 3-1-03 feat: Canvas 站優雅降級
- **UI**：是
- **預計檔案**（4）：`src/reader/degrade.ts`、`src/reader/distraction-selectors.ts`、`src/reader/controller.ts`、`tests/reader/degrade.test.ts`
- **實作重點**：
  - 偵測結果為 `canvas` 時不掛載覆蓋層，改為 `enterDegraded()`：插入 `<style data-comicflow>`，隱藏 `distraction-selectors.ts` 的通用干擾選擇器（`header`、`nav`、`aside`、`footer`、`[class*="comment" i]`、`[id*="comment" i]`、`[class*="recommend" i]`、`[class*="download" i]`、`[class*="app-tip" i]`、`iframe[src*="ad"]`）加上適配器的 `purifySelectors`；`body` 背景 `#121215`。**排除**包含被偵測到之 canvas 的祖先元素（以 `:has()` 反向檢查或在 JS 中逐一比對後加 `data-comicflow-keep`）。
  - 降級模式中 v／Esc 仍可切換；離開時移除樣式與屬性。
  - 絕不讀取 canvas 像素、不改 canvas 屬性。
- **驗證**：`pnpm test`：canvas 與其祖先不被隱藏、header／留言區被隱藏、退出後樣式完全移除；手動開 `dev/fixtures/canvas.html` 確認。
