# 001 注入、取圖與換話策略

- 狀態：已決定（2026-12-05）
- 依據：`docs/design/spike-notes.md`（slice-1-2 探勘與 1-2-H2 實機結果）
- 參考實作：探勘程式在 1-3-02 刪除，需要時用 `git show c9006c5:src/spike/prefetch-probe.ts` 取回（`unpackPacker`、`extractImageUrls`、`findNextChapterUrl`）

## 背景

slice-1-2 要回答三個會影響後續架構的問題：

1. **注入與自動重新進入**：未記住的網站只有點擊圖示得到的 activeTab。換話（`location.assign` 到下一話）後 activeTab 是否被收回？內容腳本是否還能進入閱讀器？
2. **漫畫人取圖方式**：隔離世界讀 DOM 夠不夠？還是要讀主世界變數或呼叫網站 API？圖片是否需要原站 Referer？
3. **預取方式**：`<link rel="prefetch">` 和 `fetch` ＋ 解析，哪個在跳轉後命中快取？跳轉後閱讀紀錄是否更新？

測試方式：curl 靜態分析；Claude 在 Chrome 主世界執行等效腳本；以 CDP 啟動獨立的 Chrome 158（無頭、暫存設定檔）載入擴充套件、`Extensions.triggerAction` 模擬點擊，收集頁面／Popup／Service Worker 的 Console 與 Network。章節：黑色五叶草第1～7话（逐頁）、我独自升级：诸神黄昏第1话（條漫）。

---

## 1. 注入與自動重新進入

### 選項

- A. 未記住的網站換話後由使用者再點一次圖示。
- B. 換話前提示「記住此網站即可換話後自動進入」，只有記住的網站能自動進入。
- C. 換話前通知背景腳本，背景腳本在新頁面載入完成時用 activeTab 再注入一次。

### 實測結果

- 點擊注入、防重複注入、未點擊不注入、記住後 `registerContentScripts` 自動注入、取消記住後不再注入，全部符合預期。
- **同源換話後 activeTab 沒有被收回**：沒有網站權限（`permissions.getAll().origins` 為 `[]`）的分頁，`location.assign` 到下一話後，背景腳本在 `tabs.onUpdated`（`status: 'complete'`）時 `scripting.executeScript` 成功（2/2）。
- 跨網域跳轉沒有測試；漫畫人的換話都在同一網站。
- 無頭模式無法回應 `permissions.request` 對話框，允許／拒絕本身沒有實測（用預先加上 `host_permissions` 的測試版 manifest 驗證後續流程）。

### 決策：採用 C

- 換話前內容腳本在 `sessionStorage` 寫入 `comicflow:resume`（模式、來源網址、時間），並送 `CHAPTER_SWITCH` 給背景腳本，再 `location.assign(下一話)`。
- 背景腳本：
  - 已記住的網站（有網站權限且已註冊）不做事，由註冊的內容腳本自行進入。
  - 未記住的網站：把 `{ tabId, origin, at }` 存進 `chrome.storage.session`（service worker 可能在跳轉期間被終止，不能只放記憶體），該分頁下一次 `status: 'complete'` 時用與 Popup 相同的 `injectReader(tabId)` 注入，然後移除紀錄；60 秒內沒載入完成就丟棄。
  - 注入失敗（跨網域、activeTab 已收回）時靜默放棄，使用者再點一次圖示即可。
- 內容腳本啟動時若有 60 秒內的 `comicflow:resume`，直接以相同模式進入閱讀器並清除標記。
- **不需要**「記住此網站才能換話自動進入」的提示；「記住此網站」只影響「重新整理或從別處打開時是否自動啟動」。
- 這不違反「不主動讀取網頁」：只在使用者點擊圖示啟動過、且由使用者觸發換話的同一分頁內延續。

### 附帶發現（4-1-03 處理）

- Popup 先寫入 `remembered: true` 再等權限對話框；Popup 若在對話框期間被關閉，`remembered: true` 會留下但沒有權限（背景腳本只在有權限時註冊，不會誤注入）。
- `removeSitePermission` 失敗時，`sites` 已改成 `false`，勾選框卻被還原為勾選，兩者不一致。
- 處理原則：**以實際權限為準**。Popup 開啟與背景同步時，`remembered: true` 但沒有權限的紀錄視為未記住並修正；權限移除失敗時把紀錄還原成與權限一致。

---

## 2. 漫畫人取圖方式

### 選項

- A. 隔離世界只讀 DOM 中的 `<img>`。
- B. 背景腳本 `executeScript({ world: 'MAIN' })` 讀頁面全域變數 `newImgs`。
- C. 隔離世界讀出頁面內嵌的打包腳本（`eval(function(p,a,c,k,e,d){…})`）文字，以純字串替換解開字典，取出 `newImgs`。
- D. 呼叫網站自己的分頁 API（`chapterfun.ashx` 一類）。

### 實測結果

- 整話的圖片網址一次全在打包腳本解開後的 `var newImgs = [...]`，**不需要**呼叫 API（D 不需要）。沒有總頁數變數，總頁數就是 `newImgs.length`。
- 逐頁模式（`isBar = false`）DOM 中永遠只有一張 `<img class="lazy">`，**A 拿不到整話**。
- 條漫模式（`isBar = true`，`/m1603864/`）：`newImgs` 180 張，DOM 中也有 180 張 `<img class="lazy" data-src>`，寬 720px。1-2-H1 看到的 75 張是目測誤差，以 `newImgs.length` 為準。
- 隔離世界看不到頁面變數（`pageVarsVisible: false`）；B 實測讀得到 `newImgs`（52 張，與頁數一致）。
- C：`unpackPacker`／`extractImageUrls` 對第1话、第3话、條漫第1话的 HTML 分別解出 52、20、180 個網址，與主世界 `newImgs` 完全相同。
- 圖片網址的 `key=` 在同一話多次請求中穩定不變。
- **圖片有防盜連，CDN 核對 Referer 是否為該圖所屬章節的網址**：本話頁面載入本話圖片，預設 Referer 成功；`no-referrer`、`origin`（只帶網域）都失敗；在本話頁面載入**下一話**的圖片失敗（403）。
- 上一話／下一話網址在 `.view-bottom-bar a`（文字「上一章」「下一章」）的 `javascript:pushHistory('/m…/')` 中；最新一話的下一章是 `/m{cid}-end/`，代表沒有下一話；第 1 話的上一章是 `javascript:void(0);`。

### 決策：採用 C（隔離世界解開打包腳本）

- 目前這一話：從 `document.scripts` 找含 `eval(function(p,a,c,k,e,d)` 的內嵌腳本文字，用 `unpackPacker`（純字串替換，**不用 `eval`／`new Function`**）解開後取出 `newImgs`。逐頁、條漫兩種模式都用這個方式。
- 下一話（預取）：同一支函式套用在 `fetch` 回來的 HTML 字串上，所以 `detect` 和 `parseChapterHtml` 共用一條路徑。
- 不採用 B：要多一趟背景腳本往返，且只能用在目前頁面，下一話仍得用 C；兩條路徑不值得。解不開時（網站改版）退回通用引擎（條漫模式 DOM 仍有全部圖片；逐頁模式則降級）。
- 頁碼同步：**不呼叫**網站的 `nextPage()`／`setReadHistory()`。站方在跳轉到新的一話時會自動寫入「第 N 話第 1 頁」，話數層級的紀錄已保留；話內頁碼不同步，因為網頁版沒有可見的閱讀紀錄入口，而呼叫網站函式需要在主世界執行會改變網站狀態的程式。
- 標題與話數保留網站原文（簡體），不做簡繁轉換。
- 測試樣本：公開章節頁可由 Claude 自行取得（在瀏覽器中 `fetch(location.href)` 取原始 HTML，或 curl 帶一般 Chrome 的 User-Agent；不帶 UA 或連續抓取會拿到「應版權方要求已刪除」頁），**2-3-H1 改由 Claude 處理**。

---

## 3. 預取方式與換話

### 選項

- A. `<link rel="prefetch" href="下一話">`。
- B. `fetch(下一話, { credentials: 'include' })` 解析出圖片網址，再用 `new Image()` 預載前幾張。
- B'. 同 B，但圖片改用 `fetch(圖, { mode: 'no-cors', referrer: 下一話網址 })` 預載。

### 實測結果

| 方式 | 跳轉後下一話 HTML | 跳轉後前幾張圖 |
|---|---|---|
| A（主世界 2 次、擴充套件 2 次） | 一般網路請求，`fromPrefetchCache: false`，**未命中** | 未預取 |
| B（主世界 1 次、擴充套件 2 次） | 一般網路請求，**未命中** | 預載時 403（Referer 是本話網址），**未命中** |
| B'（主世界 1 次、擴充套件 1 次） | 一般網路請求 | **`fromDiskCache: true`**，頁面正常顯示 ✅ |

- 漫畫人章節 HTML 為 `cache-control: private`、`pragma: No-Cache`、非標準 `last-modified`、沒有 `etag`，**任何方式都不會被重用**。壓縮後約 3.6 KB、約 200 ms，影響不大；秒開只能靠預載圖片。
- B／B' 預載的網址與下一話頁面實際使用的網址相同（`sameAsPage` 3/3）。
- **閱讀紀錄**：每次跳轉後站方都送出 `POST /m{下一話}/userdata.ashx`（200），已記住與未記住都一樣。`location.assign` 的實際跳轉能保留原站紀錄。

### 決策

- **不預取 HTML 文件**：不插入 `<link rel="prefetch">`。`fetch(下一話)` 只用來解析圖片清單與再下一話網址（同源、`credentials: 'include'`），不期待它被快取。
- **預載下一話前幾張圖（數量依設定，1～3 張）**：
  - 適配器宣告 `preloadReferrer: 'next-chapter'`（目前只有漫畫人）時採用 B'：`fetch(圖, { mode: 'no-cors', referrer: 下一話網址 })`。理由：這個 Referer 正是使用者打開下一話時瀏覽器本來就會送的同源網址；不改寫標頭、不用 `webRequest`、不偽造跨站來源；回應是 opaque，擴充套件**不讀取內容、不自行儲存**，只留在瀏覽器的 HTTP 快取（與 `<img>` 載入相同）。使用者已同意（2026-12-05）。
  - 其他網站（通用引擎、自訂規則）一律用 `new Image()`；失敗就放棄，不重試、不改 Referer。
  - 預載只在「下一話與目前頁同源」時進行。
- **就緒狀態**：至少一張圖預載成功才算 `ready`；解析或預載失敗是 `failed`，但只要有 `nextUrl`，換話按鈕仍可用（只是不保證秒開）。
- **換話**：`location.assign(nextUrl)`，搭配第 1 節的重新進入流程；不用 `history.pushState`、不在同一頁塞入下一話內容。
- `CLAUDE.md` 的「不下載、不儲存圖片」規則同步加上適配器 `no-cors` 預載的例外說明。

---

## 影響的切片

| 切片 | 變更 |
|---|---|
| `slice-2-3.md` | 2-3-01 的 `SiteAdapter` 新增 `preloadReferrer`；2-3-H1 改由 Claude 取得樣本；2-3-03 改為隔離世界解開打包腳本，新增 `src/adapters/packer.ts` 與測試，不再改 `reader.content.ts` |
| `slice-4-1.md` | 啟動流程不變；4-1-03 加入「以實際權限為準」的同步修正 |
| `slice-5-2.md` | 5-2-01 不預取 HTML、改用適配器宣告決定圖片預載方式；5-2-02 加入背景腳本換話後重新注入（`src/core/reinject.ts`）；5-2-03 調整按鈕停用條件；5-2-H1 加入未記住網站的換話驗收 |
