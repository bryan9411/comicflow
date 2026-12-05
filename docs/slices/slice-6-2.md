# slice-6-2 上架準備

> 階段：slice-6 品質與上架
> 上一個子切片：slice-6-1 端對端測試｜下一個子切片：slice-7 後續擴充（大綱）

## 目標

備齊 Chrome Web Store 上架需要的圖示、隱私權政策、權限說明、商店文案與打包流程，由使用者送審。

## 必讀

- `docs/PROMPT.md` 的「## 1. 套件簡介」「## 2. 隱私安全授權與智慧自動找規則」

## 完成條件

- `pnpm zip` 產生可上傳的 zip；manifest 的名稱、說明、版本、圖示正確。
- 隱私權政策已公開在使用者提供的網址；商店資訊填寫完成並送審；審核通過即達成 🚀 里程碑 2。

---

## Commits

### 6-2-01 feat: 套件圖示
- **UI**：是
- **預計檔案**（3）：`assets/icon.svg`、`scripts/build-icons.mjs`、`package.json`（不計入：`public/icon/16.png`、`32.png`、`48.png`、`128.png` 由腳本產生）
- **實作重點**：
  - 設計 128×128 的 SVG 圖示：深墨 `#121215` 圓角方形底，中間為抽象的「翻開的書頁／分鏡格」符號，緋紅 `#E11D48` 為主、琥珀金 `#F59E0B` 點綴；16px 時仍可辨識（線條 ≥ 2px）。不得使用任何既有漫畫角色或其他品牌圖形。
  - `build-icons.mjs` 用 `sharp`（devDependency）輸出 16／32／48／128 PNG 到 `public/icon/`，WXT 會自動帶入 manifest；script `icons`。
- **驗證**：`pnpm icons && pnpm build`；`manifest.json` 有 `icons` 與 `action.default_icon`；在 `chrome://extensions` 與工具列確認顯示（請使用者看一眼）。

### 6-2-02 docs: 隱私權政策與權限說明
- **UI**：否
- **預計檔案**（3）：`docs/store/privacy-policy.md`、`docs/store/permission-justification.md`、`docs/store/listing.md`
- **實作重點**：
  - 隱私權政策（中英對照）：不收集、不傳送任何個人資料或瀏覽紀錄；設定與記住的網站只存在本機 `chrome.storage.local`；只有在使用者點擊圖示或記住網站後才讀取該頁；圖片只在記憶體中暫存；無分析、無廣告、無第三方服務。
  - 權限說明（填商店「隱私權實務」頁用）：`activeTab`（點擊後讀取目前分頁以重構版面）、`scripting`（注入閱讀器）、`storage`（設定與網站記憶）、`optional_host_permissions`（僅在使用者按「記住此網站」時對該網站請求，以便自動啟用）。單一用途說明一句話。
  - 商店文案：名稱 ComicFlow、短說明（≤ 132 字元）、詳細說明（依 PROMPT.md 的功能整理，避免使用特定漫畫網站或作品名稱作為宣傳）、類別、截圖清單建議（5 張，對應預覽稿 01～05 的畫面，用 fixture 頁或使用者自己的截圖，不要用受版權保護的漫畫內容）。
- **驗證**：檢查文件內容與 `CLAUDE.md` 產品規則一致；文件中提到的權限與實際 `manifest.json` 一致。

### 6-2-03 chore: 版本資訊與打包指令
- **UI**：否
- **預計檔案**（4）：`package.json`、`wxt.config.ts`、`CHANGELOG.md`、`README.md`
- **實作重點**：
  - 版本 `1.0.0`；`wxt.config.ts` 設定 `minimum_chrome_version: '116'`（`chrome.scripting.registerContentScripts` 的 `persistAcrossSessions`、`world: 'MAIN'` 等 API 均可用）、`homepage_url`（使用者提供的專案網址，沒有就省略）。
  - script `zip`：`wxt zip`；確認 zip 不含 source map 與 `e2e` 設定。
  - `CHANGELOG.md` 記錄 1.0.0 功能；`README.md` 補上安裝、使用方式、隱私說明連結。
- **驗證**：`pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e && pnpm zip` 全部通過；解壓 zip 檢查 manifest 權限只有 `activeTab`、`scripting`、`storage` 與 `optional_host_permissions`。

### 👤 6-2-H1 申請 Chrome Web Store 開發者帳號並公開隱私權政策
- 到 Chrome Web Store 開發人員資訊主頁註冊開發者帳號（一次性註冊費 US$5，需自行付款與驗證身分）。
- 把 `docs/store/privacy-policy.md` 公開到一個網址（例如 GitHub Pages 或公開 repo 的檔案連結）。
- 告訴 Claude 隱私權政策網址與（若有）專案首頁網址，Claude 會補進 `wxt.config.ts` 與 `docs/store/listing.md`。

### 👤 6-2-H2 上傳 zip 並送審
- 上傳 `pnpm zip` 產生的 zip，依 `docs/store/listing.md` 與 `permission-justification.md` 填寫商店資訊、上傳截圖、填寫隱私權實務，送審。
- 審核結果（通過或退件原因）告訴 Claude；退件時 Claude 依原因開 fix Commit。通過即達成 🚀 里程碑 2。
