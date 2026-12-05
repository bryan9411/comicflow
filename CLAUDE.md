# ComicFlow

Chrome 線上漫畫純淨閱讀擴充套件（Manifest V3）：點擊授權後重構漫畫網站版面，提供條漫／單頁／雙頁閱讀、節制預載與秒開換話，並保留原站閱讀紀錄。

## 文件索引

| 文件 | 用途 |
|---|---|
| `docs/STATUS.md` | 所有切片與 Commit 的勾選清單（不要整份讀，見下方流程） |
| `docs/slices/` | 每個子切片一份實作文件；只讀目前這一份 |
| `docs/PROMPT.md` | 完整規格。**參考用，平常不要整份讀；只在切片文件指名章節時讀該章節**。只存在本機（已列入 `.gitignore`），不要 commit |
| `docs/design/design-system.md` | 設計系統（色彩、字級、間距、圓角、動態）。其中提到的 `components/` 未提供，忽略 |
| `docs/design/mockups/*.html` | Stitch 預覽稿，只讀切片文件指名的那一份 |
| `docs/design/00X-*.md` | 技術決策紀錄 |

## 「請繼續實作」流程

1. 用 `grep -n -m1 -E '^  - \[ \]' docs/STATUS.md` 找第一個未勾選的項目，不要整份讀 STATUS.md。從編號推得切片文件：`X-Y-NN` → `docs/slices/slice-X-Y.md`；`X-0-NN` → `docs/slices/slice-X.md`。
2. 如果是 👤 人工項目：依「自己測試，不交給使用者」由 Claude 自己完成（實機測試、找測試網址、收集 Console／Network 結果），完成後照步驟 6、7 勾選與回報。只有真的做不到時才停下，說明為什麼做不到、需要使用者做什麼、完成後要提供什麼。
3. 只讀那一支切片文件與它「必讀」列出的資料，不讀其他切片文件。需要了解既有程式碼時先用 CodeGraph 查詢（見「節省讀取量」），查不到再讀原始碼。
4. 只實作這一個 Commit。檔案數超過上限（8 支）時先停下，提出拆成 `a`、`b`、`c` 的方案（例如 `2-3-01a`、`2-3-01b`），使用者同意後更新 STATUS.md 與切片文件再繼續。切片文件標示「UI：是」時，先啟用 frontend-design skill。
5. 執行切片文件的「驗證」，以及專案的 `pnpm lint`、`pnpm typecheck`、`pnpm test`（1-1-02 完成後可用）。驗證寫著「手動」「實機」的部分也由 Claude 自己在 Chrome 中執行（見「自己測試，不交給使用者」）。
6. 在 STATUS.md 勾選這個 Commit；子切片的最後一個 Commit 也勾選子切片。只讀該行附近（步驟 1 的行號搭配 offset／limit）再修改，和程式碼放在同一個 commit。
7. 停下回報：變更檔案（分「計入」「不計入」）、驗證結果（含 Claude 自己做的實機測試；真的做不到的要明確說明原因與哪些部分沒測到）、建議的 commit 訊息。等使用者同意才 commit，不要 push。

## 自己測試，不交給使用者

需要人工測試的部分（👤 項目、切片文件中的手動或實機驗證）一律由 Claude 自己測試，一次做到完整，不要交給使用者。只有真的做不到、必須使用者本人時才通知使用者，並說明原因。

- **擴充套件實機測試**：用 CDP 啟動獨立的 Chrome（`--remote-debugging-pipe --enable-unsafe-extension-debugging`、暫存 `--user-data-dir`、`--headless=new`，`--user-agent` 改成一般 Chrome，否則網站可能回不同內容），不影響使用者平常的 Chrome。
  - `Extensions.loadUnpacked` 載入 `.output/chrome-mv3/`。
  - `Extensions.triggerAction`（`targetId` 要用 `type: 'tab'` 的 target）模擬點擊工具列圖示，會開啟 Popup 並給予 activeTab。
  - 頁面、Popup、Service Worker 各自 `Target.attachToTarget({ flatten: true })` 後 `Runtime.enable` 收集 Console；`Network.enable` 看快取命中（`fromDiskCache`、`fromPrefetchCache`）。
  - 內容腳本的指令在 `auxData.type === 'isolated'` 的執行環境中用 `Runtime.evaluate` 執行；點擊 Popup 元素時加 `userGesture: true`。
  - 測試腳本放在暫存資料夾，不加入專案（Playwright 在 6-1-01 才導入）。
- **網頁本身的觀察**（不需要擴充套件時）：可用 Claude in Chrome 在使用者的 Chrome 中操作。
- **已知做不到、需要使用者的情況**：
  - Chrome 的權限對話框（`permissions.request`）在無頭模式無法回應。先用暫存的測試版 manifest（預先加上該網站的 `host_permissions`）驗證後續流程，並在回報中說明對話框本身沒有實測。
  - 需要使用者本人的帳號、登入、付款、上架後台，或只有使用者能做的決定。
- 回報時寫清楚：用什麼方式測、測了哪些情境、哪些沒測到與原因。

## 節省讀取量

- 查詢或理解既有程式碼時，優先使用 CodeGraph MCP（`codegraph_explore`，一次取得相關符號的原始碼與呼叫關係）；查不到、或要查的是 CodeGraph 不索引的內容（設定檔、文件、預覽稿）時，再改用 grep／讀檔。
- PROMPT.md 先用 `grep -n '^# \|^## ' docs/PROMPT.md` 找章節行號，再用 offset／limit 只讀需要的段落。
- 預覽稿 HTML 很長，只讀切片文件指名的那一份；先 grep 關鍵字（例如 `HUD`、`閱讀設定`）找到區塊再讀附近。
- 大型原始碼在 CodeGraph 查不到時，先 grep 再讀需要的範圍。

## 檔案數計算

- 計入：原始碼、測試、設定檔、文件。
- 不計入（但要列在回報中）：`pnpm-lock.yaml`、`docs/STATUS.md`、自動產生的檔案（`.wxt/`、`.output/`、建置產物、測試快照、由腳本產生的圖示 PNG）、使用者提供的測試樣本（`tests/fixtures/manhuaren/`）。
- 目標 3 支到 8 支；少於 3 支沒關係，不要為了湊數加檔案。

## Commit 規範

- 前綴用英文 Conventional Commits（`feat`、`fix`、`chore`、`test`、`docs`、`refactor`、`spike`），主旨與內文用台灣繁體中文。
- 主旨直接寫做了什麼，不帶 Commit 編號（編號只用在 STATUS.md 與切片文件）。
- **不加任何 AI 署名**（不加 `Co-Authored-By`、「Generated with」等字樣）。

```
feat: 大圖候選收集與聚類

- 過濾寬度小於 300px 與連往外站的圖片
- 依 DOM 鄰近度與寬度相近度分群，取總面積最大的群組
```

## 產品規則（每個 Commit 都要遵守）

- **權限最小化**：`permissions` 只能有 `activeTab`、`scripting`、`storage`；網站權限只能放在 `optional_host_permissions`，且只在使用者按「記住此網站」時針對該網站來源（`https://example.com/*`）請求。不得加入 `host_permissions`、`<all_urls>` 常駐權限、`tabs`、`webRequest`、`downloads`、`history`。
- **不主動讀取網頁**：沒有使用者點擊擴充圖示、也沒有記住該網站時，不得注入任何腳本。
- **不下載、不儲存圖片**：圖片只透過 `<img>`／`new Image()` 在記憶體中載入；不得寫入 IndexedDB、Cache Storage、檔案或 `chrome.storage`。唯一例外：宣告 `preloadReferrer: 'next-chapter'` 的專屬適配器預載下一話時，可用 `fetch(圖, { mode: 'no-cors', referrer: 同源的下一話網址 })`，不讀取回應、只留在瀏覽器 HTTP 快取；通用引擎與自訂規則不得改 Referer（見 `docs/design/001-*.md`）。
- **不送出任何資料**：不得有分析、遙測、遠端設定或任何對漫畫網站以外的連線；不得從網路載入程式碼、字型或圖示（MV3 也禁止遠端程式碼）。
- **保留原站紀錄**：換話一律用 `location.assign(下一話網址)` 實際跳轉，不得用 history.pushState 偽造換話或在同一頁塞入下一話內容。
- **不破圖、不硬抓**：偵測到 Canvas 繪製的漫畫頁時，只做降級（隱藏干擾＋深色背景＋快捷鍵），不得嘗試讀取 Canvas 像素或繞過網站保護。
- **隔離原站**：注入頁面的 UI 一律放在 Shadow DOM 內；對原站的修改只能是「加上 `data-comicflow-*` 屬性或一支帶 `data-comicflow` 的 `<style>`」，退出沉浸模式時必須完整還原。
- **快捷鍵不干擾輸入**：焦點在 `input`、`textarea`、`select`、`[contenteditable]` 時不處理任何快捷鍵；帶 Ctrl／Cmd 的組合一律不攔截。
- **文案**：繁體中文、精準不囉嗦；模式名稱固定為「條漫模式」「單頁模式」「雙頁並排」「日漫右開 (RTL)」「左開 (LTR)」「跨頁寬圖自動偵測」「雙頁空白頁對齊補償」「統一圖片寬度與無縫拼接」「純淨沉浸模式」；對外名稱為 **ComicFlow**（不是預覽稿中的「漫境 PureManga」）。頁數與話數用 JetBrains Mono ＋ `tabular-nums`。
- **深色閱讀背景** 固定為 `#121215`。

## 技術與慣例

- WXT ＋ TypeScript（`strict`）＋ pnpm；Popup 用 Preact（`@preact/preset-vite`）；注入頁面的 UI 用原生 DOM ＋ Shadow DOM。
- 樣式用 CSS 自訂屬性（`src/ui/tokens.css`）＋ 一般 CSS，不用 Tailwind；預覽稿的 Tailwind class 只當視覺參考。
- 純邏輯（偵測、聚類、配對、導覽計算）寫成不碰 `chrome.*` 的純函式並附 Vitest 測試；碰到 `chrome.*` 的程式集中在 `src/core/` 與 `entrypoints/`，測試用 `wxt/testing` 的 `fakeBrowser`。
- 內容腳本以 runtime 註冊（`registration: 'runtime'`），由背景腳本在使用者點擊後用 `chrome.scripting.executeScript` 注入，或在記住網站後用 `chrome.scripting.registerContentScripts` 註冊。

## 目錄結構

```
entrypoints/
  background.ts          背景 service worker：注入、記住網站、註冊內容腳本
  popup/                 Popup（Preact）
  reader.content.ts      內容腳本入口（runtime 註冊）
src/
  core/                  型別、設定儲存、訊息、權限、網站紀錄
  engine/                通用自動偵測（懶載入、聚類、下一話、Canvas）
  adapters/              適配器介面、註冊表、通用、漫畫人、自訂規則
  reader/                閱讀器（掛載、純淨化、版面、快捷鍵、放大、HUD、指給我看）
  preload/               圖片預載佇列、下一話預取與換話
  ui/                    設計 token、圖示、Popup 共用元件
tests/                   Vitest 單元測試、fixtures、e2e（Playwright）
dev/fixtures/            手動驗證用的本機測試頁
docs/                    規格、狀態、切片、設計
```

## 常用指令

| 指令 | 用途 | 可用時機 |
|---|---|---|
| `pnpm install` | 安裝依賴 | 1-1-01 後 |
| `pnpm dev` | 開啟載入擴充套件的 Chrome，熱重載 | 1-1-01 後 |
| `pnpm build` | 建置到 `.output/chrome-mv3/` | 1-1-01 後 |
| `pnpm lint` / `pnpm typecheck` / `pnpm test` | 檢查與單元測試 | 1-1-02 後 |
| `pnpm dev:fixtures` | 在 `http://localhost:5174` 提供 `dev/fixtures/` 測試頁 | 2-2-04 後 |
| `pnpm test:e2e` | Playwright 端對端測試 | 6-1-01 後 |
| `pnpm zip` | 打包上架用 zip | 6-2-03 後 |
