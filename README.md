# Dayline 課表與行程管理系統

依照《課表與行程管理系統 最終系統規格書》完成的原生 HTML、CSS 與 JavaScript ES modules 前端。Google 登入使用 Firebase Authentication；課表與設定目前使用瀏覽器本機儲存，天氣／每日內容仍為展示資料。

## 本機預覽

需要 Python 3。在專案資料夾執行：

```powershell
npm start
```

再開啟 <http://localhost:4173>。也可以直接執行 `py -3 -m http.server 4173`。

## Firebase Google 登入設定

1. 在 Firebase Console 建立或選擇專案，新增 Web app，複製 apiKey、authDomain、projectId、appId 到 js/firebase-config.js。
2. 在 Firebase Console 的 Authentication > Sign-in method 啟用 Google provider，設定支援電子郵件。
3. 在 Authentication > Settings > Authorized domains 加入開發網域 localhost。部署後也要加入正式網域。
4. 以 npm start 開啟 http://localhost:4173，按「使用 Google 帳號登入」。

Firebase Web 設定會放在前端，這些值用來識別 Firebase 專案，不是伺服器密鑰。保護資料仍需為 Firestore／Storage 設定安全規則；未來自建 API 時，請用 Firebase Admin SDK 在伺服器端驗證 ID token。js/firebase-auth.js 的 getCurrentIdToken() 可取得目前登入使用者的 token。登入狀態由 Firebase SDK 持續管理。

Firebase JavaScript SDK 透過 gstatic CDN 載入，登入時需要網路連線。

登入後，現有課表資料以 Firebase UID 作為本機儲存命名空間；不同瀏覽器尚未同步資料。此階段尚未建立 Firestore 或獨立 API 後端。

## 前端模組

- `js/app.js`：畫面呈現、導覽、表單和互動流程。
- `js/firebase-auth.js`：Firebase Authentication 初始化、Google 登入、登入狀態監聽及 ID token 存取。
- `js/firebase-config.js`：Firebase Web app 設定範本。
- `js/mock-repository.js`：以使用者 ID 分區的本機資料存取及課程關聯規則。
- `js/mock-services.js`：模擬天氣、每日運勢、佳句與台灣城市資料。
- `js/date-utils.js`：台北時區日期、到期與倒數計算。
- `css/styles.css`：響應式版面、互動狀態及無障礙焦點樣式。

每日運勢、佳句及天氣畫面均標示為展示資料；文字為示範文案，不代表實際預報、占星資訊或引用來源。
