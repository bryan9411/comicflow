# slice-4-2 排版設定

> 階段：slice-4 Popup 設定面板
> 上一個子切片：slice-4-1 Popup 外框與啟動流程｜下一個子切片：slice-4-3 網站工具

## 目標

在 Popup 中提供所有排版設定，並讓閱讀器即時套用（不需重新整理、不跳回第一頁）。

## 必讀

- `docs/design/mockups/01-reader-overview.html` 的 Popup 設定區（grep `智慧排版模式` 到 `節制預載` 之間）

## 完成條件

- 在 Popup 改任何設定，閱讀器在 200ms 內套用，目前閱讀位置保持不變。
- 關閉再開啟 Popup 與重新整理頁面後，設定仍保留。

---

## Commits

### 4-2-01 feat: 模式、方向與功能開關設定區
- **UI**：是
- **預計檔案**（5）：`entrypoints/popup/LayoutSettings.tsx`、`entrypoints/popup/App.tsx`、`src/popup/useSettings.ts`、`src/ui/components/Slider.tsx`、`src/ui/components/components.css`
- **實作重點**：
  - `useSettings`：`loadSettings` ＋ `subscribeSettings`，提供 `update(patch)`（直接寫入 storage，不 debounce 開關；滑桿拖曳時 100ms throttle）。
  - `Slider`：原生 `<input type="range">` 加樣式（軌道 `surface-container-high`、已填滿段 `#E11D48`、圓形把手），右側以 JetBrains Mono 顯示數值與單位。
  - 版面由上到下（區塊標題用 label-lg、`on-surface-variant`）：
    1. **智慧排版模式**：Segmented 三選一「條漫模式」「單頁模式」「雙頁並排」（圖示 ViewDay／CropPortrait／AutoStories）。
    2. **翻頁方向**：Segmented「日漫右開 RTL」「左開 LTR」；條漫模式時整列淡化並停用（`opacity: .4`、`aria-disabled`）。
    3. 開關列：「跨頁寬圖自動偵測」（說明：大跨頁單獨置中不被拆開）、「雙頁空白頁對齊補償」（說明：插入空白佔位頁修正封面錯位）——這兩個只在雙頁並排時可用；「統一圖片寬度與無縫拼接」（說明：修正同話解析度不一跳動）——只在條漫時可用；「護眼深色背景」。
    4. **置中閱讀寬度**：Slider 480–1400、步進 20，顯示「760px」；只在條漫時可用。
  - 停用的項目仍顯示但淡化，不隱藏，讓使用者知道有這些功能。
- **驗證**：`pnpm build`；手動切換每個控制項，在 service worker DevTools 用 `chrome.storage.local.get('settings')` 確認值正確。

### 4-2-02 feat: 設定即時套用到閱讀器
- **UI**：否
- **預計檔案**（5）：`src/reader/controller.ts`、`src/reader/layouts/strip.ts`、`src/reader/layouts/spread.ts`、`src/reader/mount.ts`、`tests/reader/controller-settings.test.ts`
- **實作重點**：
  - `controller` 訂閱 `subscribeSettings`：`mode` 變更 → 記下目前頁 → 銷毀舊版面 → 建立新版面 → `goTo(原頁)`；`direction`、`wideDetect`、`blankOffset` → 雙頁重新配對並定位到包含原頁的組；`stripWidth`、`unifyWidth` → 只更新 CSS 變數與屬性；`darkBackground` → 切換 `.cf-viewport` 背景 `#121215`／`#FFFFFF`（HUD 維持深色）。
  - 降級模式中只套用 `darkBackground`。
- **驗證**：`pnpm test`（模擬設定變更後版面類型與目前頁）；手動在雙頁第 10 頁切到條漫，確認仍在第 10 頁附近。
