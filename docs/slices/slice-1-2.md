# slice-1-2 技術驗證原型

> 階段：slice-1 技術驗證與專案骨架
> 上一個子切片：slice-1-1 專案骨架｜下一個子切片：slice-1-3 決策紀錄

## 目標

在寫正式功能前，先用最小程式驗證三個高風險問題，結論寫進 slice-1-3 的決策紀錄：

1. **權限流程**：開啟 Popup（activeTab）注入內容腳本、按「記住此網站」請求單一網站權限並用 `registerContentScripts` 自動啟用，是否如預期？**跳到下一話（實際網址跳轉）後，未記住的網站還能不能自動重新進入閱讀器？**（activeTab 授權在分頁換頁後可能被收回，這會直接影響 slice-5-2 的換話設計。）
2. **漫畫人取圖**：一話的圖片網址從哪裡來？（DOM 中的 `<img>`／懶載入屬性／頁面腳本中的變數或打包過的 `eval` 程式／逐頁翻頁的另一支 API）需不需要在頁面主世界（MAIN world）執行腳本才拿得到？下一話連結在哪？圖片是否有 Referer 防盜連？
3. **換話快取**：在目前頁面預取下一話（`<link rel="prefetch">` 或 `fetch`）後，用 `location.assign` 跳轉時，下一話的 HTML 與前幾張圖是否命中瀏覽器快取？

1-2-01 的程式是正式程式（之後沿用）；1-2-02、1-2-03 的探勘程式放在 `src/spike/`，在 1-3-02 刪除。

## 必讀

- `docs/PROMPT.md` 的「## 2. 隱私安全授權與智慧自動找規則」「## 5. 節制預載與秒開換話」

## 完成條件

- 1-2-H2 中使用者回報了三個問題的實機結果（貼上 Console 輸出與 Network 截圖或文字描述）。

---

## Commits

### 👤 1-2-H1 提供漫畫人測試網址
- 請提供 3～5 個漫畫人（manhuaren.com）章節網址，盡量涵蓋：一般黑白漫畫（例如預覽稿用的 `https://www.manhuaren.com/m1377592/`）、含雙頁跨頁圖的一話、某作品的最新一話（沒有下一話）、彩色條漫類作品（若有）、需要登入或付費的一話（若有）。
- 同時告訴 Claude：你平常是用電腦版還是手機版網址、是否登入、閱讀紀錄在網站哪裡看得到。
- Claude 可用 `curl` 抓這些網址的 HTML 做初步分析（只讀公開頁面）。
- **結果（2026-12-05）**：使用者提供 352 話，其餘由 Claude 在站上找出。網頁版首頁只有 App 下載頁，沒有可見的登入、書架或閱讀紀錄入口，因此不另外核對網站端的閱讀紀錄。

  | 情境 | 網址 | 觀察 |
  |---|---|---|
  | 一般黑白（使用者提供） | `https://www.manhuaren.com/m1377592/` | 黑色五叶草 第352话，13 頁逐頁翻；標題含「试看版」並有「开通VIP」提示，可能只開放部分頁（未確認） |
  | 雙頁跨頁圖 | `https://www.manhuaren.com/m191225/` | 黑色五叶草 第1话，52 頁；第 3、47、48、51 頁為橫向（約 1800×1333） |
  | 最新一話（沒有下一話） | `https://www.manhuaren.com/m1779800/` | 黑色五叶草 第392话，22 頁；「下一章」指向 `/m1779800-end/`（「本漫画已完结」頁） |
  | 彩色條漫 | `https://www.manhuaren.com/m1603864/` | 我独自升级：诸神黄昏 第1话；同一頁直排 75 張圖、寬 720，沒有頁碼 |
  | 需登入或付費 | — | 未找到明確樣本 |

- **給 1-2-02 的初步觀察**：
  - 不帶 Cookie、不執行腳本的 `curl` 只拿到「應版權方要求已刪除」的頁面，實際內容要在瀏覽器裡才看得到，探勘以瀏覽器為準。
  - 逐頁模式一次只有一張 `<img class="lazy" data-src=…>`，圖片網址形如 `https://manhua…cdndm5.com/18/17481/1779800/1_2795.jpg?cid=1779800&key=…`；翻頁用頁面函式 `nextPage()`／`prevPage()`。
  - 換話用 `javascript:pushHistory('/m1380104/')`，內部是 `location.replace(url)`；目錄頁為 `/chapterlist{作品id}/`。

### 1-2-01 feat: 點擊注入與記住此網站（最小 Popup）
- **UI**：否（暫時的原生 HTML Popup，4-1-02 改寫為 Preact）
- **預計檔案**（8）：`wxt.config.ts`、`entrypoints/background.ts`、`entrypoints/popup/index.html`、`entrypoints/popup/main.ts`、`entrypoints/reader.content.ts`、`src/core/permissions.ts`、`src/core/site-registry.ts`、`tests/core/site-registry.test.ts`
- **實作重點**：
  - `wxt.config.ts`：加入 `optional_host_permissions: ['https://*/*', 'http://*/*']`（安裝時不顯示警告，只在記住網站時針對單一來源請求）。
  - `src/core/permissions.ts`：`originPattern(url)` → `https://www.manhuaren.com/*`；`hasSitePermission(origin)`、`requestSitePermission(origin)`、`removeSitePermission(origin)`（包裝 `chrome.permissions.*`）。
  - `src/core/site-registry.ts`：在 `chrome.storage.local` 的 `sites` 鍵儲存 `{ [origin]: { remembered: boolean, rememberedAt: number } }`；提供 `getSite`、`rememberSite`、`forgetSite`、`listRememberedSites`；另提供 `syncContentScripts()`：依已記住且仍有權限的來源呼叫 `chrome.scripting.registerContentScripts`／`updateContentScripts`／`unregisterContentScripts`（id 固定 `comicflow-reader`，`js` 為 reader 內容腳本的建置路徑，`runAt: 'document_idle'`，`persistAcrossSessions: true`）。
  - `entrypoints/background.ts`：`runtime.onInstalled`、`runtime.onStartup` 與 `permissions.onRemoved` 時呼叫 `syncContentScripts()`。
  - Popup（原生 TS）：開啟時以 `chrome.scripting.executeScript({ target: { tabId }, files: [reader 腳本] })` 注入目前分頁（Popup 開啟即取得 activeTab 授權）；顯示目前網站來源；一個「記住此網站」勾選框（勾選 → `requestSitePermission` → `rememberSite` → `syncContentScripts`；取消 → 反向）。`chrome://` 等無法注入的頁面顯示「此頁面無法使用 ComicFlow」。
  - `entrypoints/reader.content.ts`：用 `window.__comicflowInjected` 防止重複注入；印出 `[ComicFlow] reader injected via <popup|registered>`（從 `document.currentScript` 無法判斷時，由 Popup 注入前先寫 `chrome.storage.session` 或在注入後 `tabs.sendMessage` 告知來源）。
  - 測試：`site-registry` 以 `fakeBrowser` 驗證記住、忘記、列出。
- **驗證**：`pnpm test` 通過；`pnpm dev` 後手動：開 Popup → Console 出現 injected；勾選記住 → 重新整理頁面 → 不開 Popup 也出現 injected；取消記住 → 重新整理不再注入。結果於 1-2-H2 一併回報。

### 1-2-02 spike: 漫畫人圖片來源與下一話連結探勘
- **UI**：否
- **預計檔案**（4）：`src/spike/manhuaren-probe.ts`、`src/spike/main-world-probe.ts`、`entrypoints/reader.content.ts`、`docs/design/spike-notes.md`
- **實作重點**：
  - 先用 `curl -A '<一般 Chrome UA>'` 抓 1-2-H1 的網址，分析 HTML：圖片是否直接在 DOM、懶載入屬性名稱、頁面內是否有 `eval(function(p,a,c,k,e,d)…)` 之類打包腳本、是否另外呼叫 `chapterfun.ashx` 一類的 API、下一話連結的選擇器與文字、總頁數放在哪。發現寫進 `docs/design/spike-notes.md`。
  - `manhuaren-probe.ts`：在內容腳本（隔離世界）列出所有 `<img>`（src、各 `data-*`、naturalWidth/Height）、`<canvas>` 數量與尺寸、符合「下一話／下一章／Next」的連結。
  - `main-world-probe.ts`：若 HTML 分析顯示圖片清單在頁面變數中，用 `chrome.scripting.executeScript({ world: 'MAIN', func })` 讀出相關全域變數（只讀，不修改）並以 `window.postMessage` 傳回內容腳本印出。
  - 檢查圖片是否在 `<img>` 以外的方式（例如逐頁點擊才載入下一張）。測試用 `new Image()` 直接載入圖片網址是否成功（Referer 限制）。
  - 內容腳本載入時呼叫 probe，將結果整理成一段 JSON 印到 Console，方便使用者貼回。
- **驗證**：`pnpm build` 成功；`spike-notes.md` 記錄 curl 分析結果；實機結果於 1-2-H2 回報。

### 1-2-03 spike: 下一話預取與快取命中驗證
- **UI**：否
- **預計檔案**（4）：`src/spike/prefetch-probe.ts`、`entrypoints/reader.content.ts`、`entrypoints/background.ts`、`docs/design/spike-notes.md`（背景腳本負責跳轉後試注入，檢查 activeTab 是否被收回）
- **實作重點**：
  - 依 1-2-02 找到的下一話網址，比較兩種預取：A. 插入 `<link rel="prefetch" href="下一話">`；B. `fetch(下一話, { credentials: 'include' })` 並解析出前 3 張圖網址後 `new Image()` 預載。
  - 在 Console 提供 `__comicflowSpike.prefetch('A'|'B')` 與 `__comicflowSpike.go()`（`location.assign`）兩個指令，讓使用者分別測試。
  - 在 `spike-notes.md` 寫下實機測試步驟：開 DevTools → Network（勾選 Preserve log、不勾 Disable cache）→ 執行預取 → 執行 go → 觀察下一話文件與圖片的 Size 欄是否為 `(prefetch cache)`／`(disk cache)`／`(memory cache)`，以及網站的閱讀紀錄是否更新到下一話。
  - 同時觀察：跳轉後未記住網站的分頁，Popup 未開啟時內容腳本是否仍在（驗證 activeTab 是否被收回）。
- **驗證**：`pnpm build` 成功；實機結果於 1-2-H2 回報。

### 👤 1-2-H2 實機操作原型並回報結果
- `pnpm dev`（或 `pnpm build` 後載入 `.output/chrome-mv3/`），依 `docs/design/spike-notes.md` 的步驟在 1-2-H1 的網址操作。
- 回報給 Claude：
  1. 1-2-01 三個情境（開 Popup 注入、記住後自動注入、取消記住）的結果。
  2. 1-2-02 Console 印出的 JSON（可刪減圖片網址中的金鑰參數）。
  3. 1-2-03 兩種預取方式的 Network 觀察結果、閱讀紀錄是否更新、跳轉後未記住網站是否仍有內容腳本。
- **結果（2026-12-05）**：使用者請 Claude 代為操作。Claude 以 CDP 啟動獨立的 Chrome，載入擴充套件並模擬點擊圖示完成三個問題的實測，結果與結論在 `docs/design/spike-notes.md` 的「1-2-H2 擴充套件實測」。未實測：權限對話框的允許／拒絕（無頭模式無法操作，改用預帶網站權限的暫存測試版驗證記住流程）、條漫作品。
