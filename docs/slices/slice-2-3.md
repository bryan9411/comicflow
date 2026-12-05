# slice-2-3 適配器架構與漫畫人適配器

> ⚠️ 2-3-03 的取圖做法與檔案清單會在 **1-3-01** 依決策紀錄 `docs/design/001-*.md` 更新；實作前確認此註記已改為「已依 001 更新」。

> 階段：slice-2 核心引擎
> 上一個子切片：slice-2-2 通用自動偵測引擎｜下一個子切片：slice-3-1 沉浸外框與優雅降級

## 目標

建立「適配器 > 使用者自訂規則 > 通用自動引擎」的偵測優先順序，完成「指給我看」所需的選擇器產生邏輯（UI 在 4-3-01），並做出第一個專屬適配器：漫畫人（manhuaren.com）。

## 必讀

- `docs/design/001-injection-image-source-and-chapter-switch.md` 的「漫畫人取圖方式」一節（2-3-03 才需要）
- `docs/design/spike-notes.md` 的漫畫人分析（2-3-03 才需要）

## 完成條件

- 在漫畫人章節頁開 Popup，Console 印出 `source: 'adapter'`、正確頁數、下一話網址。
- 在 `dev/fixtures/generic-lazy.html` 仍走通用引擎；有自訂規則的網站優先用自訂規則。

---

## Commits

### 2-3-01 feat: 適配器介面、註冊表與通用適配器
- **UI**：否
- **預計檔案**（5）：`src/adapters/types.ts`、`src/adapters/registry.ts`、`src/adapters/generic.ts`、`entrypoints/reader.content.ts`、`tests/adapters/registry.test.ts`
- **實作重點**：
  - `SiteAdapter` 介面：
    ```ts
    interface SiteAdapter {
      id: string                      // 'manhuaren'
      name: string                    // '漫畫人'
      matches(url: URL): boolean
      detect(doc: Document, url: URL): Promise<DetectResult>
      purifySelectors?: string[]      // 降級或純淨模式時要隱藏的原站元素
      parseChapterHtml?(html: string, url: URL): Promise<Pick<ChapterData, 'pages' | 'nextUrl'> | null>  // 供 5-2 預取下一話
    }
    ```
  - `registry.ts`：`resolveDetector(url, siteRule?)` 回傳順序：符合的專屬適配器 → 有自訂規則時的 `customRuleAdapter` → `genericAdapter`。專屬適配器回傳 `none` 時自動退回通用引擎。
  - `generic.ts`：包裝 `detectGeneric`。
  - `reader.content.ts` 改為透過 registry 偵測並在 `GET_STATUS` 回傳 `adapterName`。
- **驗證**：`pnpm test`：網址比對與退回順序。

### 2-3-02 feat: 自訂規則的選擇器產生與套用
- **UI**：否
- **預計檔案**（4）：`src/adapters/custom-rule.ts`、`src/core/site-registry.ts`、`tests/adapters/custom-rule.test.ts`、`tests/fixtures/dom/custom-rule.html`
- **實作重點**：
  - `buildRuleFromImage(img: HTMLImageElement): SiteRule`：從被點的圖往上找「含有 ≥ 2 張同標籤路徑兄弟圖片」的最近容器，產生 `{ containerSelector, imageSelector }`。選擇器優先用穩定 id、穩定 class（排除含數字流水號或長度 > 24 的雜湊 class），最後才用標籤路徑；**不要**用 `:nth-child` 指到單一張圖。
  - `applyRule(doc, rule)` 回傳 `PageImage[]`（透過 `resolveImageSrc`）；`customRuleAdapter` 包成 `SiteAdapter`。
  - `site-registry.ts` 每個來源新增 `rule?: SiteRule` 與 `saveRule(origin, rule)`、`clearRule(origin)`。
- **驗證**：`pnpm test`：在 fixture 中點任一張漫畫圖產生的規則能取回全部同組圖片，且不包含側欄圖。

### 👤 2-3-H1 提供漫畫人章節頁樣本
- 依 001 決策需要的樣本存到 `tests/fixtures/manhuaren/`（若 001 決定 Claude 可用 curl 自行取得公開頁面 HTML，則改由 Claude 處理並跳過此項）：
  - 用 Chrome「另存網頁 → 網頁，僅限 HTML」存 2 話章節頁，命名 `chapter-a.html`、`chapter-b.html`；其中一話最好含跨頁圖。
  - 若 001 指出圖片清單來自另一支 API，請在 DevTools Network 中對該請求「Copy response」存成 `chapter-a.api.txt`。
- 完成後告訴 Claude 檔名與對應的原始網址。

### 2-3-03 feat: 漫畫人適配器
- **UI**：否
- **預計檔案**（4）：`src/adapters/manhuaren.ts`、`src/adapters/registry.ts`、`tests/adapters/manhuaren.test.ts`、`entrypoints/reader.content.ts`（不計入：`tests/fixtures/manhuaren/*` 使用者提供的樣本）
- **實作重點**（暫定，1-3-01 會依 001 改寫）：
  - `matches`：`manhuaren.com` 及其子網域的章節頁路徑（例如 `/m\d+/`）。
  - `detect`：依 001 的取圖方式取得完整頁面清單（不能只取目前已載入的幾張）；標題拆成作品名與話數（`黑色五葉草`、`第352話`）；下一話／上一話網址。
  - `purifySelectors`：頂部導覽列、推薦欄、留言區、App 下載懸浮提示、登入提示（依樣本實際選擇器）。
  - `parseChapterHtml`：從下一話 HTML 字串解析出頁面清單與再下一話網址（供 5-2-01）。
  - 若需 MAIN world 讀取頁面變數：在 `reader.content.ts` 透過背景腳本 `chrome.scripting.executeScript({ world: 'MAIN' })` 執行只讀函式取回資料。
- **驗證**：`pnpm test`：兩份樣本解析出正確頁數、標題、下一話網址；`parseChapterHtml` 對樣本字串有結果。實機在漫畫人章節頁開 Popup，Console 出現 `source: 'adapter'`（於回報中請使用者確認）。
