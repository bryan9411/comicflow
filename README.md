# ComicFlow

Chrome 線上漫畫純淨閱讀擴充套件（Manifest V3）：點擊後重構漫畫網站版面，提供條漫、單頁、雙頁並排與秒開換話，並保留原站閱讀紀錄。

## 開發

需要 Node.js 與 pnpm。

```bash
pnpm install   # 安裝依賴（會自動執行 wxt prepare 產生型別）
pnpm dev       # 開啟已載入擴充套件的 Chrome，修改後熱重載
pnpm build     # 建置到 .output/chrome-mv3/
```

## 載入未封裝擴充套件

1. 執行 `pnpm build`。
2. 在 Chrome 開啟 `chrome://extensions`，打開右上角「開發人員模式」。
3. 按「載入未封裝項目」，選擇專案中的 `.output/chrome-mv3/` 資料夾。
4. 之後重新建置時，在擴充功能頁按 ComicFlow 卡片上的重新載入按鈕。
