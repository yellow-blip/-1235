# Dayline 課表與行程管理系統

原生 HTML、CSS 與 JavaScript ES modules 專案。使用 Firebase Authentication 登入、Cloud Firestore 同步使用者資料，並使用 Open-Meteo 顯示即時天氣。外觀可依目前天氣與台北時間呈現，並可在設定中選擇自動或固定日／夜模式。此專案不使用 Cloud Functions。

## 本機預覽

需要 Python 3。在專案資料夾執行：

```powershell
npm start
```

再開啟 <http://localhost:4173>。

## Firebase 設定

此專案使用 Firebase 專案 `daymark-efc26`。Firebase Web app 設定在 `js/firebase-config.js`；Web API key 是公開的專案識別設定，資料安全由 Authentication 和 Firestore 規則負責。

- Google provider 已啟用，授權網域包含 `localhost` 和 `yellow-blip.github.io`。
- Firestore Standard 資料庫已建立於 `asia-east1`，安全規則已發布。每位登入者只能讀寫自己的使用者資料。
- 首次登入時，瀏覽器已保存的課程、事項和倒數資料會遷移至 Firestore。

## 發布 GitHub Pages

推送至 `main` 會觸發 GitHub Pages 的 `pages build and deployment` workflow：

```powershell
git push origin main
```

網站網址：<https://yellow-blip.github.io/-1235/>。

## 主要檔案

- `js/app.js`：畫面呈現、導覽、表單和互動流程。
- `js/firebase-auth.js`：Firebase Authentication 與 Firestore SDK 初始化。
- `js/firebase-repository.js`：個人資料、課程、事項與倒數的 Firestore 存取及舊資料遷移。
- `firestore.rules`：以 UID 隔離使用者資料並驗證欄位。
- `js/mock-services.js`：Open-Meteo 地區搜尋與即時預報、30 分鐘快取，以及標示為示範內容的每日運勢與佳句。
- `js/date-utils.js`：台北時區日期、到期與倒數計算。
- `css/styles.css`：響應式版面、互動狀態及無障礙焦點樣式。

每日運勢與佳句為示範文案，不代表占星資訊或外部作品引用；天氣會連線 Open-Meteo，30 分鐘快取，網路中斷時可顯示上次成功資料。
