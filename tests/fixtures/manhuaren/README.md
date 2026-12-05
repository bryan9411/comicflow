# 漫畫人章節頁樣本

2-3-03 漫畫人適配器的測試樣本：公開章節頁的**原始 HTML**（未執行頁面腳本），以 curl 帶一般 Chrome 的 User-Agent 取得（不帶 UA 會拿到「應版權方要求已刪除」頁）。

取得日期：2026-12-05。未登入（`USER_ID = 0`），不含 Cookie 或帳號資訊。圖片網址中的 `key=` 參數未遮蔽，測試只比對數量與路徑。

| 檔案 | 原始網址 | 作品／話數 | `isBar` | 預期頁數（`newImgs.length`） | 上一章 | 下一章 |
|---|---|---|---|---|---|---|
| `chapter-paged.html` | https://www.manhuaren.com/m191225/ | 黑色五叶草 第1话（少年的誓言） | `false` | 52 | `javascript:void(0);` | `/m191589/` |
| `chapter-bar.html` | https://www.manhuaren.com/m1603864/ | 我独自升级：诸神黄昏 第1话 | `true` | 180 | `javascript:void(0);` | `/m1603865/` |
| `chapter-latest.html` | https://www.manhuaren.com/m1779800/ | 黑色五叶草 第392话（取得時的最新一話） | `false` | 22 | `/m1779798/` | `/m1779800-end/`（沒有下一話） |

- 頁數以 c9006c5 探勘程式的 `unpackPacker` 解開內嵌打包腳本後的 `newImgs` 計算，檔名從 `1_…` 到最後一頁不重複。
- `<title>` 格式：`{作品名}漫画_{話數},{副標題}_在线漫画阅读_漫画人`（副標題可能為空，例如 `第392话,_在线…`）。
- 網站改版後若要重抓，用相同網址與方式取得，並更新本表的日期與頁數。
