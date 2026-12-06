# ComicFlow 開發狀態

## 使用方式

- 說「請繼續實作」，Claude 會用 `grep -n -m1 -E '^  - \[ \]' docs/STATUS.md` 找到第一個未勾選的項目，只讀對應的切片文件，做完一個 Commit 就停下等你確認。
- 👤 是需要你親自處理的項目（實機驗收、提供樣本、帳號申請、送審），Claude 會說明要做什麼，等你完成後回報再勾選。
- 建議每完成一個 Commit 就開新的 session，避免對話累積消耗 token。

## 階段總表

| 切片 | 對應階段 | 說明 | 完成後可否上線 |
|---|---|---|---|
| slice-1 | 技術驗證與骨架 | WXT 骨架、點擊注入與記住網站、漫畫人取圖與換話快取探勘、決策紀錄 | 否 |
| slice-2 | 核心引擎 | 資料模型與設定、通用自動偵測、適配器架構與漫畫人適配器 | 否 |
| slice-3 | 閱讀器 | 沉浸外框、優雅降級、條漫／單頁／雙頁、快捷鍵、放大、HUD | 否 |
| slice-4 | Popup 設定面板 | 設計 token、啟動流程、記住此網站、排版設定、指給我看、強制擷取 | 🚀 可自用（載入未封裝） |
| slice-5 | 預載與換話 | 節制預載、記憶體釋放、下一話預取與實際網址換話 | 可自用 |
| slice-6 | 品質與上架 | 端對端測試、圖示、隱私權政策、打包、Chrome Web Store 送審 | 🚀 公開上架 |
| slice-7 | 後續擴充（大綱） | Edge 版、更多適配器、依作品記憶設定等 | — |

---

## slice-1 技術驗證與專案骨架

- [x] **slice-1-1 專案骨架** → `docs/slices/slice-1-1.md`
  - [x] 1-1-01 chore: 建立 WXT + TypeScript 專案骨架
  - [x] 1-1-02 chore: 加入 ESLint、Prettier、Vitest 與檢查指令
- [x] **slice-1-2 技術驗證原型** → `docs/slices/slice-1-2.md`
  - [x] 👤 1-2-H1 提供漫畫人測試網址
  - [x] 1-2-01 feat: 點擊注入與記住此網站（最小 Popup）
  - [x] 1-2-02 spike: 漫畫人圖片來源與下一話連結探勘
  - [x] 1-2-03 spike: 下一話預取與快取命中驗證
  - [x] 👤 1-2-H2 實機操作原型並回報結果
- [x] **slice-1-3 決策紀錄** → `docs/slices/slice-1-3.md`
  - [x] 1-3-01 docs: 記錄注入、取圖與換話策略決策
  - [x] 1-3-02 chore: 移除技術驗證探勘程式

## slice-2 核心引擎

- [x] **slice-2-1 資料模型、設定與訊息** → `docs/slices/slice-2-1.md`
  - [x] 2-1-01 feat: 共用型別與設定結構
  - [x] 2-1-02 feat: 設定儲存與即時同步
  - [x] 2-1-03 feat: Popup 與內容腳本的訊息協定
- [x] **slice-2-2 通用自動偵測引擎** → `docs/slices/slice-2-2.md`
  - [x] 2-2-01 feat: 懶載入圖片網址解析
  - [x] 2-2-02 feat: 大圖候選收集與聚類
  - [x] 2-2-03 feat: 下一話連結偵測
  - [x] 2-2-04 feat: Canvas 偵測、整合偵測入口與本機測試頁
- [x] **slice-2-3 適配器架構與漫畫人適配器** → `docs/slices/slice-2-3.md`
  - [x] 2-3-01 feat: 適配器介面、註冊表與通用適配器
  - [x] 2-3-02 feat: 自訂規則的選擇器產生與套用
  - [x] 👤 2-3-H1 取得漫畫人章節頁樣本（由 Claude 處理）
  - [x] 2-3-03 feat: 漫畫人適配器

## slice-3 閱讀器

- [x] **slice-3-1 沉浸外框與優雅降級** → `docs/slices/slice-3-1.md`
  - [x] 3-1-01 feat: Shadow DOM 閱讀器掛載與原站隱藏
  - [x] 3-1-02 feat: v／Esc 進出沉浸模式
  - [x] 3-1-03 feat: Canvas 站優雅降級
- [x] **slice-3-2 條漫模式** → `docs/slices/slice-3-2.md`
  - [x] 3-2-01 feat: 條漫連續捲動與置中閱讀寬度
  - [x] 3-2-02 feat: 統一圖片寬度與無縫拼接開關
- [x] **slice-3-3 單頁與雙頁並排** → `docs/slices/slice-3-3.md`
  - [x] 3-3-01 feat: 單頁模式適應螢幕高度
  - [x] 3-3-02 feat: 雙頁配對演算法
  - [x] 3-3-03 feat: 雙頁並排版面與閱讀方向
- [x] **slice-3-4 快捷鍵與 HUD** → `docs/slices/slice-3-4.md`
  - [x] 3-4-01 feat: 翻頁與捲動快捷鍵
  - [x] 3-4-02 feat: Alt＋滾輪局部放大
  - [x] 3-4-03 feat: 底部半透明 HUD
  - [x] 👤 3-4-H1 漫畫人實機驗收閱讀器

## slice-4 Popup 設定面板

- [x] **slice-4-1 Popup 外框與啟動流程** → `docs/slices/slice-4-1.md`
  - [x] 4-1-01 feat: 設計 token、圖示與 Popup 基礎元件
  - [x] 4-1-02 feat: Preact Popup 外框與點擊啟動流程
  - [x] 4-1-03 feat: 記住此網站開關
- [x] **slice-4-2 排版設定** → `docs/slices/slice-4-2.md`
  - [x] 4-2-01 feat: 模式、方向與功能開關設定區
  - [x] 4-2-02 feat: 設定即時套用到閱讀器
- [x] **slice-4-3 網站工具** → `docs/slices/slice-4-3.md`
  - [x] 4-3-01 feat: 指給我看（視覺化點擊指定）
  - [x] 4-3-02 feat: 強制擷取本頁大圖
  - [x] 4-3-03 feat: Popup 偵測狀態提示
  - [x] 👤 4-3-H1 實機驗收 Popup 全部設定

> 🚀 **里程碑 1：自用版**（完成 4-3-H1）
> - 可用 `pnpm build` 後在 `chrome://extensions` 載入 `.output/chrome-mv3/` 自用。
> - 包含：點擊啟動、記住此網站、通用自動偵測＋漫畫人適配器、指給我看、強制擷取、純淨沉浸、三種排版、快捷鍵、Alt 放大、HUD、Popup 全部設定、Canvas 站降級。
> - 尚未包含：節制預載與秒開換話（換話需按 Esc 退出後用原站按鈕）、端對端測試、圖示與上架資料。

## slice-5 預載與換話

- [x] **slice-5-1 節制預載** → `docs/slices/slice-5-1.md`
  - [x] 5-1-01 feat: 圖片預載佇列
  - [x] 5-1-02 feat: 遠離視窗的頁面自動釋放
- [ ] **slice-5-2 下一話預取與換話** → `docs/slices/slice-5-2.md`
  - [x] 5-2-01 feat: 下一話資源預取
  - [x] 5-2-02a feat: 實際網址換話與換話後自動進入
  - [x] 5-2-02b feat: 未記住網站換話後由背景腳本重新注入
  - [x] 5-2-03 feat: HUD 下一話就緒提示與換話按鈕
  - [ ] 👤 5-2-H1 實機驗收換話與閱讀紀錄

## slice-6 品質與上架

- [ ] **slice-6-1 端對端測試** → `docs/slices/slice-6-1.md`
  - [ ] 6-1-01 test: Playwright 載入擴充套件的端對端測試
- [ ] **slice-6-2 上架準備** → `docs/slices/slice-6-2.md`
  - [ ] 6-2-01 feat: 套件圖示
  - [ ] 6-2-02 docs: 隱私權政策與權限說明
  - [ ] 6-2-03 chore: 版本資訊與打包指令
  - [ ] 👤 6-2-H1 申請 Chrome Web Store 開發者帳號並公開隱私權政策
  - [ ] 👤 6-2-H2 上傳 zip 並送審

> 🚀 **里程碑 2：公開上架**（完成 6-2-H2 且審核通過）
> - 包含：規格中全部功能（Chrome 版）。
> - 尚未包含：Edge 版、漫畫人以外的專屬適配器、依作品記憶閱讀方向等（見 slice-7）。

## slice-7 後續擴充（大綱）

- [ ] **slice-7 後續擴充** → `docs/slices/slice-7.md`
  - [ ] 7-0-01 docs: 細化 slice-7 的子切片與 Commit
