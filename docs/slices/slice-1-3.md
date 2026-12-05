# slice-1-3 決策紀錄

> 階段：slice-1 技術驗證與專案骨架
> 上一個子切片：slice-1-2 技術驗證原型｜下一個子切片：slice-2-1 資料模型、設定與訊息

## 目標

把 slice-1-2 的實機結果寫成決策紀錄，並據此更新受影響的後續切片文件，再清掉探勘程式。

## 必讀

- `docs/design/spike-notes.md`
- 1-2-H2 使用者回報的結果（在對話中；若是新 session，請使用者重貼）
- 本子切片例外允許讀取並修改：`docs/slices/slice-2-3.md`、`docs/slices/slice-4-1.md`、`docs/slices/slice-5-2.md`

## 完成條件

- `docs/design/001-injection-image-source-and-chapter-switch.md` 回答了 slice-1-2 的三個問題，且受影響的切片文件已更新、⚠️ 註記已移除或改為「已依 001 更新」。
- `src/spike/` 已刪除，`pnpm build`、`pnpm test` 通過。

---

## Commits

### 1-3-01 docs: 記錄注入、取圖與換話策略決策
- **UI**：否
- **預計檔案**（5）：`docs/design/001-injection-image-source-and-chapter-switch.md`、`docs/design/spike-notes.md`、`docs/slices/slice-2-3.md`、`docs/slices/slice-4-1.md`、`docs/slices/slice-5-2.md`
- **實作重點**：
  - 001 格式：背景、選項、實測結果、決策、影響的切片。必須明確寫出：
    1. **注入與自動重新進入**：未記住網站跳到下一話後內容腳本是否還在。若 activeTab 被收回，決定換話時的行為（建議：未記住的網站在第一次換話前，由 HUD 提示「記住此網站即可換話後自動進入」；跳轉後使用者需再點一次圖示）。
    2. **漫畫人取圖方式**：隔離世界讀 DOM 即可，或需要 MAIN world 讀取頁面變數，或需要呼叫網站自己的分頁 API；圖片是否需要原站 Referer（決定能否用 `new Image()` 預載）。
    3. **預取方式**：`<link rel="prefetch">` 或 `fetch` ＋ 解析，哪個命中快取；跳轉後閱讀紀錄是否更新。
  - 依結論改寫：`slice-2-3.md` 的 2-3-03（漫畫人適配器的取圖做法與檔案）、`slice-4-1.md` 的 4-1-02／4-1-03（啟動與記住網站流程有無變動）、`slice-5-2.md` 的 5-2-01／5-2-02（預取與重新進入做法）。改寫後檔案數仍不得超過 8 支，超過就拆 Commit 並同步更新 `docs/STATUS.md`。
- **驗證**：001 三個問題都有實測依據；被改寫的切片文件中「預計檔案」數量與列出路徑一致。

### 1-3-02 chore: 移除技術驗證探勘程式
- **UI**：否
- **預計檔案**（4）：`src/spike/manhuaren-probe.ts`（刪除）、`src/spike/main-world-probe.ts`（刪除）、`src/spike/prefetch-probe.ts`（刪除）、`entrypoints/reader.content.ts`
- **實作重點**：刪除探勘程式與 `__comicflowSpike` 指令；`reader.content.ts` 回到只印出注入來源的狀態。1-2-01 的正式程式（permissions、site-registry、Popup、background）保留。
- **驗證**：`pnpm lint && pnpm typecheck && pnpm test && pnpm build` 通過；`grep -r spike src entrypoints` 無結果。
