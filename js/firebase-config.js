// Copy your Firebase Web app settings from Firebase Console > Project settings.
// These values identify your web app; Firebase security must still be enforced
// with Authentication, Firestore/Storage rules, and verified ID tokens.
export const firebaseConfig = {
  apiKey: "AIzaSyBnXIrCLCm-_jjnIwUyFtquS3qfmo-FVvw",
  authDomain: "daymark-efc26.firebaseapp.com",
  projectId: "daymark-efc26",
  appId: "1:998599551779:web:5bb9f037c57927a23cfa96",
};

// Set this to the reCAPTCHA Enterprise site key registered for this app in
// Firebase App Check before enabling Gemini requests.
export const appCheckConfig = {
  recaptchaEnterpriseSiteKey: "",
};

export const isFirebaseConfigured = Object.values(firebaseConfig).every(
  (value) => typeof value === "string" && value.trim().length > 0,
);
