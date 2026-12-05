# slice-3-2 條漫模式

> 階段：slice-3 閱讀器
> 上一個子切片：slice-3-1 沉浸外框與優雅降級｜下一個子切片：slice-3-3 單頁與雙頁並排

## 目標

把閱讀器的預設版面做成正式的條漫模式：連續捲動、置中閱讀寬度、可切換「統一圖片寬度與無縫拼接」。閱讀器開始讀取設定（`loadSettings`），並追蹤目前頁碼供 HUD 使用。

## 必讀

- `docs/PROMPT.md` 的「## 4. 智慧排版與多模式切換」
- `docs/design/mockups/02-strip-mode.html`（中間閱讀區與頂部提示條）

## 完成條件

- 條漫模式下圖片置中、寬度依 `stripWidth`；統一寬度開啟時圖片之間沒有任何白縫、寬度一致；關閉時每張保留原始比例、最大不超過閱讀寬度、間距 8px。
- 捲動時 `currentPage` 正確更新。

---

## Commits

### 3-2-01 feat: 條漫連續捲動與置中閱讀寬度
- **UI**：是
- **預計檔案**（5）：`src/reader/layouts/types.ts`、`src/reader/layouts/strip.ts`、`src/reader/reader.css`、`src/reader/controller.ts`、`tests/reader/strip.test.ts`
- **實作重點**：
  - `layouts/types.ts`：`Layout { render(pages, settings): void; update(settings): void; goTo(index): void; next(): void; prev(): void; currentPage(): number[]; destroy(): void }`，`currentPage()` 回傳目前可見頁的索引（條漫取視窗中央那一頁，雙頁可能有兩頁）。
  - `strip.ts`：`.cf-strip` 容器 `width: min(var(--cf-strip-width), 100vw)` 置中；每頁 `<img>` 外包 `.cf-page[data-index]`，在知道寬高時設定 `aspect-ratio` 避免載入時跳動。用 `IntersectionObserver`（root 為 `.cf-viewport`）追蹤中央頁並發出 `pagechange` 事件。`next()`／`prev()` 為平滑捲動 0.85 個視窗高。
  - `controller.ts`：進入時 `loadSettings()`，依 `mode` 建立版面（此時只有 strip）；`--cf-strip-width` 由 `stripWidth` 設定。
- **驗證**：`pnpm test`（render 後頁數正確、`--cf-strip-width` 套用、`goTo` 呼叫 `scrollTo`）；手動在 fixture 頁捲動確認。

### 3-2-02 feat: 統一圖片寬度與無縫拼接開關
- **UI**：是
- **預計檔案**（3）：`src/reader/layouts/strip.ts`、`src/reader/reader.css`、`tests/reader/strip.test.ts`
- **實作重點**：
  - `unifyWidth: true`：`.cf-strip[data-unify]` 下每張 `img { display: block; width: 100%; height: auto; margin: 0; }`，容器 `line-height: 0; font-size: 0; gap: 0`，消除行內圖片底部白縫與大小跳動。
  - `unifyWidth: false`：`img { max-width: 100%; width: auto; }` 置中、頁間 `gap: 8px`。
  - 進入時頂部顯示 2 秒的提示條（樣式參考預覽稿 02 頂部提示）：「統一圖片寬度（760px 置中）· 已消除白縫與大小跳動」，數字用 JetBrains Mono，淡出 240ms。
- **驗證**：`pnpm test`（切換 `data-unify` 屬性）；手動在寬度混雜的 fixture 頁比對開關前後。
