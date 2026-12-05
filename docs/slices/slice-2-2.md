# slice-2-2 通用自動偵測引擎

> 階段：slice-2 核心引擎
> 上一個子切片：slice-2-1 資料模型、設定與訊息｜下一個子切片：slice-2-3 適配器架構與漫畫人適配器

## 目標

不靠任何網站規則，從一般漫畫網頁中找出「這一話的漫畫圖片」與「下一話連結」，並辨識 Canvas 繪製的網站以便降級。全部寫成只吃 `Document`／`Element` 的純函式，用 jsdom fixture 測試。

## 必讀

- `docs/PROMPT.md` 的「## 2. 隱私安全授權與智慧自動找規則」

## 完成條件

- `detectGeneric(doc, url): DetectResult` 對本機測試頁 `dev/fixtures/` 的三種頁面（一般懶載入、混有廣告與小圖、Canvas）回傳正確結果。
- `pnpm dev:fixtures` 可在 `http://localhost:5174` 開啟測試頁，搭配 `pnpm dev` 的擴充套件開 Popup 後 Console 印出偵測結果。

---

## Commits

### 2-2-01 feat: 懶載入圖片網址解析
- **UI**：否
- **預計檔案**（2）：`src/engine/lazy-src.ts`、`tests/engine/lazy-src.test.ts`
- **實作重點**：
  - `resolveImageSrc(img: HTMLImageElement, baseUrl: string): string | null`，依序嘗試：`data-src`、`data-original`、`data-lazy-src`、`data-lazy`、`data-echo`、`data-url`、`srcset`／`data-srcset`（取寬度描述最大者）、`src`（排除 `data:` 佔位圖、1×1 透明 gif、含 `loading`／`placeholder`／`blank` 字樣的檔名）。
  - 結果轉為絕對網址（`new URL(x, baseUrl)`），非 http(s) 回 `null`。
  - 另提供 `resolveNoscriptImages(root)`：解析 `<noscript>` 內的 `<img>` 字串作為備援。
- **驗證**：`pnpm test`，每種屬性至少一個案例，含相對路徑與 srcset 選最大。

### 2-2-02 feat: 大圖候選收集與聚類
- **UI**：否
- **預計檔案**（4）：`src/engine/image-candidates.ts`、`src/engine/cluster.ts`、`tests/engine/cluster.test.ts`、`tests/fixtures/dom/mixed-ads.html`
- **實作重點**：
  - `collectCandidates(doc, url)`：所有 `<img>`，以 `resolveImageSrc` 取得網址；尺寸取 `naturalWidth/Height`，未載入時取 `width/height` 屬性或 `getBoundingClientRect`，仍未知者保留但標記 `sizeKnown: false`。過濾：已知寬度 < 300px 或面積 < 120,000px²、包在連往其他網域的 `<a>` 中、祖先元素 id／class 含 `ad`、`ads`、`banner`、`sponsor`、`recommend`、`avatar`、`logo`、`comment`（以單字邊界比對，避免誤殺 `header`、`load`）。
  - `clusterCandidates(cands)`：依文件順序走訪，相鄰候選若「共同祖先深度差 ≤ 3」且「已知寬度差 ≤ 15%（任一未知視為相容）或共同祖先以下的結構相同（標籤＋去掉數字的 class）」則歸為同群（結構相同時允許寬度混雜，否則 720/760/1080 會被逐對比較拆開）；群組分數 = 圖片數 × 平均面積（未知面積以群內中位數估）。取最高分群組，至少 2 張（只有 1 張時需寬或高 ≥ 600px 才採用）。
  - 輸出依文件順序排列的 `PageImage[]`，去除重複網址。
- **驗證**：`pnpm test`：`mixed-ads.html`（10 張漫畫圖＋側欄推薦小圖＋外連廣告橫幅＋頭像）只回傳 10 張漫畫圖且順序正確；寬度混雜 720/760/1080 的單一群組不被拆開。

### 2-2-03 feat: 下一話連結偵測
- **UI**：否
- **預計檔案**（3）：`src/engine/next-link.ts`、`tests/engine/next-link.test.ts`、`tests/fixtures/dom/next-links.html`
- **實作重點**：
  - `findNextChapterUrl(doc, url)`、`findPrevChapterUrl(doc, url)`，候選依分數排序：
    1. `<link rel="next">`／`<a rel="next">`（分數高，但若文字是「下一頁」則降分）
    2. `<a>` 文字或 `title`／`aria-label` 完全或開頭符合：`下一話`、`下一章`、`下一集`、`下一回`、`下話`、`下章`、`Next Chapter`、`Next`、`次の話`（大小寫不敏感）
    3. 只含 `›`、`»`、`>` 且位於章節導覽區（祖先 class 含 `chapter`、`nav`、`pager`）的連結
  - 排除：`下一頁`（同話翻頁）、`javascript:`、`#` 開頭、與目前網址相同、不同網域。
  - 上一話對應：`上一話`、`上一章`、`上一集`、`上一回`、`Prev`、`Previous`。
- **驗證**：`pnpm test`：fixture 同時含「下一頁」與「下一話」時選「下一話」；只有 `rel=next` 時採用；外站連結被排除。

### 2-2-04 feat: Canvas 偵測、整合偵測入口與本機測試頁
- **UI**：否
- **預計檔案**（7）：`src/engine/canvas-detect.ts`、`src/engine/detect.ts`、`tests/engine/detect.test.ts`、`dev/fixtures/generic-lazy.html`、`dev/fixtures/canvas.html`、`entrypoints/reader.content.ts`、`package.json`
- **實作重點**：
  - `isCanvasReader(doc)`：頁面中有 ≥ 2 個寬 ≥ 300px、高 ≥ 400px 的 `<canvas>`，或單一 canvas 佔視窗面積 ≥ 40%，且大圖候選 < 2 張 → 視為 Canvas 渲染站。
  - `detectGeneric(doc, url): DetectResult`：Canvas → `{ kind: 'canvas' }`；否則聚類 → `{ kind: 'images', chapter: { title: document.title 去掉站名後綴（` - `、` | `、`_` 之後）, pages, nextUrl, prevUrl, source: 'generic' } }`；都沒有 → `{ kind: 'none' }`。
  - `dev/fixtures/generic-lazy.html`：12 張用 `data-src` 懶載入的灰階佔位圖（以內嵌 SVG data URL 產生「P.1」…「P.12」，寬度 720～1080 混雜）、頂部導覽列、側欄推薦、留言區、懸浮下載提示、「下一話」連結到 `generic-lazy-2.html`（可不存在）。`dev/fixtures/canvas.html`：3 個繪製文字的 canvas。圖片一律本機產生，不連外。
  - `package.json`：加入 `vite` devDependency 與 `"dev:fixtures": "vite dev/fixtures --port 5174"`。
  - `reader.content.ts`：注入後執行 `detectGeneric` 並以 `console.info('[ComicFlow] detect', result)` 印出；`GET_STATUS` 回傳偵測種類與頁數。
- **驗證**：`pnpm test`（detect 對兩種 fixture 結果正確）；`pnpm dev:fixtures` ＋ `pnpm dev` 手動開 Popup，Console 出現 12 頁與下一話網址（無法自動驗證的部分在回報中說明）。
