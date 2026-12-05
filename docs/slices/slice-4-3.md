# slice-4-3 網站工具

> 階段：slice-4 Popup 設定面板
> 上一個子切片：slice-4-2 排版設定｜下一個子切片：slice-5-1 節制預載

## 目標

當自動偵測不準或失敗時，給使用者兩個保底工具：「指給我看」（點一下漫畫圖片就記住規則）與「強制擷取本頁大圖」；並在 Popup 清楚顯示目前用哪種方式偵測（適配器、自訂規則、自動聚類、強制擷取、Canvas 降級、找不到）。

## 必讀

- `docs/design/mockups/04-single-page-and-adapter.html` 的網站工具卡片（grep `指給我看` 與 `優雅降級機制`）

## 完成條件

- 在自動聚類抓錯的頁面用「指給我看」點一張漫畫圖，閱讀器立即改用新規則，重新整理後仍沿用。
- 在偵測失敗的頁面按「強制擷取本頁大圖」可進入閱讀器。
- 4-3-H1 實機驗收通過，達成 🚀 里程碑 1。

---

## Commits

### 4-3-01 feat: 指給我看（視覺化點擊指定）
- **UI**：是
- **預計檔案**（5）：`src/reader/picker.ts`、`src/reader/picker.css`、`src/reader/controller.ts`、`entrypoints/popup/SiteTools.tsx`、`tests/reader/picker.test.ts`
- **實作重點**：
  - Popup「指給我看」按鈕（`AdsClick` 圖示）→ 送 `START_PICKER` → `window.close()`。
  - 內容腳本：先退出閱讀器顯示原網頁，在 Shadow DOM 內放一個不攔截滑鼠的高亮框（`pointer-events: none`，2px `#E11D48` 外框＋半透明填色），頂部提示條「點一下漫畫圖片，ComicFlow 會記住這個網站的規則（Esc 取消）」。
  - 滑鼠移動時用 `document.elementsFromPoint` 找到最上層的 `<img>`（略過寬 < 200px 的），高亮它與預估同組的其他圖片（以 `buildRuleFromImage` 預覽）。
  - 點擊（capture 階段、`preventDefault`、`stopPropagation`，避免觸發原站連結）→ `saveRule(origin, rule)` → 重新偵測並進入閱讀器，提示「已記住規則：找到 N 張圖片」。Esc 取消並還原。
- **驗證**：`pnpm test`（點擊產生並儲存規則、Esc 移除所有暫時元素）；手動在 `dev/fixtures/generic-lazy.html` 操作。

### 4-3-02 feat: 強制擷取本頁大圖
- **UI**：是
- **預計檔案**（4）：`src/engine/force-capture.ts`、`src/reader/controller.ts`、`entrypoints/popup/SiteTools.tsx`、`tests/engine/force-capture.test.ts`
- **實作重點**：
  - `forceCapture(doc, url)`：不做聚類，取所有已解析網址且「已知寬度 ≥ 300px 或未知寬度」的圖片，依文件順序、去重，排除 `data:` 與 1×1 圖；結果 `source: 'force'`。0 張時回傳 `{ ok: false, reason: 'no-images' }`，Popup 顯示「本頁找不到足夠大的圖片」。
  - Popup 按鈕（`PhotoLibrary` 圖示）送 `FORCE_CAPTURE`；成功後閱讀器改用此結果（不儲存為規則）。
- **驗證**：`pnpm test`（fixture 中所有大圖依序取回、小圖被排除）。

### 4-3-03 feat: Popup 偵測狀態提示
- **UI**：是
- **預計檔案**（4）：`entrypoints/popup/StatusBanner.tsx`、`entrypoints/popup/SiteTools.tsx`、`entrypoints/popup/App.tsx`、`entrypoints/popup/popup.css`
- **實作重點**：
  - 依 `GET_STATUS.detect` 顯示一條狀態列（圖示＋一句話）：
    - `adapter`：`CheckCircle` 綠 `#10B981`「漫畫人適配器運作中 · 共 18 頁」
    - `custom`：「使用你指定的規則 · 共 N 頁」
    - `generic`：「自動聚類偵測 · 共 N 頁（不準的話用「指給我看」）」
    - `force`：「強制擷取模式 · 共 N 頁」
    - `canvas`：`Warning` 琥珀金「此網站以 Canvas 繪製，已降級為純淨去干擾樣式＋快捷鍵」
    - `none`：「找不到漫畫圖片，試試「指給我看」或「強制擷取本頁大圖」」
  - `SiteTools` 卡片整合兩個按鈕與自訂規則狀態（有規則時顯示「清除規則」文字按鈕）。
- **驗證**：`pnpm build`；手動在 fixture 一般頁、canvas 頁、漫畫人各開一次 Popup 確認文字。

### 👤 4-3-H1 實機驗收 Popup 全部設定
- 在漫畫人章節頁與至少一個其他漫畫網站：
  - 逐一切換 Popup 所有設定，確認閱讀器即時變化且位置不跳。
  - 記住此網站 → 重新整理自動進入；取消記住 → 不再自動進入。
  - 指給我看、強制擷取、Canvas 站降級（若手邊有）。
  - 以預覽稿 01、04 對照 Popup 外觀。
- 回報不符合的地方，Claude 開 fix Commit 處理後再勾選。完成即達成 🚀 里程碑 1（自用版）。
