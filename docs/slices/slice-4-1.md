# slice-4-1 Popup 外框與啟動流程

> 已依 001 更新：點擊啟動與記住網站流程經實測可行，不變；4-1-03 加入「以實際權限為準」的同步修正。換話後的自動重新進入在 5-2-02 處理，不影響本子切片。

> 階段：slice-4 Popup 設定面板
> 上一個子切片：slice-3-4 快捷鍵與 HUD｜下一個子切片：slice-4-2 排版設定

## 目標

把 1-2-01 的暫時原生 Popup 改寫為依設計系統製作的 Preact Popup：寬 340px、深色、顯示目前網站與話數、開啟即啟動閱讀器，並提供「記住此網站」開關。

## 必讀

- `docs/design/design-system.md`（全部）
- `docs/design/mockups/01-reader-overview.html` 的 Popup 區塊（grep `閱讀設定` 與 `智慧排版模式` 找到位置）
- `docs/design/mockups/04-single-page-and-adapter.html` 的網站狀態卡片（grep `單站記憶`）

## 完成條件

- 在任何 http(s) 頁面開 Popup：自動注入並進入閱讀器（或降級），Popup 標題列顯示網站與話數。
- 在 `chrome://` 等頁面開 Popup：顯示「此頁面無法使用 ComicFlow」，不報錯。
- 記住此網站開關可用，關掉後權限與註冊腳本都被移除。
- Popup 視覺與預覽稿一致（配色、字級、間距、圓角）。

---

## Commits

### 4-1-01 feat: 設計 token、圖示與 Popup 基礎元件
- **UI**：是
- **預計檔案**（8）：`package.json`、`wxt.config.ts`、`tsconfig.json`、`src/ui/tokens.css`、`src/ui/icons.tsx`、`src/ui/components/Toggle.tsx`、`src/ui/components/Segmented.tsx`、`src/ui/components/components.css`
- **實作重點**：
  - 安裝 `preact`、`@preact/preset-vite`、`@fontsource/jetbrains-mono`；`wxt.config.ts` 的 `vite` 加入 preact 外掛；`tsconfig.json` 設定 `"jsx": "react-jsx"`、`"jsxImportSource": "preact"`。（`Slider` 元件在 4-2-01 才做。）
  - `tokens.css`：把 design-system.md 的 **dark** 色彩、字級、間距、圓角、動態全部轉為 CSS 自訂屬性（例如 `--cf-surface: #121215`、`--cf-primary-container: #E11D48`、`--cf-accent: #F59E0B`、`--cf-radius-md: 12px`、`--cf-dur-state: 120ms`）；字型堆疊依 `CLAUDE.md`；只匯入 JetBrains Mono 500 latin 子集。
  - `icons.tsx`：內嵌 SVG 的 Preact 元件，至少：`Tune`、`Close`、`MenuBook`、`ViewDay`（條漫）、`CropPortrait`（單頁）、`AutoStories`（雙頁）、`FitScreen`、`AdsClick`、`PhotoLibrary`、`ArrowForward`、`CheckCircle`、`Warning`。用 Material Symbols Outlined 的路徑（Apache 2.0），直接寫在原始碼中，不從網路載入。
  - `Toggle`：全圓角開關，開啟色 `#E11D48`，可帶標題與說明文字（`toggle-description` 樣式）；`role="switch"`、`aria-checked`、鍵盤可操作。
  - `Segmented`：圓角 8px 的分段切換，可帶圖示；選中項 `surface-container-high` 背景＋緋紅文字；`role="radiogroup"`。
  - 動態：狀態變化 120ms ease-out；不對尺寸做動畫。
- **驗證**：`pnpm typecheck && pnpm lint && pnpm build` 通過（元件畫面在 4-1-02 一起驗收）。

### 4-1-02 feat: Preact Popup 外框與點擊啟動流程
- **UI**：是
- **預計檔案**（7）：`entrypoints/popup/index.html`、`entrypoints/popup/main.ts`（刪除）、`entrypoints/popup/main.tsx`、`entrypoints/popup/App.tsx`、`entrypoints/popup/popup.css`、`src/popup/useTabStatus.ts`、`src/core/inject.ts`
- **實作重點**：
  - `src/core/inject.ts`：從 1-2-01 的 Popup 搬出注入邏輯 `injectReader(tabId)`；無法注入的網址（`chrome://`、`chrome-extension://`、Chrome Web Store、`file://` 未授權）回傳 `{ ok: false, reason: 'restricted' }`。
  - `useTabStatus`：取得目前分頁 → 先送 `GET_STATUS`；`injected: false` 時呼叫 `injectReader` 後再查一次；回傳 `{ origin, status, loading, error }`。
  - Popup 寬 340px、背景 `#121215`、內距 16px；標題列：`MenuBook` 圖示＋「ComicFlow」（title-md）＋第二行「manhuaren.com · 第352話」（body-sm、`on-surface-variant`，話數用 mono）＋右側 `Close`（`window.close()`）。
  - 標題列下方一列狀態：「純淨沉浸模式」開關（目前分頁的進出狀態，切換時送 `ENTER_READER`／`EXIT_READER`）。
  - 底部快捷鍵提示列：`←/→·WASD`｜`Alt+滾輪放大`｜`v/Esc 沉浸`（mono-sm，`outline` 色）。
  - 中間區塊先放「設定載入中」佔位，4-2-01 填入。
  - 受限頁面顯示「此頁面無法使用 ComicFlow」說明卡片。
- **驗證**：`pnpm build`；手動：在 fixture 頁與漫畫人開 Popup 自動進入閱讀器、標題列資訊正確；在 `chrome://extensions` 開 Popup 顯示受限說明。以預覽稿 01 的 Popup 對照截圖（回報中附上差異說明）。

### 4-1-03 feat: 記住此網站開關
- **UI**：是
- **預計檔案**（6）：`entrypoints/popup/SiteCard.tsx`、`entrypoints/popup/App.tsx`、`src/popup/useTabStatus.ts`、`src/core/site-registry.ts`、`entrypoints/background.ts`、`tests/core/site-registry.test.ts`
- **實作重點**：
  - `SiteCard`：網站名稱（有適配器時顯示「漫畫人 (manhuaren.com)」，否則顯示網域）＋狀態文字（「已記住此網站 · 適配器運作中」「已記住此網站 · 自動聚類運作中」「未記住 · 點擊圖示時才啟動」）＋「單站記憶」開關。
  - 開啟：`requestSitePermission(origin)`（必須在點擊事件中同步呼叫，不能先 await 其他非同步工作）→ 成功後 `rememberSite` → 通知背景 `syncContentScripts`；使用者拒絕權限時開關彈回並顯示「未取得此網站權限」。
  - 關閉：`removeSitePermission` → `forgetSite` → `syncContentScripts`，同時清除該網站的自訂規則（先詢問「同時清除指給我看的規則？」用 Popup 內的確認列，不用 `confirm()`）。
  - 背景：`permissions.onRemoved`（使用者從 Chrome 設定移除權限）時同步更新 site-registry。
  - **以實際權限為準**（001 第 1 節附帶發現）：
    - 開啟時 1-2-01 是先寫 `remembered: true` 再等權限對話框；Popup 在對話框期間被關閉會留下沒有權限的 `remembered: true`。`useTabStatus` 讀取網站狀態與背景 `syncContentScripts` 時，`remembered: true` 但 `hasSitePermission` 為 `false` 的紀錄一律視為未記住並寫回 `false`。
    - 關閉時 `removeSitePermission` 失敗：把 `remembered` 還原成與實際權限一致，開關顯示實際狀態並提示「無法移除此網站權限」，不要讓紀錄與開關不一致。
  - 狀態文字「未記住 · 點擊圖示時才啟動」維持；未記住的網站換話後同一分頁仍會自動進入（5-2-02），不需要在這裡提示。
- **驗證**：`pnpm test`（記住／忘記、權限移除時的同步、`remembered: true` 但沒有權限時被修正）；實機（Claude 以 CDP 載入擴充套件）：記住 → 重新整理自動進入；以 `permissions.remove` 模擬從設定移除網站權限 → 重新開 Popup 開關為關閉。權限對話框本身在無頭模式無法回應，用預先加上 `host_permissions` 的測試版 manifest 驗證後續流程，回報中註明對話框未實測。
