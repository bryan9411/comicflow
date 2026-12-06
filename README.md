# ComicFlow

Chrome 線上漫畫純淨閱讀擴充套件（Manifest V3）：點擊後重構漫畫網站版面，提供條漫、單頁、雙頁並排與秒開換話，並保留原站閱讀紀錄。

需要 Chrome 116 以上。更新內容見 [CHANGELOG.md](CHANGELOG.md)。

## 使用方式

1. 打開線上漫畫的章節頁，點一下工具列的 ComicFlow 圖示，在目前分頁啟動；用 Popup 的「純淨沉浸模式」開關（或按 v／Esc）進入與退出。
2. 在 Popup 切換「條漫模式」「單頁模式」「雙頁並排」、閱讀方向、寬度與各項開關，設定即時生效。
3. 常看的網站可打開「記住此網站」，之後造訪就自動進入。
4. 圖片抓不準時按「指給我看」再點一下漫畫圖片；仍抓不到可按「強制擷取本頁大圖」。

| 按鍵                     | 作用                                        |
| ------------------------ | ------------------------------------------- |
| ← / →、A / D             | 上一頁／下一頁（日漫右開 (RTL) 時左右對調） |
| ↑ / ↓、W / S             | 條漫模式小幅捲動；單頁、雙頁翻頁            |
| 空白鍵（Shift + 空白鍵） | 條漫模式平滑捲動；單頁、雙頁翻頁            |
| Alt + 滾輪               | 局部放大                                    |
| v / Esc                  | 進入／退出純淨沉浸模式                      |

讀到一話尾聲時會預先載入下一話，換話時實際前往下一話網址，原站的閱讀紀錄照常更新。

## 隱私

不收集、不傳送任何資料；設定與記住的網站只存在本機，圖片不下載、不另存。只有在點擊圖示或記住網站後才讀取該網站的頁面。詳見 [隱私權政策](docs/store/privacy-policy.md) 與 [權限說明](docs/store/permission-justification.md)。

## 開發

需要 Node.js 與 pnpm。

```bash
pnpm install   # 安裝依賴（會自動執行 wxt prepare 產生型別）
pnpm dev       # 開啟已載入擴充套件的 Chrome，修改後熱重載
pnpm build     # 建置到 .output/chrome-mv3/
pnpm lint && pnpm typecheck && pnpm test   # 檢查與單元測試
pnpm icons     # 由 assets/icon.svg 產生 public/icon/*.png
pnpm zip       # 打包上架用的 .output/comicflow-<版本>-chrome.zip
```

## 載入未封裝擴充套件

1. 執行 `pnpm build`。
2. 在 Chrome 開啟 `chrome://extensions`，打開右上角「開發人員模式」。
3. 按「載入未封裝項目」，選擇專案中的 `.output/chrome-mv3/` 資料夾。
4. 之後重新建置時，在擴充功能頁按 ComicFlow 卡片上的重新載入按鈕。
