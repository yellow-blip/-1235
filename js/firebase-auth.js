import { firebaseConfig, isFirebaseConfigured } from "./firebase-config.js";

const sdkBase = "https://www.gstatic.com/firebasejs/10.12.2";
let firebasePromise;

async function getFirebase() {
  if (!isFirebaseConfigured) {
    throw new Error("尚未設定 Firebase。請先填入 js/firebase-config.js 的 Web app 設定。");
  }
  if (!firebasePromise) {
    firebasePromise = Promise.all([
      import(`${sdkBase}/firebase-app.js`),
      import(`${sdkBase}/firebase-auth.js`),
    ]).then(([appSdk, authSdk]) => {
      const app = appSdk.initializeApp(firebaseConfig);
      const auth = authSdk.getAuth(app);
      return { appSdk, authSdk, auth };
    }).catch((error) => {
      firebasePromise = undefined;
      throw error;
    });
  }
  return firebasePromise;
}

function toDaylineUser(user) {
  if (!user) return null;
  const displayName = user.displayName || user.email?.split("@")[0] || "Dayline 使用者";
  return {
    id: user.uid,
    displayName,
    email: user.email || "",
    initials: [...displayName].slice(0, 1).join("") || "D",
    photoURL: user.photoURL || "",
    provider: "Google",
  };
}

export { isFirebaseConfigured };

export async function signInWithGoogle() {
  const { authSdk, auth } = await getFirebase();
  const provider = new authSdk.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  await authSdk.signInWithPopup(auth, provider);
}

export async function signOutFirebase() {
  const { authSdk, auth } = await getFirebase();
  await authSdk.signOut(auth);
}

export async function subscribeToAuth(callback) {
  if (!isFirebaseConfigured) {
    callback(null);
    return () => {};
  }
  const { authSdk, auth } = await getFirebase();
  return authSdk.onAuthStateChanged(auth, (user) => callback(toDaylineUser(user)));
}

export async function getCurrentIdToken(forceRefresh = false) {
  const { auth } = await getFirebase();
  if (!auth.currentUser) throw new Error("目前沒有已登入的 Firebase 使用者。");
  return auth.currentUser.getIdToken(forceRefresh);
}
