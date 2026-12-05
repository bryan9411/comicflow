# slice-3-3 單頁與雙頁並排

> 階段：slice-3 閱讀器
> 上一個子切片：slice-3-2 條漫模式｜下一個子切片：slice-3-4 快捷鍵與 HUD

## 目標

加入單頁模式（一屏完整顯示、適應螢幕高度）與雙頁並排模式（RTL／LTR、跨頁寬圖單獨置中、空白頁對齊補償）。配對邏輯寫成純函式並完整測試。

## 必讀

- `docs/PROMPT.md` 的「## 4. 智慧排版與多模式切換」
- `docs/design/mockups/04-single-page-and-adapter.html`（單頁畫面）
- `docs/design/mockups/03-spread-and-next-chapter.html`（跨頁寬圖單獨置中畫面）
- `docs/design/mockups/01-reader-overview.html`（雙頁並排畫面，只看閱讀區）

## 完成條件

- 單頁模式：任何比例的頁面完整顯示在視窗內，不需捲動。
- 雙頁模式：RTL 時第一頁在右；寬圖單獨置中；開啟空白頁補償後第一個跨頁之前的頁面左右互換；寬圖之後重新從新的一組開始配對。

---

## Commits

### 3-3-01 feat: 單頁模式適應螢幕高度
- **UI**：是
- **預計檔案**（4）：`src/reader/layouts/single.ts`、`src/reader/reader.css`、`src/reader/controller.ts`、`tests/reader/single.test.ts`
- **實作重點**：
  - 一次只顯示一頁：`.cf-single` 置中，`img { max-width: 100vw; max-height: 100vh; object-fit: contain }`，上下左右不留捲軸。
  - `next()`／`prev()` 換頁，換頁後重設捲動；預先在 DOM 中保留前後各 1 頁的隱藏 `<img>`（真正的預載佇列在 slice-5-1）。
  - 點擊畫面左右三分之一區域分別翻頁（方向依 `direction`：RTL 時點左邊為下一頁）。
  - `controller.ts` 依 `settings.mode` 建立 strip／single，切換版面時保留目前頁碼。
- **驗證**：`pnpm test`（next/prev 邊界、RTL 點擊方向）；手動在 fixture 頁確認。

### 3-3-02 feat: 雙頁配對演算法
- **UI**：否
- **預計檔案**（2）：`src/reader/spread-pairing.ts`、`tests/reader/spread-pairing.test.ts`
- **實作重點**：
  - `pairPages(pages: { index: number; width?: number; height?: number }[], opts: { wideDetect: boolean; blankOffset: boolean }): Spread[]`，`Spread = { kind: 'pair'; first: number | 'blank'; second: number } | { kind: 'single'; index: number } | { kind: 'wide'; index: number }`。
  - 寬圖判斷：`width / height ≥ 1.1`（尺寸未知視為非寬圖）；`wideDetect` 關閉時寬圖也參與一般配對。
  - `blankOffset: true` 時在最前面插入一個空白頁（第 1 組為 `blank` ＋ 第 1 頁）。第 1 頁就是寬圖時捨棄空白頁（單獨顯示空白沒有意義）。
  - 遇到寬圖：先把落單的前一頁輸出為 `single`，寬圖輸出為 `wide`，之後重新開始配對。最後一頁落單時輸出 `single`。
  - 方向不影響配對，只影響版面左右順序（在 3-3-03 處理）。
  - `spreadIndexOfPage(spreads, pageIndex)` 供切換模式時保留位置。
- **驗證**：`pnpm test` 至少涵蓋：偶數頁、奇數頁、第 1 頁是寬圖、中間有寬圖、連續兩張寬圖、`blankOffset` 開關、`wideDetect` 關閉、尺寸未知。

### 3-3-03 feat: 雙頁並排版面與閱讀方向
- **UI**：是
- **預計檔案**（4）：`src/reader/layouts/spread.ts`、`src/reader/reader.css`、`src/reader/controller.ts`、`tests/reader/spread.test.ts`
- **實作重點**：
  - 每次顯示一組 `Spread`：`pair` 時兩頁各佔一半、合計適應視窗高度、中間無縫；RTL 時 `first` 在右邊（`flex-direction: row-reverse`）；`blank` 渲染為同尺寸的透明佔位。`single`／`wide` 置中，寬圖以 `max-width: 100vw; max-height: 100vh` 完整顯示。
  - 進入寬圖時頂部顯示 2 秒提示：「偵測到雙頁大跨頁 · 已自動單獨置中顯示」（琥珀金 `#F59E0B` 圖示＋文字，參考預覽稿 03）。
  - 圖片尺寸未知時先等前 N 頁 `decode()` 完成再配對；之後有新尺寸時重新配對並保持目前頁可見。
  - `currentPage()` 回傳該組的頁索引（例如 `[13, 14]`），供 HUD 顯示「P. 14–15 / 18」。
  - 點擊左右三分之一翻頁（方向同單頁模式）。
- **驗證**：`pnpm test`（RTL/LTR DOM 順序、blank 佔位、currentPage）；手動在漫畫人含跨頁的一話確認。
