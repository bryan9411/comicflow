# slice-2-3 適配器架構與漫畫人適配器

> 已依 001 更新（2-3-01 介面新增 `preloadReferrer`、2-3-H1 改由 Claude 處理、2-3-03 改為隔離世界解開打包腳本）。

> 階段：slice-2 核心引擎
> 上一個子切片：slice-2-2 通用自動偵測引擎｜下一個子切片：slice-3-1 沉浸外框與優雅降級

## 目標

建立「適配器 > 使用者自訂規則 > 通用自動引擎」的偵測優先順序，完成「指給我看」所需的選擇器產生邏輯（UI 在 4-3-01），並做出第一個專屬適配器：漫畫人（manhuaren.com）。

## 必讀

- `docs/design/001-injection-image-source-and-chapter-switch.md` 的「2. 漫畫人取圖方式」一節（2-3-H1、2-3-03 才需要）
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
      preloadReferrer?: 'next-chapter' // 圖片 CDN 核對章節 Referer 時宣告，5-2-01 改用 fetch(no-cors) 帶下一話網址預載（見 001 第 3 節）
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

### 👤 2-3-H1 取得漫畫人章節頁樣本
- 依 001，公開章節頁由 **Claude 自行取得**（不需要使用者）。在內建瀏覽器開章節頁後以 `await fetch(location.href).then(r => r.text())` 取原始 HTML（不是執行後的 DOM），或 curl 帶一般 Chrome 的 User-Agent；拿到「應版權方要求已刪除」頁（約 4 KB）就換方式重抓。
- 存到 `tests/fixtures/manhuaren/`：
  - `chapter-paged.html`：`/m191225/`（黑色五叶草 第1话，`isBar = false`，52 頁，下一章 `/m191589/`，上一章 `javascript:void(0);`）。
  - `chapter-bar.html`：`/m1603864/`（我独自升级：诸神黄昏 第1话，`isBar = true`，180 頁）。
  - `chapter-latest.html`：該作品目前最新一話（下一章為 `/m{cid}-end/`）。
- 樣本中的 `key=` 參數不必遮蔽（測試只比對數量與路徑），但不要 commit 含 Cookie 或帳號資訊的內容。
- 在 `tests/fixtures/manhuaren/README.md` 記下每份樣本的原始網址、取得日期與預期頁數（不計入檔案數）。

### 2-3-03 feat: 漫畫人適配器
- **UI**：否
- **預計檔案**（5）：`src/adapters/packer.ts`、`tests/adapters/packer.test.ts`、`src/adapters/manhuaren.ts`、`src/adapters/registry.ts`、`tests/adapters/manhuaren.test.ts`（不計入：`tests/fixtures/manhuaren/*` 樣本）
- **實作重點**（依 001 第 2 節）：
  - `packer.ts`：`unpackPacker(source): string | null` 解開 `eval(function(p,a,c,k,e,d){…}('…',a,c,'…'.split('|'),0,{}))`，**純字串替換**，不得用 `eval`／`new Function`；`extractNewImgs(code): string[]` 取出 `var newImgs = [...]`。參考實作：`git show c9006c5:src/spike/prefetch-probe.ts`。
  - `matches`：`manhuaren.com` 及其子網域、路徑符合 `/^\/m\d+\/?$/`（`-end/` 頁不符合）。
  - `detect`（隔離世界，**不用** MAIN world、不經背景腳本）：從 `document.scripts` 找含 `eval(function(p,a,c,k,e,d)` 的內嵌腳本 → `unpackPacker` → `newImgs` 即完整頁面清單（逐頁、條漫都一樣；總頁數 = `newImgs.length`）。解不開時回傳 `none`，由 registry 退回通用引擎。
  - 頁面寬高在載入前未知（逐頁約 1107×1600、條漫寬 720）；`PageImage` 寬高留空，由版面在載入後補上。
  - 下一話／上一話：`.view-bottom-bar a` 文字「下一章」「上一章」的 `href`，取出 `pushHistory('…')` 中的路徑轉為絕對網址；路徑符合 `/m\d+-end/` 或 `javascript:void(0)` 時為 `null`（沒有下一話／上一話）。
  - 標題：拆成作品名與話數（例如 `黑色五叶草`、`第1话`），保留網站原文，不做簡繁轉換；拆法依樣本的 `<title>` 或頁面標題元素決定。
  - `purifySelectors`：頂部導覽列、推薦欄、留言區、App 下載懸浮提示、登入提示、`.view-bottom-bar`／`.view-fix-bottom-bar`、最後一頁的 `.win-pay-chapter` 彈窗（依樣本實際選擇器）。
  - `parseChapterHtml(html, url)`：同一支 `unpackPacker` 套用在 HTML 字串，加上用 `DOMParser` 找「下一章」連結，回傳頁面清單與再下一話網址（供 5-2-01）。
  - `preloadReferrer: 'next-chapter'`。
  - 不呼叫網站的 `nextPage()`／`setReadHistory()`；話內頁碼不同步（001 第 2 節）。
  - `registry.ts` 註冊 `manhuarenAdapter`。
- **驗證**：
  - `pnpm test`：`packer` 對三份樣本分別解出 52、180 與最新一話的頁數；`manhuaren` 的 `detect`（以樣本建立 DOM）與 `parseChapterHtml` 得到正確頁數、標題、下一話網址，最新一話的下一話為 `null`；`matches` 不符合 `-end/` 與非章節頁。
  - 實機（Claude 以 CDP 載入擴充套件）：在 `/m191225/` 與 `/m1603864/` 以 `Extensions.triggerAction` 啟動，頁面 Console 出現 `source: 'adapter'`、頁數 52／180、下一話網址正確。
