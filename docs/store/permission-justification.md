# 權限與隱私權實務說明（Chrome Web Store 填寫用）

送審時在開發人員資訊主頁的「隱私權實務」分頁照下列內容填寫。中文給自己核對，英文直接貼上（審核人員以英文為主）。

權限必須與 `.output/chrome-mv3/manifest.json` 一致：

```json
"permissions": ["activeTab", "scripting", "storage"],
"optional_host_permissions": ["https://*/*", "http://*/*"]
```

沒有 `host_permissions`、`tabs`、`webRequest`、`downloads`、`history`，也沒有常駐的 `<all_urls>`。

## 單一用途（Single purpose）

- 中：在使用者開啟的線上漫畫頁面上，把漫畫圖片重新排版成乾淨的閱讀介面（條漫、單頁、雙頁並排），並提供翻頁與換話。
- EN：Re-lay out the comic images on the online comic page the user is viewing into a clean reader (vertical strip, single page or two-page spread), with page turning and moving to the next chapter.

## 各項權限的理由（Permission justification）

### activeTab

- 中：使用者點擊工具列圖示後，暫時取得目前分頁的存取權，用來找出漫畫圖片與「下一話」連結並重新排版。沒有點擊就不讀取任何網頁。
- EN：When the user clicks the toolbar icon, ComicFlow gets temporary access to the current tab to find the comic images and the "next chapter" link and re-lay out the page. No page is read unless the user clicks.

### scripting

- 中：把閱讀器程式（已包含在套件中）注入使用者點擊時的目前分頁；在使用者記住某個網站後，為該網站註冊同一支內容腳本，讓之後造訪時自動啟用。不執行任何遠端程式碼。
- EN：Injects the reader script, which ships inside the package, into the current tab when the user clicks the icon. After the user chooses "Remember this site", registers the same content script for that one site so it starts automatically on later visits. No remote code is executed.

### storage

- 中：在本機（`chrome.storage.local`）保存閱讀設定、使用者記住的網站與「指給我看」建立的圖片選擇器；換話時在 `chrome.storage.session` 暫存分頁編號與網站來源 60 秒內，以便在下一話自動重新進入。資料不上傳、不同步。
- EN：Stores reading settings, the sites the user chose to remember, and image selectors created with "Show me" locally in `chrome.storage.local`. When moving to the next chapter, keeps the tab ID and site origin in `chrome.storage.session` for up to 60 seconds so the reader re-enters on the new page. Nothing is uploaded or synced.

### Host permission（optional_host_permissions）

- 中：安裝時不要求任何網站權限。只有使用者在 Popup 按「記住此網站」時，才以 `chrome.permissions.request` 針對那一個網站來源（例如 `https://example.com/*`）請求，Chrome 會跳出確認對話框；允許後該網站可自動啟用閱讀器，並在同站預載下一話。取消記住時會移除該網站權限。宣告為 `https://*/*`、`http://*/*` 只是因為漫畫網站無法事先列舉。
- EN：No site access is requested at install time. Only when the user clicks "Remember this site" in the popup does ComicFlow call `chrome.permissions.request` for that single site origin (for example `https://example.com/*`), which shows Chrome's own confirmation dialog. With that permission the reader starts automatically on that site and can preload the next chapter from the same site. Forgetting the site removes the permission. The optional patterns are `https://*/*` and `http://*/*` only because comic sites cannot be listed in advance.

## 遠端程式碼（Remote code）

- 選「否，我未使用遠端程式碼」／No, I am not using remote code.
- 理由／Justification：All JavaScript, CSS and fonts are bundled in the package. The extension does not load or evaluate any code from the network.

## 資料使用（Data usage）

「收集」指資料離開使用者的裝置。ComicFlow 讀取的頁面內容（圖片網址、連結）只在本機處理，不傳送給開發者或任何第三方，因此以下類別**全部不勾選**：

| 類別 | 是否收集 |
|---|---|
| 個人識別資訊 Personally identifiable information | 否 |
| 健康資訊 Health information | 否 |
| 財務與付款資訊 Financial and payment information | 否 |
| 驗證資訊 Authentication information | 否 |
| 個人通訊 Personal communications | 否 |
| 位置 Location | 否 |
| 網路記錄 Web history | 否 |
| 使用者活動 User activity | 否 |
| 網站內容 Website content | 否 |

三項聲明全部勾選：

- [x] 我不會將使用者資料出售或轉移給第三方（核准用途除外）／I do not sell or transfer user data to third parties, outside of the approved use cases.
- [x] 我不會將使用者資料用於與項目單一用途無關的目的／I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- [x] 我不會將使用者資料用於判斷信用或貸款資格／I do not use or transfer user data to determine creditworthiness or for lending purposes.

## 隱私權政策網址（Privacy policy URL）

（待補：`docs/store/privacy-policy.md` 公開後的網址，見 6-2-H1）
