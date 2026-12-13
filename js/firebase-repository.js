import { getFirebase } from "./firebase-auth.js?v=20261213themefix";

const makeId = () => globalThis.crypto?.randomUUID?.() || ("id-" + Date.now() + "-" + Math.random().toString(16).slice(2));
const nowIso = () => new Date().toISOString();
const localKey = (uid) => "dayline.mock.data." + uid;
const userRef = (db, sdk, uid) => sdk.doc(db, "users", uid);
const collectionRef = (db, sdk, uid, name) => sdk.collection(db, "users", uid, name);

function emptyData(user) {
  const now = nowIso();
  return {
    profile: {
      displayName: user.displayName || "",
      email: user.email || "",
      photoURL: user.photoURL || "",
      weatherLocation: { label: "台北市", latitude: 25.033, longitude: 121.5654 },
      weekStartDate: now.slice(0, 4) + "-09-01",
      weekCount: 18,
      zodiacSign: null,
      uiTheme: "auto",
      timeZone: "Asia/Taipei",
      createdAt: now,
      updatedAt: now,
    },
    courses: [],
    courseItems: [],
    countdowns: [],
  };
}

function readLocalData(uid) {
  try {
    const stored = localStorage.getItem(localKey(uid));
    if (!stored) return null;
    const data = JSON.parse(stored);
    if (!data || typeof data !== "object") return null;
    return {
      profile: data.profile && typeof data.profile === "object" ? data.profile : {},
      courses: Array.isArray(data.courses) ? data.courses : [],
      courseItems: Array.isArray(data.courseItems) ? data.courseItems : [],
      countdowns: Array.isArray(data.countdowns) ? data.countdowns : [],
    };
  } catch {
    return null;
  }
}

function documentRows(snapshot) {
  return snapshot.docs.map((entry) => ({ ...entry.data(), id: entry.id }));
}

function normalizedProfile(existing, user) {
  const base = emptyData(user).profile;
  return {
    displayName: user.displayName || existing?.displayName || "",
    email: user.email || existing?.email || "",
    photoURL: user.photoURL || existing?.photoURL || "",
    weatherLocation: existing?.weatherLocation || base.weatherLocation,
    weekStartDate: existing?.weekStartDate || base.weekStartDate,
    weekCount: Number(existing?.weekCount) || 18,
    zodiacSign: existing?.zodiacSign || null,
    uiTheme: ["auto", "day", "night"].includes(existing?.uiTheme) ? existing.uiTheme : "auto",
    timeZone: existing?.timeZone || "Asia/Taipei",
    createdAt: existing?.createdAt || base.createdAt,
    updatedAt: nowIso(),
  };
}

async function writeMigration(db, sdk, uid, user, data) {
  const ref = userRef(db, sdk, uid);
  const collections = [
    ["courses", data.courses],
    ["courseItems", data.courseItems],
    ["countdowns", data.countdowns],
  ];
  let batch = sdk.writeBatch(db);
  let writes = 0;
  const commitIfFull = async () => {
    if (writes < 400) return;
    await batch.commit();
    batch = sdk.writeBatch(db);
    writes = 0;
  };
  const now = nowIso();
  batch.set(ref, {
    ...normalizedProfile(data.profile, user),
    createdAt: data.profile.createdAt || now,
    updatedAt: now,
  }, { merge: true });
  writes += 1;
  for (const [name, rows] of collections) {
    for (const row of rows) {
      const legacyId = typeof row.id === "string" && /^[^/]{1,120}$/.test(row.id) ? row.id : makeId();
      const id = name === "countdowns" && row.sourceType === "courseItem" && row.sourceItemId
        ? "courseItem-" + row.sourceItemId
        : legacyId;
      const { id: _id, ...fields } = row;
      batch.set(sdk.doc(collectionRef(db, sdk, uid, name), id), {
        ...fields,
        createdAt: fields.createdAt || now,
        updatedAt: now,
      }, { merge: true });
      writes += 1;
      await commitIfFull();
    }
  }
  if (writes) await batch.commit();
}

async function getData(db, sdk, uid, user, userSnapshot) {
  const [courses, courseItems, countdowns] = await Promise.all([
    sdk.getDocs(collectionRef(db, sdk, uid, "courses")),
    sdk.getDocs(collectionRef(db, sdk, uid, "courseItems")),
    sdk.getDocs(collectionRef(db, sdk, uid, "countdowns")),
  ]);
  return {
    profile: normalizedProfile(userSnapshot.exists() ? userSnapshot.data() : null, user),
    courses: documentRows(courses),
    courseItems: documentRows(courseItems),
    countdowns: documentRows(countdowns),
  };
}

async function removeInChunks(db, sdk, refs) {
  for (let offset = 0; offset < refs.length; offset += 400) {
    const batch = sdk.writeBatch(db);
    refs.slice(offset, offset + 400).forEach((ref) => batch.delete(ref));
    await batch.commit();
  }
}

export const firestoreRepository = {
  async connect(user) {
    const { db, firestoreSdk: sdk } = await getFirebase();
    const ref = userRef(db, sdk, user.id);
    let snapshot = await sdk.getDoc(ref);
    if (!snapshot.exists()) {
      const migrated = readLocalData(user.id);
      const initial = migrated || emptyData(user);
      await writeMigration(db, sdk, user.id, user, initial);
      snapshot = await sdk.getDoc(ref);
    } else {
      await sdk.setDoc(ref, {
        displayName: user.displayName || "",
        email: user.email || "",
        photoURL: user.photoURL || "",
        updatedAt: nowIso(),
      }, { merge: true });
      snapshot = await sdk.getDoc(ref);
    }
    return getData(db, sdk, user.id, user, snapshot);
  },

  async saveProfile(uid, profile) {
    const { db, firestoreSdk: sdk } = await getFirebase();
    await sdk.updateDoc(userRef(db, sdk, uid), { ...profile, updatedAt: nowIso() });
  },

  async saveCourse(uid, course) {
    const { db, firestoreSdk: sdk } = await getFirebase();
    const rows = collectionRef(db, sdk, uid, "courses");
    const id = course.id || makeId();
    const ref = sdk.doc(rows, id);
    const existing = course.id ? await sdk.getDoc(ref) : null;
    if (course.id && !existing.exists()) throw new Error("找不到這門課程。");
    const now = nowIso();
    const { id: _id, ...fields } = course;
    await sdk.setDoc(ref, {
      ...fields,
      createdAt: existing?.data().createdAt || now,
      updatedAt: now,
    });
  },

  async deleteCourse(uid, courseId) {
    const { db, firestoreSdk: sdk } = await getFirebase();
    const courses = collectionRef(db, sdk, uid, "courses");
    const courseRef = sdk.doc(courses, courseId);
    if (!(await sdk.getDoc(courseRef)).exists()) throw new Error("找不到這門課程。");
    const itemSnapshot = await sdk.getDocs(sdk.query(
      collectionRef(db, sdk, uid, "courseItems"),
      sdk.where("courseId", "==", courseId),
    ));
    const itemRows = documentRows(itemSnapshot);
    const countdownRefs = [];
    for (const item of itemRows) {
      countdownRefs.push(sdk.doc(collectionRef(db, sdk, uid, "countdowns"), "courseItem-" + item.id));
    }
    await removeInChunks(db, sdk, [
      courseRef,
      ...itemRows.map((item) => sdk.doc(collectionRef(db, sdk, uid, "courseItems"), item.id)),
      ...countdownRefs,
    ]);
  },

  async saveItem(uid, item) {
    const { db, firestoreSdk: sdk } = await getFirebase();
    const courses = collectionRef(db, sdk, uid, "courses");
    if (!(await sdk.getDoc(sdk.doc(courses, item.courseId))).exists()) throw new Error("請選擇有效的課程。");
    const rows = collectionRef(db, sdk, uid, "courseItems");
    const id = item.id || makeId();
    const ref = sdk.doc(rows, id);
    const existing = item.id ? await sdk.getDoc(ref) : null;
    if (item.id && !existing.exists()) throw new Error("找不到這項課程事項。");
    const now = nowIso();
    const { id: _id, ...fields } = item;
    await sdk.setDoc(ref, {
      ...fields,
      createdAt: existing?.data().createdAt || now,
      updatedAt: now,
    });
    const countdownRef = sdk.doc(collectionRef(db, sdk, uid, "countdowns"), "courseItem-" + id);
    const countdown = await sdk.getDoc(countdownRef);
    if (countdown.exists()) {
      await sdk.updateDoc(countdownRef, {
        titleSnapshot: item.title,
        eventDate: item.dueDate,
        updatedAt: now,
      });
    }
  },

  async toggleItem(uid, itemId) {
    const { db, firestoreSdk: sdk } = await getFirebase();
    const ref = sdk.doc(collectionRef(db, sdk, uid, "courseItems"), itemId);
    return sdk.runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists()) throw new Error("找不到這項課程事項。");
      const completed = !snapshot.data().completed;
      transaction.update(ref, { completed, updatedAt: nowIso() });
      return completed;
    });
  },

  async deleteItem(uid, itemId) {
    const { db, firestoreSdk: sdk } = await getFirebase();
    const batch = sdk.writeBatch(db);
    batch.delete(sdk.doc(collectionRef(db, sdk, uid, "courseItems"), itemId));
    batch.delete(sdk.doc(collectionRef(db, sdk, uid, "countdowns"), "courseItem-" + itemId));
    await batch.commit();
  },

  async addItemCountdown(uid, itemId) {
    const { db, firestoreSdk: sdk } = await getFirebase();
    const itemRef = sdk.doc(collectionRef(db, sdk, uid, "courseItems"), itemId);
    const snapshot = await sdk.getDoc(itemRef);
    if (!snapshot.exists()) throw new Error("找不到這項課程事項。");
    const item = snapshot.data();
    const ref = sdk.doc(collectionRef(db, sdk, uid, "countdowns"), "courseItem-" + itemId);
    if ((await sdk.getDoc(ref)).exists()) return false;
    const now = nowIso();
    await sdk.setDoc(ref, {
      sourceType: "courseItem",
      sourceItemId: itemId,
      titleSnapshot: item.title,
      eventDate: item.dueDate,
      createdAt: now,
      updatedAt: now,
    });
    return true;
  },

  async removeItemCountdown(uid, itemId) {
    const { db, firestoreSdk: sdk } = await getFirebase();
    await sdk.deleteDoc(sdk.doc(collectionRef(db, sdk, uid, "countdowns"), "courseItem-" + itemId));
  },

  async saveCustomCountdown(uid, countdown) {
    const { db, firestoreSdk: sdk } = await getFirebase();
    const rows = collectionRef(db, sdk, uid, "countdowns");
    const id = countdown.id || makeId();
    const ref = sdk.doc(rows, id);
    const existing = countdown.id ? await sdk.getDoc(ref) : null;
    if (countdown.id && (!existing.exists() || existing.data().sourceType !== "custom")) {
      throw new Error("找不到這個自訂事件。");
    }
    const now = nowIso();
    await sdk.setDoc(ref, {
      sourceType: "custom",
      sourceItemId: null,
      titleSnapshot: countdown.titleSnapshot,
      eventDate: countdown.eventDate,
      createdAt: existing?.data().createdAt || now,
      updatedAt: now,
    });
  },

  async deleteCustomCountdown(uid, countdownId) {
    const { db, firestoreSdk: sdk } = await getFirebase();
    const ref = sdk.doc(collectionRef(db, sdk, uid, "countdowns"), countdownId);
    const snapshot = await sdk.getDoc(ref);
    if (!snapshot.exists() || snapshot.data().sourceType !== "custom") return;
    await sdk.deleteDoc(ref);
  },
};
