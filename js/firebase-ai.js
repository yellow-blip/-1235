import { appCheckConfig } from "./firebase-config.js?v=20261213themefix";
import { getFirebase } from "./firebase-auth.js?v=20261213themefix";

const sdkBase = "https://www.gstatic.com/firebasejs/13.5.0";
let modelPromise;

async function getStudyPlanModel() {
  if (!appCheckConfig.recaptchaEnterpriseSiteKey) {
    throw new Error("Gemini 尚未啟用：請先在 Firebase App Check 註冊 reCAPTCHA Enterprise，並填入 Firebase 設定檔的 site key。");
  }
  if (!modelPromise) {
    modelPromise = Promise.all([
      getFirebase(),
      import(`${sdkBase}/firebase-ai.js`),
    ]).then(([firebase, aiSdk]) => {
      const ai = aiSdk.getAI(firebase.app, {
        backend: new aiSdk.GoogleAIBackend(),
        useLimitedUseAppCheckTokens: true,
      });
      return aiSdk.getGenerativeModel(ai, {
        model: "gemini-3.8-flash",
        generationConfig: {
          candidateCount: 1,
          maxOutputTokens: 400,
          temperature: 0.5,
        },
      });
    }).catch((error) => {
      modelPromise = undefined;
      throw error;
    });
  }
  return modelPromise;
}

export async function generateDailyStudyPlan({ date, courses, upcomingItems }) {
  const model = await getStudyPlanModel();
  const context = {
    date,
    courses: Array.isArray(courses) ? courses.slice(0, 20) : [],
    upcomingItems: Array.isArray(upcomingItems) ? upcomingItems.slice(0, 40) : [],
  };
  const prompt = [
    "你是 Dayline 課表與行程管理系統的讀書規劃助理。",
    "請依據使用者提供的今天課表和七天內未完成事項，以繁體中文提供 2 至 4 個具體、可執行的今日讀書建議。",
    "優先處理最近截止的事項，並避開上課時段。不要捏造課程、期限或使用者資料。",
    "資料不足時，提供簡短的一般建議。總長度控制在 180 個中文字以內，不要使用 Markdown 標題。",
    "使用者資料：" + JSON.stringify(context),
  ].join("\n");
  const result = await model.generateContent(prompt);
  const text = result.response.text().trim();
  if (!text) throw new Error("Gemini 沒有回傳可用的建議，請稍後再試。");
  return { date, text };
}
