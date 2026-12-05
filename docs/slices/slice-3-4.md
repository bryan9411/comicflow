# slice-3-4 快捷鍵與 HUD

> 階段：slice-3 閱讀器
> 上一個子切片：slice-3-3 單頁與雙頁並排｜下一個子切片：slice-4-1 Popup 外框與啟動流程

## 目標

補齊閱讀器的電腦端操作：方向鍵／WASD／空白鍵、Alt＋滾輪局部放大，以及底部極簡半透明 HUD。完成後在漫畫人實機驗收整個閱讀器。

## 必讀

- `docs/PROMPT.md` 的「## 6. 快捷操作與極簡控制介面」
- `docs/design/design-system.md` 的「Elevation & Depth」「Shapes」「Motion & Micro-interaction」
- `docs/design/mockups/01-reader-overview.html` 中底部 HUD 區塊（grep `chevron_left` 找到位置）

## 完成條件

- 三種模式下所有快捷鍵行為符合下表；Alt＋滾輪放大可用且不影響一般滾輪。
- HUD 顯示話數與頁數、滑鼠靜止 2 秒或離開底部區域後淡出。
- 3-4-H1 實機驗收通過。

---

## Commits

### 3-4-01 feat: 翻頁與捲動快捷鍵
- **UI**：否
- **預計檔案**（4）：`src/reader/navigation.ts`、`src/reader/keyboard.ts`、`src/reader/controller.ts`、`tests/reader/navigation.test.ts`
- **實作重點**：
  - `navigation.ts` 純函式 `resolveAction(key, { mode, direction }): 'next' | 'prev' | 'scrollDown' | 'scrollUp' | 'pageDown' | 'pageUp' | null`：

    | 按鍵 | 條漫 | 單頁／雙頁（LTR） | 單頁／雙頁（RTL） |
    |---|---|---|---|
    | `→` / `D` | 下一頁（捲到下一頁頂端） | 下一頁 | 上一頁 |
    | `←` / `A` | 上一頁 | 上一頁 | 下一頁 |
    | `↓` / `S` | 捲動 15% 視窗高 | 下一頁 | 下一頁 |
    | `↑` / `W` | 捲動 -15% 視窗高 | 上一頁 | 上一頁 |
    | `Space` | 平滑捲動 85% 視窗高 | 下一頁 | 下一頁 |
    | `Shift+Space` | 平滑捲動 -85% | 上一頁 | 上一頁 |

  - `keyboard.ts` 把上述按鍵註冊到 3-1-02 的分派表；按鍵重複（長按）時條漫持續捲動。輸入框與 Ctrl／Cmd 組合仍不處理。
  - 在最後一頁按「下一頁」時發出 `chapterend` 事件（5-2 會接上換話），目前只顯示提示「已是本話最後一頁」。
- **驗證**：`pnpm test`：表格每格至少一個案例。

### 3-4-02 feat: Alt＋滾輪局部放大
- **UI**：否
- **預計檔案**（3）：`src/reader/zoom.ts`、`src/reader/controller.ts`、`tests/reader/zoom.test.ts`
- **實作重點**：
  - 在 `.cf-viewport` 以 `{ passive: false }` 監聽 `wheel`，僅在 `altKey` 時 `preventDefault` 並縮放；倍率 1–4、每格 ×1.15，以游標位置為中心（`transform-origin` 換算到內容座標）。
  - 放大時可按住滑鼠拖曳平移；`Alt+0`、雙擊或翻頁時還原為 1 倍。
  - 縮放用 `transform: scale()`，不改變版面寬高，翻頁計算不受影響。
  - 純函式 `computeZoom(prev, deltaY, cursor, rect)` 抽出來測試。
- **驗證**：`pnpm test`（倍率上下限、以游標為中心的位移計算）；手動確認一般滾輪不受影響、macOS 上 Option＋滾輪可用。

### 3-4-03 feat: 底部半透明 HUD
- **UI**：是
- **預計檔案**（4）：`src/reader/hud.ts`、`src/reader/hud.css`、`src/reader/controller.ts`、`tests/reader/hud.test.ts`
- **實作重點**：
  - 位置：視窗底部置中、距底 24px 的膠囊（`border-radius: 9999px`），背景 `rgba(31, 31, 36, 0.72)`（`surface-container`）＋ `backdrop-filter: blur(12px)`，1px 邊框 `#35343C`，柔和陰影；內距 8px 16px。
  - 內容：`‹` 上一頁按鈕 ｜「黑色五葉草 · 第 352 話」（作品名用 Noto Sans TC 13px/500，話數數字用 JetBrains Mono）｜「P. 14–15 / 18」（JetBrains Mono 13px、`tabular-nums`）｜ `›` 下一頁按鈕。單頁顯示「P. 15 / 18」，條漫前面加「條漫捲動 ·」。
  - 淡出：`hudAutoHide` 開啟時，滑鼠靜止 2 秒或離開視窗下方 160px 區域後 `opacity: 0`（240ms `cubic-bezier(0.2, 0, 0, 1)`），移到下方區域或按任何翻頁鍵時淡入。只動 `opacity`，不動尺寸與位置。
  - 監聽 `pagechange` 更新內容；`prefers-reduced-motion` 時不做過渡。
- **驗證**：`pnpm test`（文字格式化：單頁、雙頁、條漫；計時淡出用 fake timers）；手動確認外觀與預覽稿一致。

### 👤 3-4-H1 漫畫人實機驗收閱讀器
- 在漫畫人章節頁（與 `dev/fixtures/generic-lazy.html`）用 Popup 進入閱讀器，逐一確認：
  - 條漫：寬度、無縫、捲動；單頁：一屏完整；雙頁：RTL／LTR、跨頁單獨置中（設定請暫時用 DevTools 的 `chrome.storage.local.set` 或 Claude 提供的指令切換，Popup 設定在 slice-4 才做）。
  - 快捷鍵表全部按鍵、Alt＋滾輪放大、v／Esc 進出後原頁面還原。
  - HUD 內容與淡出。
- 回報不符合的地方（截圖或描述），Claude 會開 fix Commit 處理後再勾選此項。
