import { addDays, dateWeekday, taipeiDate, todayWeekday } from "./date-utils.js";

const prefix = "dayline.mock.data.";
const makeId = () => globalThis.crypto?.randomUUID?.() || `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;

function seedData(userId) {
  const now = new Date().toISOString();
  const weekday = todayWeekday();
  const courses = [
    { id: "course-design", title: "服務設計", weekday, startTime: "09:10", endTime: "10:50", location: "設計大樓 302", instructor: "林怡君" },
    { id: "course-data", title: "資料視覺化", weekday, startTime: "13:10", endTime: "15:00", location: "管理學院 501", instructor: "陳柏宇" },
    { id: "course-english", title: "英文簡報", weekday: weekday % 7 + 1, startTime: "10:10", endTime: "12:00", location: "共同教室 B12", instructor: "" },
    { id: "course-media", title: "媒體與社會", weekday: ((weekday + 1) % 7) + 1, startTime: "15:10", endTime: "17:00", location: "人文大樓 204", instructor: "周文心" },
  ].map((course) => ({ ...course, createdAt: now, updatedAt: now }));
  const today = taipeiDate();
  const items = [
    { id: "item-layout", courseId: "course-design", type: "assignment", title: "服務藍圖初稿", dueDate: addDays(today, 1), completed: false },
    { id: "item-research", courseId: "course-design", type: "todo", title: "整理訪談紀錄", dueDate: addDays(today, -1), completed: false },
    { id: "item-chart", courseId: "course-data", type: "assignment", title: "互動圖表提案", dueDate: addDays(today, 3), completed: true },
  ].map((item) => ({ ...item, createdAt: now, updatedAt: now }));
  const countdowns = [
    { id: "countdown-demo", sourceType: "custom", sourceItemId: null, titleSnapshot: "期末成果發表", eventDate: addDays(today, 12) },
    { id: "countdown-item", sourceType: "courseItem", sourceItemId: "item-layout", titleSnapshot: "服務藍圖初稿", eventDate: addDays(today, 1) },
  ].map((item) => ({ ...item, createdAt: now, updatedAt: now }));
  return {
    profile: { displayName: userId === "demo-a" ? "林以安" : "陳子晴", email: userId === "demo-a" ? "yi-an.lin@example.demo" : "tzu-ching.chen@example.demo", weatherLocation: { label: "台北市", latitude: 25.033, longitude: 121.5654 }, weekStartDate: `${taipeiDate().slice(0, 4)}-09-01`, weekCount: 18, zodiacSign: userId === "demo-a" ? "天秤座" : null, timeZone: "Asia/Taipei", createdAt: now, updatedAt: now },
    courses: userId === "demo-a" ? courses : [],
    courseItems: userId === "demo-a" ? items : [],
    countdowns: userId === "demo-a" ? countdowns : [],
  };
}

function read(userId) {
  const key = `${prefix}${userId}`;
  try {
    const stored = localStorage.getItem(key);
    if (stored) return JSON.parse(stored);
  } catch { /* 使用新的示範資料修復無法讀取的瀏覽器儲存內容。 */ }
  const initial = seedData(userId);
  localStorage.setItem(key, JSON.stringify(initial));
  return initial;
}

function write(userId, data) {
  localStorage.setItem(`${prefix}${userId}`, JSON.stringify(data));
  return data;
}

export const mockRepository = {
  connect(userId) {
    const data = read(userId);
    if (!data.profile.weatherLocation) data.profile.weatherLocation = { label: "台北市", latitude: 25.033, longitude: 121.5654 };
    if (!data.profile.weekStartDate) data.profile.weekStartDate = `${taipeiDate().slice(0, 4)}-09-01`;
    if (!data.profile.weekCount) data.profile.weekCount = 18;
    write(userId, data);
    return structuredClone(data);
  },
  saveProfile(userId, profile) {
    const data = read(userId);
    data.profile = { ...data.profile, ...profile, updatedAt: new Date().toISOString() };
    return write(userId, data).profile;
  },
  saveCourse(userId, course) {
    const data = read(userId);
    const now = new Date().toISOString();
    if (course.id) {
      const index = data.courses.findIndex((item) => item.id === course.id);
      if (index < 0) throw new Error("找不到這門課程。");
      data.courses[index] = { ...data.courses[index], ...course, updatedAt: now };
    } else data.courses.push({ ...course, id: makeId(), createdAt: now, updatedAt: now });
    write(userId, data);
    return structuredClone(data.courses);
  },
  deleteCourse(userId, courseId) {
    const data = read(userId);
    const itemIds = new Set(data.courseItems.filter((item) => item.courseId === courseId).map((item) => item.id));
    const removedCountdowns = data.countdowns.filter((item) => item.sourceType === "courseItem" && itemIds.has(item.sourceItemId)).length;
    data.courses = data.courses.filter((item) => item.id !== courseId);
    data.courseItems = data.courseItems.filter((item) => item.courseId !== courseId);
    data.countdowns = data.countdowns.filter((item) => !(item.sourceType === "courseItem" && itemIds.has(item.sourceItemId)));
    write(userId, data);
    return { removedItems: itemIds.size, removedCountdowns };
  },
  saveItem(userId, item) {
    const data = read(userId);
    if (!data.courses.some((course) => course.id === item.courseId)) throw new Error("請選擇有效的課程。");
    const now = new Date().toISOString();
    if (item.id) {
      const index = data.courseItems.findIndex((record) => record.id === item.id);
      if (index < 0) throw new Error("找不到這項課程事項。");
      const previous = data.courseItems[index];
      data.courseItems[index] = { ...previous, ...item, updatedAt: now };
      data.countdowns = data.countdowns.map((record) => record.sourceType === "courseItem" && record.sourceItemId === item.id ? { ...record, titleSnapshot: item.title, eventDate: item.dueDate, updatedAt: now } : record);
    } else data.courseItems.push({ ...item, id: makeId(), createdAt: now, updatedAt: now });
    write(userId, data);
    return structuredClone(data.courseItems);
  },
  toggleItem(userId, itemId) {
    const data = read(userId);
    const item = data.courseItems.find((record) => record.id === itemId);
    if (!item) throw new Error("找不到這項課程事項。");
    item.completed = !item.completed;
    item.updatedAt = new Date().toISOString();
    write(userId, data);
    return item.completed;
  },
  deleteItem(userId, itemId) {
    const data = read(userId);
    data.courseItems = data.courseItems.filter((record) => record.id !== itemId);
    data.countdowns = data.countdowns.filter((record) => !(record.sourceType === "courseItem" && record.sourceItemId === itemId));
    write(userId, data);
  },
  addItemCountdown(userId, itemId) {
    const data = read(userId);
    const item = data.courseItems.find((record) => record.id === itemId);
    if (!item) throw new Error("找不到這項課程事項。");
    if (data.countdowns.some((record) => record.sourceType === "courseItem" && record.sourceItemId === itemId)) return false;
    const now = new Date().toISOString();
    data.countdowns.push({ id: makeId(), sourceType: "courseItem", sourceItemId: item.id, titleSnapshot: item.title, eventDate: item.dueDate, createdAt: now, updatedAt: now });
    write(userId, data);
    return true;
  },
  removeItemCountdown(userId, itemId) {
    const data = read(userId);
    data.countdowns = data.countdowns.filter((record) => !(record.sourceType === "courseItem" && record.sourceItemId === itemId));
    write(userId, data);
  },
  saveCustomCountdown(userId, countdown) {
    const data = read(userId);
    const now = new Date().toISOString();
    if (countdown.id) {
      const index = data.countdowns.findIndex((record) => record.id === countdown.id && record.sourceType === "custom");
      if (index < 0) throw new Error("找不到這個自訂事件。");
      data.countdowns[index] = { ...data.countdowns[index], ...countdown, updatedAt: now };
    } else data.countdowns.push({ ...countdown, id: makeId(), sourceType: "custom", sourceItemId: null, createdAt: now, updatedAt: now });
    write(userId, data);
  },
  deleteCustomCountdown(userId, countdownId) {
    const data = read(userId);
    data.countdowns = data.countdowns.filter((record) => !(record.id === countdownId && record.sourceType === "custom"));
    write(userId, data);
  },
};

export function tasksByCourse(items, courses) {
  const courseById = new Map(courses.map((course) => [course.id, course]));
  return [...items].sort((a, b) => a.dueDate.localeCompare(b.dueDate)).map((item) => ({ ...item, course: courseById.get(item.courseId) }));
}

export function courseItemsOnDate(items, date) {
  return items.filter((item) => item.dueDate === date);
}

export function getWeekCourses(courses, date = taipeiDate()) {
  const weekday = dateWeekday(date);
  return [...courses].filter((course) => Number(course.weekday) === weekday).sort((a, b) => a.startTime.localeCompare(b.startTime));
}
