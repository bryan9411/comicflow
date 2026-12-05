# 技術驗證探勘筆記（slice-1-2）

> 這份筆記記錄 1-2-02、1-2-03 的探勘結果與實機測試步驟，結論在 1-3-01 整理成決策紀錄。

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

（1-2-H2 填寫）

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

（1-2-H2 填寫）
