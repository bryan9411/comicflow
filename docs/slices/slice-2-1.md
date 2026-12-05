# slice-2-1 資料模型、設定與訊息

> 階段：slice-2 核心引擎
> 上一個子切片：slice-1-3 決策紀錄｜下一個子切片：slice-2-2 通用自動偵測引擎

## 目標

定義整個套件共用的型別、設定結構（含預設值與範圍）、設定儲存與即時同步，以及 Popup 與內容腳本之間的訊息協定。之後所有功能都依賴這三支模組。

## 必讀

- `docs/PROMPT.md` 的「## 4. 智慧排版與多模式切換」「## 8. 拆分時確認的決策」

## 完成條件

- 設定可從 `chrome.storage.local` 讀寫，缺漏欄位自動補預設值、超出範圍自動夾回範圍內。
- 內容腳本可訂閱設定變更；Popup 可用型別安全的訊息查詢內容腳本狀態。
- 單元測試涵蓋預設值、範圍修正、訂閱、訊息往返。

---

## Commits

### 2-1-01 feat: 共用型別與設定結構
- **UI**：否
- **預計檔案**（3）：`src/core/types.ts`、`src/core/settings-schema.ts`、`tests/core/settings-schema.test.ts`
- **實作重點**：
  - `types.ts`：
    - `PageImage { index: number; src: string; width?: number; height?: number }`（寬高為已知的自然尺寸，可能未知）
    - `ChapterData { title: string; chapterLabel?: string; pages: PageImage[]; nextUrl?: string; prevUrl?: string; source: 'adapter' | 'custom' | 'generic' | 'force' }`
    - `DetectResult = { kind: 'images'; chapter: ChapterData } | { kind: 'canvas'; title: string; nextUrl?: string } | { kind: 'none' }`
    - `ReaderMode = 'strip' | 'single' | 'spread'`、`Direction = 'rtl' | 'ltr'`
  - `settings-schema.ts`：`Settings` 型別、`DEFAULT_SETTINGS`、`normalizeSettings(raw: unknown): Settings`（補預設、型別錯誤改預設、數值夾回範圍）。欄位與預設值：

    | 欄位 | 型別 | 預設 | 範圍／說明 |
    |---|---|---|---|
    | `mode` | ReaderMode | `'strip'` | 條漫／單頁／雙頁 |
    | `direction` | Direction | `'rtl'` | 日漫右開 |
    | `autoEnter` | boolean | `true` | 已記住的網站載入後自動進入純淨沉浸模式（Popup 上的「純淨沉浸模式」開關是目前分頁的進出狀態，不是這個設定） |
    | `darkBackground` | boolean | `true` | 閱讀背景 `#121215`；關閉時為 `#FFFFFF` |
    | `unifyWidth` | boolean | `true` | 統一圖片寬度與無縫拼接 |
    | `stripWidth` | number | `760` | 480–1400，步進 20（px） |
    | `wideDetect` | boolean | `true` | 跨頁寬圖自動偵測 |
    | `blankOffset` | boolean | `false` | 雙頁空白頁對齊補償 |
    | `preloadCount` | number | `2` | 1–3 |
    | `hudAutoHide` | boolean | `true` | HUD 自動淡出 |
- **驗證**：`pnpm test`：空物件 → 全預設；`stripWidth: 5000` → 1400；`stripWidth: 771` → 780（四捨五入到步進）；`mode: 'foo'` → `'strip'`。

### 2-1-02 feat: 設定儲存與即時同步
- **UI**：否
- **預計檔案**（2）：`src/core/settings-store.ts`、`tests/core/settings-store.test.ts`
- **實作重點**：
  - 儲存於 `chrome.storage.local` 的 `settings` 鍵（不用 sync，避免帳號同步帶出閱讀習慣以外的資料）。
  - `loadSettings(): Promise<Settings>`（經 `normalizeSettings`）、`updateSettings(patch: Partial<Settings>): Promise<Settings>`、`subscribeSettings(cb): () => void`（監聽 `storage.onChanged`，回傳取消訂閱函式）。
- **驗證**：`pnpm test`：以 `fakeBrowser` 驗證 update 後 load 取得新值、subscribe 收到變更、取消訂閱後不再收到。

### 2-1-03 feat: Popup 與內容腳本的訊息協定
- **UI**：否
- **預計檔案**（3）：`src/core/messages.ts`、`entrypoints/reader.content.ts`、`tests/core/messages.test.ts`
- **實作重點**：
  - 以 discriminated union 定義請求與回應：
    - `GET_STATUS` → `{ injected: true; active: boolean; detect: 'adapter' | 'custom' | 'generic' | 'force' | 'canvas' | 'none' | 'pending'; adapterName?: string; title?: string; chapterLabel?: string; pageCount?: number; currentPage?: number }`
    - `ENTER_READER`、`EXIT_READER` → `{ ok: boolean }`
    - `START_PICKER`（指給我看）、`FORCE_CAPTURE` → `{ ok: boolean; reason?: string }`
  - `sendToTab(tabId, msg)`（找不到接收端時回傳 `{ injected: false }` 而不是丟錯）與 `onMessage(handlers)`（內容腳本端註冊；未實作的訊息回 `{ ok: false, reason: 'not-implemented' }`）。
  - `reader.content.ts` 先註冊 `GET_STATUS`（回 `detect: 'pending'`），其他訊息之後的子切片再接上。
- **驗證**：`pnpm test`：用 `fakeBrowser` 模擬往返、驗證無接收端時回 `{ injected: false }`。
