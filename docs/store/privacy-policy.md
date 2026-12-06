# ComicFlow 隱私權政策／Privacy Policy

最後更新：2026-12-06／Last updated: December 6, 2026

## 繁體中文

ComicFlow 是在 Chrome 中重新排版線上漫畫頁面的擴充套件。我們不收集、不傳送任何個人資料。

### 我們不收集的資料

- 不收集姓名、電子郵件、帳號或任何可識別個人的資料。
- 不收集瀏覽紀錄、造訪過的網址或閱讀內容。
- 沒有分析、遙測、廣告、錯誤回報或任何第三方服務。
- 不從網路載入程式碼、字型或設定；擴充套件需要的檔案都包含在安裝套件中。

### 何時讀取網頁

- 平時不讀取任何網頁。只有在你點擊 ComicFlow 圖示後，才讀取「目前這個分頁」，用來找出漫畫圖片與「下一話」連結並重新排版。
- 你按下「記住此網站」時，Chrome 會詢問是否允許 ComicFlow 存取「該網站」。允許後，之後造訪該網站才會自動啟用。你可以在 ComicFlow 中取消記住，或在 Chrome 的擴充功能設定中移除這項權限。

### 存在你電腦上的資料

以下資料只存在你自己的瀏覽器中（`chrome.storage.local`），不會上傳，也不會透過 Chrome 帳號同步：

- 閱讀設定：模式、閱讀方向、寬度、各項開關。
- 你記住的網站：網站來源（例如 `https://example.com`）與記住的時間。
- 你用「指給我看」建立的網站規則：用來找出漫畫圖片的頁面元素選擇器。

換話時為了在新頁面自動重新進入閱讀模式，會在 `chrome.storage.session` 暫存分頁編號與網站來源，60 秒內或關閉瀏覽器時清除。

移除 ComicFlow 時，以上資料會一併刪除。

### 圖片與網路連線

- 漫畫圖片只透過瀏覽器正常載入並暫存在記憶體中，離開畫面後會釋放；ComicFlow 不下載、不另存任何圖片。
- 讀到一話尾聲時，ComicFlow 會向「你正在閱讀的同一個網站」預先載入下一話的頁面與前幾張圖片，讓換話更快。這些內容只留在瀏覽器本身的快取中。
- ComicFlow 不會連線到漫畫網站以外的任何伺服器。
- 換話時實際前往下一話的網址，所以網站本身的閱讀紀錄會照常更新；這些紀錄由該網站依其隱私權政策處理，與 ComicFlow 無關。

### 聯絡方式

對本政策有疑問，請到 ComicFlow 的專案頁面提出：（待補：專案網址）

---

## English

ComicFlow is a Chrome extension that re-lays out online comic pages for reading. We do not collect or transmit any personal data.

### What we do not collect

- No names, email addresses, accounts or any personally identifiable information.
- No browsing history, visited URLs or reading content.
- No analytics, telemetry, advertising, crash reporting or third-party services.
- No remote code, fonts or configuration; everything the extension needs ships inside the package.

### When pages are read

- ComicFlow does not read any page by default. It reads **only the current tab**, and only after you click the ComicFlow icon, to find the comic images and the "next chapter" link and re-lay out the page.
- When you choose "Remember this site", Chrome asks whether ComicFlow may access **that one site**. If you allow it, ComicFlow starts automatically on that site from then on. You can forget the site in ComicFlow or remove the permission in Chrome's extension settings at any time.

### Data stored on your device

The following stays in your own browser (`chrome.storage.local`). It is never uploaded and is not synced through your Chrome account:

- Reading settings: mode, reading direction, width and feature toggles.
- Remembered sites: the site origin (for example `https://example.com`) and when you remembered it.
- Site rules you create with "Show me": the page element selectors used to find comic images.

To re-enter reading mode after you move to the next chapter, the tab ID and site origin are kept in `chrome.storage.session` for up to 60 seconds, and cleared when the browser closes.

All of this data is deleted when you remove ComicFlow.

### Images and network requests

- Comic images are loaded by the browser as usual and held in memory only; they are released once they leave the screen. ComicFlow never downloads or saves images.
- Near the end of a chapter, ComicFlow preloads the next chapter's page and first few images **from the same site you are reading**, so the next chapter opens faster. This content stays only in the browser's own cache.
- ComicFlow never connects to any server other than the comic site you are reading.
- Moving to the next chapter navigates to its real URL, so the site's own reading history updates as usual. That history is handled by the site under its own privacy policy, not by ComicFlow.

### Contact

Questions about this policy can be raised on the ComicFlow project page: (to be added: project URL)
