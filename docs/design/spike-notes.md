# 技術驗證探勘筆記（slice-1-2）

> 這份筆記記錄 1-2-02、1-2-03 的探勘結果與實機測試步驟。結論已整理成決策紀錄 `docs/design/001-injection-image-source-and-chapter-switch.md`；探勘程式在 1-3-02 刪除，原始碼見 commit `c9006c5`。

## 1-2-02 漫畫人圖片來源與下一話連結

### curl 分析（2026-12-05）

用一般 Chrome 的 User-Agent（`curl -A 'Mozilla/5.0 … Chrome/131…'`）抓 1-2-H1 的四個網址，都回 200 與正常章節頁（14～22 KB）；1-2-H1 時不帶 UA 只拿到「應版權方要求已刪除」頁，判斷是依 UA 分流。以下是靜態分析（未執行頁面腳本）。

| 網址 | 標題 | `isBar` | `newImgs` 字典中的頁數 token |
|---|---|---|---|
| `/m1377592/` | 黑色五叶草 第352话,试看版 | `false` | 12 |
| `/m191225/` | 黑色五叶草 第1话 | `false` | 51 |
| `/m1779800/` | 黑色五叶草 第392话 | `false` | 21 |
| `/m1603864/` | 我独自升级：诸神黄昏 第1话 | `true` | 179 |

頁數 token 是從打包腳本的字典粗估（`頁碼_亂數` 形式的字串數），和 1-2-H1 在瀏覽器看到的頁數（13、52、22、75）有落差，以實機 `newImgs.length` 為準。

**圖片網址來源**

- HTML 中**沒有**漫畫圖片：`<div class="view-main-1 readForm" id="cp_img">` 是空的。
- 頁面內嵌一段 `eval(function(p,a,c,k,e,d){…})` 打包腳本，字典裡有 `var`、`newImgs`、`https`、`cdndm5`、`jpg`、`cid`、`key`、`type` 與每頁的 `頁碼_亂數`，解開後應為 `var newImgs = ['https://manhua…cdndm5.com/{x}/{mid}/{cid}/{頁碼_亂數}.jpg?cid=…&key=…&type=…', …]`，也就是**整話的圖片網址一次全在頁面全域變數 `newImgs`**，不需要另外呼叫 `chapterfun.ashx` 一類的 API。
- 站方的 `chapternew.js` 依 `isBar` 決定：
  - `isBar = true`（條漫／卷軸）：為每個網址建立 `<img class="lazy" src="page_default_img.png" data-src="真實網址">` 放進 `#cp_img`，捲動時由 `lazyloadimgNew.js` 把 `data-src` 換到 `src`。
  - `isBar = false`（逐頁）：只建立**一張** `<img class="lazy">`；`nextPage()`／`prevPage()` 先用 `new Image()` 載入 `newImgs[newPageIndex]`，載完再換掉那張圖的 `src`。所以 DOM 裡永遠只有目前那一頁。
- 結論：逐頁模式**只看 DOM 拿不到整話圖片**，要從主世界讀 `newImgs`（`executeScript({ world: 'MAIN' })`），或在隔離世界讀出打包腳本文字自行解字典（純字串替換即可，不需要 `eval`）。兩者都待實機確認。

**頁面全域變數**（內嵌 `<script>` 直接宣告）

`DM5_CID`、`DM5_MID`、`DM5_CURRENTURL`、`DM5_CHAPTERENDURL`、`DM5_READMODE`、`DM5_USERID`、`cid`、`mid`、`USER_ID`、`isBar`、`CSSHOST`。沒有總頁數變數，總頁數就是 `newImgs.length`。

**上一話／下一話連結**

```html
<a class="view-bottom-bar-item" href="javascript:pushHistory('/m1779798/');">上一章</a>
<a class="view-bottom-bar-item" href="javascript:prevPage();">上一页</a>
<a class="view-bottom-bar-item" href="javascript:nextPage();">下一页</a>
<a class="view-bottom-bar-item" href="javascript:pushHistory('/m1779800-end/');">下一章</a>
```

- 選擇器：`.view-bottom-bar a`（文字「下一章」）；固定工具列 `.view-fix-bottom-bar a` 也有同樣的 `pushHistory(…)`，但沒有文字。逐頁讀到最後一頁時另有 `.win-pay-chapter` 彈窗連結。
- 網址藏在 `javascript:` 連結裡，通用偵測要能從 `pushHistory('…')` 取出路徑（`resolveScriptHref` 已處理）。
- 最新一話的下一章是 `/m{cid}-end/`，就是 `DM5_CHAPTERENDURL`；看到這個網址代表**沒有下一話**。
- `pushHistory(url)` 的實作是 `location.replace(url)`（會取代瀏覽紀錄中的目前項目，按「上一頁」回不到上一話）。ComicFlow 依產品規則改用 `location.assign`。

**站方閱讀紀錄**

- `setReadHistory(cid, mid, page, uid)` 以 `POST /userdata.ashx`（`{ cid, mid, page, uid, language: 1, tp: 8 }`）寫入。
- 呼叫時機：首次載入第 1 頁、`nextPage()`／`prevPage()` 換頁、條漫模式捲動到新的一頁。
- 影響：只要實際跳轉到下一話網址，站方腳本就會寫入「第 N 話第 1 頁」，換話的紀錄沒問題；但 ComicFlow 自己排版、**不呼叫站方的 `nextPage()` 時，話內頁碼不會更新**。是否需要在閱讀時呼叫站方函式同步頁碼，留給 1-3-01 決定（網頁版沒有可見的閱讀紀錄入口，見 1-2-H1）。

### 探勘程式

- `src/spike/manhuaren-probe.ts`：隔離世界列出所有 `<img>`（`src`、`data-*`、`naturalWidth/Height`）、`<canvas>` 尺寸、文字符合「下一话／下一章／Next」的連結與解析出的網址，並檢查隔離世界看不看得到 `newImgs`。
- `src/spike/main-world-probe.ts`：內容腳本送訊息給背景腳本，背景腳本以 `executeScript({ world: 'MAIN' })` 讀出上表的全域變數與 `nextPage` 等函式是否存在（只讀）。
- 圖片防盜連：拿 `newImgs` 最後兩張（頁面還沒載入過，避免命中快取）用 `new Image()` 載入，一張帶預設 Referer、一張 `referrerPolicy = 'no-referrer'`。
- 輸出中網址的 `key=` 參數已遮成 `…`。

### 實機步驟（1-2-H2）

1. `pnpm build`，在 `chrome://extensions` 開啟開發人員模式並載入 `.output/chrome-mv3/`（或 `pnpm dev`）。
2. 開 1-2-H1 的四個網址，各自打開 DevTools → Console，點 ComicFlow 圖示開啟 Popup。
3. Console 會出現 `[ComicFlow spike] 1-2-02 probe` 與一段 JSON，整段複製貼回。重點欄位：
   - `isolated.images.listed`：DOM 裡有幾張漫畫圖、懶載入屬性名稱（預期 `data.src`）。
   - `isolated.pageVarsVisible`：預期 `false`。
   - `main.vars.newImgs.length`：整話頁數；`main.functions`：`nextPage` 等是否存在。若 `main` 是 `{ error }`，請一併貼上。
   - `imageLoad`：兩種 Referer 是否都 `ok: true`。
   - `isolated.nextLinks`：「下一章」的 `resolved` 網址。
4. 條漫（`/m1603864/`）往下捲一段後，在 Console 上方的執行環境選單選「ComicFlow」，執行 `__comicflowSpike.probe()` 再印一次，看捲動後 DOM 圖片的 `src` 是否換成真實網址。
5. 另外在 Network 面板看 `newImgs` 圖片的請求標頭是否帶 `Referer: https://www.manhuaren.com/…`。

### 實機結果

（2026-12-05，Claude 透過 Claude in Chrome 在使用者的 Chrome 中操作。**沒有載入 ComicFlow 擴充套件**，探勘程式的邏輯改在頁面主世界用 DevTools 等效的 JavaScript 執行；經由擴充套件的實測見文末「1-2-H2 擴充套件實測」，結果一致。）

網址：`/m191225/`（黑色五叶草 第1话，逐頁模式）。

- 主世界讀得到 `newImgs`（52 張，與頁數一致），`isBar = false`、`DM5_CHAPTERENDURL = "/m191225-end/"`、`pageNow = 1`、`imgsLen = 1`。
- `nextPage`、`prevPage`、`pushHistory`、`setReadHistory`、`openwinnextchapter` 都存在。
- DOM 中只有一張 `<img class="lazy">`（1107×1600，有 `data-src`），沒有 `<canvas>`。證實逐頁模式只看 DOM 拿不到整話。
- 「下一章」：`javascript:pushHistory('/m191589/')`，與 curl 分析一致。第 1 話的「上一章」是 `javascript:void(0);`。
- 頁面有 `<meta name="referrer" content="no-referrer-when-downgrade">`。
- **圖片有防盜連**：用 `new Image()` 從本話頁面載入本話的圖，預設 Referer（完整章節網址）成功（2/2）；`referrerPolicy = 'no-referrer'`（2/2）與 `'origin'`（只帶 `https://www.manhuaren.com/`，1/1）都失敗。
- 1-2-03 時進一步發現：從本話頁面載入**下一話**的圖也失敗（3/3），推測 CDN 會核對 Referer 是否為該圖所屬章節的網址。

條漫補測（2026-12-05，1-3-01 時 Claude 在內建瀏覽器開 `/m1603864/`，主世界讀取）：

- `isBar = true`、`newImgs.length = 180`（檔名 `1_…`～`180_…` 不重複），`#cp_img` 中也有 180 張 `<img class="lazy">`，`data-src` 與 `newImgs` 一致，寬 720px。
- 1-2-H1 看到的 75 張是目測誤差；`unpackPacker` 解出的 180 個網址正確。


## 1-2-03 下一話預取與快取命中

### 事前觀察（curl，2026-12-05）

- 章節 HTML 的回應標頭：`cache-control: private`、`pragma: No-Cache`，`last-modified` 等於回應時間（而且不是標準的 HTTP 日期格式），沒有 `max-age`、`ETag`。依 HTTP 快取規則，`fetch` 存進快取的 HTML 在跳轉時**應該不算新鮮**，會重新向伺服器要；`<link rel="prefetch">` 在 Chrome 有 5 分鐘內不檢查新鮮度的例外，預期 A 比較可能命中。以實機為準。
- 不帶 Cookie 的 curl 連續抓同一話，第二次就拿到「應版權方要求已刪除」頁（約 4 KB），站方會依請求特徵回不同內容。`fetch` 預取在瀏覽器內帶著 Cookie，預期拿得到正常頁，但要看實機輸出的 `bytes`、`imageCount`。
- `unpackPacker`／`extractImageUrls` 以 1-2-02 時抓下的 `/m191225/`、`/m1603864/` HTML 驗證，分別解出 52、180 個圖片網址（後者瀏覽器中看到 75 張，原因待實機確認），`findNextChapterUrl` 取得 `/m191589/`、`/m1603865/`。
- 圖片網址帶 `key=`。若每次請求 HTML 時 `key` 都不同，B 預載的圖片網址就和跳轉後頁面實際載入的網址不同，必定不會命中。抵達報告中的 `preloaded[].sameAsPage` 會回答這點。

### 探勘程式

- `src/spike/prefetch-probe.ts`
  - `__comicflowSpike.prefetch('A' | 'B', 網址?)`：預設網址是本頁「下一章」（`.view-bottom-bar`），最新一話（`-end/`）會先警告。
    - A：插入帶 `data-comicflow` 的 `<link rel="prefetch">`，印出 `load`／`error` 與耗時。
    - B：`fetch(下一話, { credentials: 'include' })`，印出狀態碼、HTML 長度、快取相關標頭、解出的圖片數，並用 `new Image()` 預載前 3 張。
    - 兩者都把「從哪一話、預取到哪一話、方式、預載的圖片網址」寫進網站的 `sessionStorage`（`comicflow-spike-prefetch`），供跳轉後比對。
  - `__comicflowSpike.go(網址?)`：先通知背景腳本「這個分頁要跳轉了」，再 `location.assign(下一話)`。
  - 抵達下一話後，只要 ComicFlow 有注入（已記住網站會自動注入；未記住則開 Popup），Console 會印出 `[ComicFlow spike] 1-2-03 arrival`：
    - `document`：`transferSize` 為 0 且 `decodedBodySize` 大於 0，或 `deliveryType` 為 `cache`，代表 HTML 來自快取。
    - `firstPageImages`：頁面前 3 張圖的資源計時。跨網域圖片沒有 `Timing-Allow-Origin` 時大小都是 0，**以 Network 面板的 Size 欄為準**。
    - `preloaded`：B 預載的網址與頁面實際網址是否相同（`sameAsPage`）。
  - 背景腳本：收到通知後，在該分頁下一次載入完成時用 `scripting.executeScript` 注入一段只印 Console 的程式。
    - 成功：**頁面** Console 出現「背景腳本在跳轉後成功注入（未記住網站，activeTab 仍有效）」。
    - 失敗：**Service Worker** Console 出現「跳轉後注入失敗（activeTab 已收回）」與錯誤訊息（`chrome://extensions` → ComicFlow →「Service Worker」連結開啟）。

### 實機步驟（1-2-H2）

準備：`pnpm build` 後在 `chrome://extensions` 重新載入 `.output/chrome-mv3/`；開 DevTools → Network，**勾選 Preserve log、不要勾 Disable cache**；Console 也勾選 Preserve log。另開 ComicFlow 的 Service Worker DevTools。

每次測試都用一個**還沒看過的**章節（例如 `/m191225/` 的下一話 `/m191589/`、再下一話……），避免之前的瀏覽已經把下一話放進快取。

1. **A 方式，未記住網站**：先確認 Popup 的「記住此網站」沒有勾選。開一話 → 點 ComicFlow 圖示開 Popup 注入 → 關 Popup → Console 執行環境選「ComicFlow」→ `__comicflowSpike.prefetch('A')` → 看到 `prefetch A` 輸出後執行 `__comicflowSpike.go()`。
   - 記下：Network 中下一話文件那一列的 Size 欄（`(prefetch cache)`／`(disk cache)`／一般大小）與 Time。
   - 記下：頁面 Console 是否出現「背景腳本在跳轉後成功注入」，或 Service Worker Console 出現「跳轉後注入失敗」。
   - 再開 Popup 注入一次，Console 會印出 `1-2-03 arrival`，整段複製。
2. **B 方式，未記住網站**：換一個沒看過的章節，同上但執行 `__comicflowSpike.prefetch('B')`。
   - 另外記下：Network 中預載的 3 張圖在跳轉後是否以 `(disk cache)`／`(memory cache)` 載入，或重新下載。
3. **A 或 B，已記住網站**：勾選「記住此網站」後重複一次（跳轉後不用開 Popup，`arrival` 會自動印出），確認記住時抵達報告與注入都正常。
4. **閱讀紀錄**：1-2-02 發現站方以 `POST /userdata.ashx` 寫入閱讀紀錄。在 Network 篩選 `userdata`，確認跳轉後下一話有送出這個請求（`cid` 為下一話）。網頁版沒有可見的閱讀紀錄入口（見 1-2-H1），以這個請求為準。

### 實機結果

（2026-12-05，同上：Claude 在使用者的 Chrome 中以頁面主世界的 JavaScript 執行，沒有經過 ComicFlow 擴充套件。每次都用沒看過的章節：第1话 → 第2话 → 第3话 → 第4话。）

| 方式 | 預取 | 跳轉後下一話 HTML | 跳轉後前幾張圖 |
|---|---|---|---|
| A `<link rel="prefetch">`（2 次） | `load`，約 200 ms | **未命中**：Network 出現第二次 GET，`transferSize` 約 3.7 KB、約 180～205 ms | 未預取 |
| B `fetch` + `new Image()` | HTML 200、約 195 ms、20 張圖網址 | **未命中**：同上（約 184 ms） | `new Image()` 預載**全部失敗**（防盜連，見下） |
| B' `fetch` + `fetch(圖, { mode: 'no-cors', referrer: 下一話網址 })` | 2 張預載後，從本頁用 `<img>` 載入成功（7 ms，來自快取） | — | 第 1 張圖的資源計時 `duration` 為 0，**命中快取**；頁面圖片正常顯示 |

- **HTML 不會被快取重用**：連續兩次 `fetch` 同一話都走網路（`transferSize` 都是 3670），標頭為 `cache-control: private`、`pragma: No-Cache`、非標準格式的 `last-modified`，沒有 `etag`。`<link rel="prefetch">` 也沒有命中。HTML 只有 3～4 KB（壓縮後）、約 200 ms，影響不大，秒開要靠圖片。
- **圖片網址穩定**：同一話連續兩次取得的 `key=` 相同，`fetch` 本頁 HTML 解出的網址與頁面 `newImgs` 完全相同，B 預載的 3 個網址與跳轉後頁面的網址一致（`sameAsPage` 3/3）。
- **防盜連影響預載**：在本話頁面 `new Image()` 下一話的圖會失敗；改用 `fetch(no-cors)` 並把 `referrer` 設成下一話網址（同源網址，瀏覽器允許）可以成功，且會存進 HTTP 快取供下一話的 `<img>` 使用。**這等於替請求填上「下一話頁面會送的 Referer」，是否符合「不繞過網站保護」的產品規則，要在 1-3-01 決定。**
- **閱讀紀錄**：每次跳轉後，Network 都出現 `POST /m{下一話}/userdata.ashx`（200），站方寫入了下一話的閱讀紀錄。
- `unpackPacker` 的邏輯在瀏覽器中對第3话 HTML 也正確解出 20 個網址。

## 1-2-H2 擴充套件實測（2026-12-05）

Claude 以 CDP（`--remote-debugging-pipe`）啟動獨立的 Chrome 158（暫存設定檔、無頭模式），用 `Extensions.loadUnpacked` 載入 `.output/chrome-mv3/`，以 `Extensions.triggerAction` 模擬點擊工具列圖示，在內容腳本的隔離世界執行 `__comicflowSpike` 指令，並收集頁面、Popup、Service Worker 的 Console 與 Network 事件。每個情境都用新設定檔（快取為空），章節為黑色五叶草第1～7话。測試腳本放在 Claude 的暫存資料夾，未加入專案。

### 1-2-01 權限流程

| 情境 | 結果 |
|---|---|
| 未記住，點擊圖示 | Popup 顯示「已在此分頁啟動」，頁面 Console 出現 `[ComicFlow] reader injected via popup` 與 1-2-02 probe。✅ |
| 同一頁再點一次 | `reader injected again via popup`，防重複注入有效。✅ |
| 有網站權限但未記住，不點圖示 | 沒有注入、沒有註冊內容腳本，符合「不主動讀取網頁」。✅ |
| 勾選「記住此網站」 | `sites` 寫入 `remembered: true`，註冊 `comicflow-reader`（`matches: https://www.manhuaren.com/*`、`persistAcrossSessions: true`）；重新整理後不點圖示即出現 `reader injected via registered`。✅（見下方限制） |
| 取消勾選 | `remembered: false`、內容腳本取消註冊，重新整理後不再注入。✅（見下方限制） |

限制：
- 無頭模式無法回應 `permissions.request` 的權限對話框（Promise 一直等待）。所以「記住／取消」改用暫存的測試版 manifest（預先加上 `host_permissions: https://www.manhuaren.com/*`）驗證註冊與取消註冊。**權限對話框本身的允許／拒絕沒有實測。**
- 測試版因為網站權限是必要權限，取消勾選時 `permissions.remove` 回報 `You cannot remove required permissions`，勾選框被還原成勾選。正式版的權限是選用權限，不會發生這個錯誤，但這也顯示：`removeSitePermission` 失敗時，`sites` 已改成 `false`，勾選框卻顯示勾選，兩者不一致（4-1-02 改寫 Popup 時處理）。
- Popup 的設計是先寫入 `remembered: true` 再等權限對話框；若使用者拒絕，`forgetSite` 會還原。但如果 Popup 在對話框期間被關閉，`remembered: true` 會留下（背景腳本只在有權限時註冊，不會誤注入）。

### activeTab 在換話後是否被收回

**沒有被收回（同源跳轉）。** 未記住、沒有網站權限（`permissions.getAll().origins` 為 `[]`）的分頁，點擊圖示注入後執行 `go()`（`location.assign` 到下一話），背景腳本在新頁面載入完成時 `executeScript` 成功，A、B 兩次都出現「背景腳本在跳轉後成功注入（未記住網站，activeTab 仍有效）」。

→ 換話後即使沒記住網站，背景腳本也能自動重新進入閱讀器，不需要使用者再點一次圖示。跨網域跳轉沒有測試（換話都在同一網站）。

### 1-2-03 經由擴充套件的預取結果

| 方式 | 預取 | 跳轉後 HTML | 跳轉後前 2 張圖 |
|---|---|---|---|
| A `<link rel="prefetch">`（未記住、已記住各 1 次） | `load` | 一般網路請求，`fromPrefetchCache: false` | 一般網路請求 |
| B `fetch` + `new Image()`（未記住、已記住各 1 次） | HTML 200；3 張圖 **403**（Referer 是本話網址） | 一般網路請求 | 一般網路請求（403 不會被快取） |
| B' `fetch` + `fetch(圖, { mode: 'no-cors', referrer: 下一話網址 })`（在內容腳本隔離世界） | 2 張 200，請求的 Referer 確實是下一話網址 | 一般網路請求 | **`fromDiskCache: true`** ✅ |

- 換話後站方每次都送出 `POST userdata.ashx`，閱讀紀錄有更新。
- 抵達報告的 `preloaded[].sameAsPage` 都是 `true`：預載的圖片網址與下一話實際使用的相同。
- 已記住網站時，跳轉後內容腳本自動注入並印出 `arrival`，背景腳本的試注入也成功（已記住，有網站權限）。

### 給 1-3-01 的結論

1. **注入**：點擊注入 + 記住後 `registerContentScripts` 的流程可行。同源換話後 activeTab 仍有效，未記住的網站也能在換話後由背景腳本自動重新注入。
2. **取圖**：漫畫人逐頁模式要從主世界讀 `newImgs`（`executeScript({ world: 'MAIN' })`），或在隔離世界解開打包腳本（`unpackPacker`，不用 `eval`）；兩種都可行。條漫（`isBar = true`）沒有經由擴充套件實測，1-3-01 在內建瀏覽器補測主世界結果（見 1-2-02 實機結果）。
3. **換話快取**：HTML 無法被快取（`cache-control: private`），每次約 3.6 KB、約 200～500 ms。秒開只能靠預載下一話的圖片；而預載下一話的圖必須讓請求帶下一話網址當 Referer（B'）。**這是否算「繞過網站保護」需要使用者決定。** 如果不採用 B'，換話後才開始載圖，只能靠話內的節制預載。

→ 決策見 001：未記住的網站換話後由背景腳本重新注入；漫畫人在隔離世界解開打包腳本取圖；不預取 HTML，只有宣告 `preloadReferrer` 的適配器用 B' 預載下一話前幾張圖（使用者已同意），其他網站用 `new Image()`。
