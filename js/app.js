import { addDays, countdownLabel, currentTimeLabel, dateWeekday, dayDifference, dueLabel, formatDate, formatShortDate, taipeiDate, todayWeekday, weekLabel } from "./date-utils.js?v=20261213themefix";
import { getDailyHoroscope, getDailyQuote, getWeather, loadDailyHoroscopeIndex, loadDailyQuoteIndex, searchTaiwanLocations, TAIWAN_CITIES, ZODIAC_SIGNS } from "./mock-services.js?v=20261214dailyquote";
import { isFirebaseConfigured, signInWithGoogle, signOutFirebase, subscribeToAuth } from "./firebase-auth.js?v=20261213themefix";
import { tasksByCourse } from "./mock-repository.js?v=20261213themefix";
import { firestoreRepository as mockRepository } from "./firebase-repository.js?v=20261213themefix";
import { generateDailyStudyPlan } from "./firebase-ai.js?v=20261213themefix";
import { buildWeekTable, PERIODS, periodEnd, periodStart } from "./timetable-utils.js?v=20261213themefix";

const loginView = document.querySelector("#login-view");
const appShell = document.querySelector("#app-shell");
const viewRoot = document.querySelector("#view-root");
const dialogRoot = document.querySelector("#dialog-root");
const toastRegion = document.querySelector("#toast-region");
const routeTitles = { home: "今日總覽", courses: "課程管理", tasks: "課程事項", countdowns: "事件倒數", settings: "設定" };
const taskTypeLabels = { assignment: "作業", exam: "考試", todo: "待辦" };
const state = { user: null, data: null, route: "home", weather: null, weatherLoading: false, weatherError: "", weatherExpanded: false, horoscopeIndex: null, horoscopeLoading: false, horoscopeError: "", quoteIndex: null, quoteLoading: false, quoteError: "", studyPlan: null, studyPlanLoading: false, studyPlanError: "", weatherLocationSelection: null, locationSearchResults: [] };
state.mobileScheduleDay = todayWeekday();
let lastFocusedElement = null;
let toastTimer;
let locationSearchTimer;
let locationSearchController;

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}

async function refreshData() { state.data = await mockRepository.connect(state.user); }
function today() { return taipeiDate(); }
function timeGreeting() {
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Taipei", hour: "2-digit", hour12: false }).format(new Date()));
  return hour < 11 ? "早安" : hour < 18 ? "午安" : "晚安";
}
function applyAppearance() {
  const hour = Number(currentTimeLabel().slice(0, 2));
  const preferredTheme = state.data?.profile?.uiTheme || "auto";
  const theme = preferredTheme === "auto" ? (hour < 6 || hour >= 19 ? "night" : "day") : preferredTheme;
  const atmosphere = theme === "night" ? "night" : preferredTheme === "day" ? "day" : hour >= 17 && hour < 19 ? "evening" : hour < 11 ? "morning" : "day";
  const weatherKind = state.weather?.kind || "unknown";
  const weatherSymbol = weatherKind === "clear" && atmosphere === "night" ? "🌙" : (state.weather?.icon || "");
  document.body.dataset.theme = theme;
  document.body.dataset.atmosphere = atmosphere;
  document.body.dataset.weather = weatherKind;
  document.body.dataset.weatherSymbol = weatherSymbol;
  appShell.dataset.theme = theme;
  appShell.dataset.atmosphere = atmosphere;
  appShell.dataset.weather = weatherKind;
}
function showToast(message, tone = "success") {
  clearTimeout(toastTimer);
  toastRegion.innerHTML = `<div class="toast toast-${tone}" role="status"><span class="toast-mark">${tone === "error" ? "!" : "✓"}</span>${escapeHtml(message)}</div>`;
  toastTimer = setTimeout(() => { toastRegion.innerHTML = ""; }, 3200);
}

async function startSession(user) {
  state.user = user;
  state.studyPlan = null;
  state.studyPlanError = "";
  document.querySelector("#auth-note").textContent = "正在從 Firestore 載入你的資料…";
  state.data = await mockRepository.connect(user);
  if (state.user?.id !== user.id) return;
  state.horoscopeIndex = null;
  state.horoscopeError = "";
  state.horoscopeLoading = true;
  state.quoteIndex = null;
  state.quoteError = "";
  state.quoteLoading = true;
  state.route = "home";
  state.weather = null;
  state.weatherError = "";
  loginView.hidden = true;
  appShell.hidden = false;
  render();
  loadDailyHoroscopeIndex()
    .then((index) => {
      if (state.user?.id === user.id) state.horoscopeIndex = index;
    })
    .catch(() => {
      if (state.user?.id === user.id) state.horoscopeError = "運勢資料暫時無法載入，請確認網路後重試。";
    })
    .finally(() => {
      if (state.user?.id !== user.id) return;
      state.horoscopeLoading = false;
      if (state.route === "home") render();
    });
  loadDailyQuoteIndex()
    .then((index) => {
      if (state.user?.id === user.id) state.quoteIndex = index;
    })
    .catch(() => {
      if (state.user?.id === user.id) state.quoteError = "佳句資料暫時無法載入，請確認網路後重試。";
    })
    .finally(() => {
      if (state.user?.id !== user.id) return;
      state.quoteLoading = false;
      if (state.route === "home") render();
    });
  if (state.data.profile.weatherLocation) refreshWeather();
}

function clearSession() {
  state.user = null;
  state.data = null;
  state.horoscopeIndex = null;
  state.horoscopeError = "";
  state.horoscopeLoading = false;
  state.quoteIndex = null;
  state.quoteError = "";
  state.quoteLoading = false;
  state.studyPlan = null;
  state.studyPlanError = "";
  state.studyPlanLoading = false;
  state.weather = null;
  state.weatherError = "";
  state.weatherLocationSelection = null;
  state.locationSearchResults = [];
  locationSearchController?.abort();
  applyAppearance();
  appShell.hidden = true;
  loginView.hidden = false;
}

function showLoginError(message) {
  const error = document.querySelector("#login-error");
  error.textContent = message;
  error.hidden = false;
}

document.querySelector("#login-button").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  const error = document.querySelector("#login-error");
  button.disabled = true;
  error.hidden = true;
  try {
    await signInWithGoogle();
  } catch (cause) {
    showLoginError(cause.message || "Google 登入失敗，請確認 Firebase 設定後重試。");
  } finally { button.disabled = false; }
});

function render() {
  if (!state.user || !state.data) return;
  applyAppearance();
  const { displayName, initials } = state.user;
  document.querySelector("#user-mini").innerHTML = `<div class="user-avatar">${escapeHtml(initials)}</div><div class="user-mini-copy"><strong>${escapeHtml(displayName)}</strong><span>Google 帳號</span></div><button class="icon-button user-logout" type="button" data-action="logout" aria-label="登出">↗</button>`;
  document.querySelectorAll("[data-route]").forEach((button) => {
    button.classList.toggle("active", button.dataset.route === state.route);
    if (button.tagName === "BUTTON") button.setAttribute("aria-current", button.dataset.route === state.route ? "page" : "false");
  });
  const pages = { home: renderHome, courses: renderCourses, tasks: renderTasks, countdowns: renderCountdowns, settings: renderSettings };
  viewRoot.innerHTML = pages[state.route]();
}

function currentWeekLabel(date, profile) {
  const startDate = profile.weekStartDate || `${today().slice(0, 4)}-09-01`;
  const weekCount = Number(profile.weekCount) || 18;
  const week = Math.floor(dayDifference(startDate, date) / 7) + 1;
  if (week < 1) return "學期尚未開始";
  if (week > weekCount) return "本學期週次已結束";
  return `第 ${week} / ${weekCount} 週`;
}

function navigate(route) {
  if (!(route in routeTitles)) return;
  state.route = route;
  render();
  viewRoot.focus({ preventScroll: true });
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function weatherPanel() {
  const location = state.data.profile.weatherLocation;
  if (!location) return `<section class="panel weather-panel weather-empty"><div class="panel-heading"><div><span class="eyebrow">LOCAL FORECAST</span><h2>今日天氣</h2></div><span class="weather-icon">☼</span></div><p class="muted-copy">選擇所在城市，查看今日天氣與逐時預報。</p><button class="button button-secondary button-small" data-route="settings">設定天氣城市 <span aria-hidden="true">→</span></button></section>`;
  if (state.weatherLoading && !state.weather) return `<section class="panel weather-panel"><div class="loading-line"><span class="loading-spinner"></span>正在取得即時天氣…</div></section>`;
  if (!state.weather) return `<section class="panel weather-panel"><div class="panel-heading"><h2>${escapeHtml(location.label)}天氣</h2><button class="icon-button refresh-button" type="button" data-action="weather-refresh" aria-label="重新載入天氣">↻</button></div><div class="notice notice-warning"><span>!</span><p>${escapeHtml(state.weatherError || "尚無天氣資料。")}</p></div></section>`;
  const weather = state.weather;
  const condition = typeof weather.condition === "string" ? weather.condition : "多雲時晴";
  const currentTemperature = Number.isFinite(Number(weather.currentTemperature)) ? Number(weather.currentTemperature) : 0;
  const hourlyRain = Array.isArray(weather.hourlyRain) ? weather.hourlyRain : Array(24).fill(0);
  const hourlyTemperature = Array.isArray(weather.hourlyTemperature) ? weather.hourlyTemperature : Array(24).fill(currentTemperature);
  const hour = Math.min(23, Number(currentTimeLabel().slice(0, 2)));
  const icon = weather.icon || (condition.includes("晴") ? "☀️" : condition.includes("雨") ? "🌧️" : "☁️");
  return `<section class="panel weather-panel ${state.weatherExpanded ? "is-expanded" : ""}">
    <div class="panel-heading"><button class="weather-title-toggle" type="button" data-action="weather-toggle" aria-expanded="${state.weatherExpanded}"><span class="eyebrow">${escapeHtml(weather.location)} · 即時天氣</span><span class="weather-expand-hint">${state.weatherExpanded ? "收合 −" : "展開＋"}</span></button><button class="icon-button refresh-button" type="button" data-action="weather-refresh" aria-label="重新載入天氣">↻</button></div>
    <button class="weather-summary" type="button" data-action="weather-toggle" aria-expanded="${state.weatherExpanded}" aria-label="${state.weatherExpanded ? "收合" : "展開"}天氣詳細資訊"><div class="weather-now"><div><div class="temperature">${currentTemperature}<span>°</span></div><p class="weather-condition">${escapeHtml(condition)}</p></div><div class="weather-sun" aria-hidden="true">${icon}</div></div><div class="weather-range"><span>降雨機率 <strong>${hourlyRain[hour] ?? 0}%</strong></span><span>目前溫度 <strong>${currentTemperature}°</strong></span></div></button>
    <p class="weather-advice">${escapeHtml(weather.advice || "")}</p>
    <div class="weather-meta"><span>資料來源 <a href="${escapeHtml(weather.sourceUrl || "https://open-meteo.com/")}" target="_blank" rel="noreferrer">${escapeHtml(weather.source || "Open-Meteo")}</a> · ${weather.stale ? "離線快取" : weather.cached ? "快取資料" : "更新"} ${escapeHtml(weather.updatedAt)}</span><button class="weather-reload" type="button" data-action="weather-refresh">重新整理 ↻</button></div>
    ${state.weatherError ? `<div class="weather-stale-note" role="status">${escapeHtml(state.weatherError)}</div>` : ""}
    <div class="weather-details" ${state.weatherExpanded ? "" : "hidden"}><div class="hourly-heading"><strong>今日逐時天氣</strong><span>降雨機率 · 溫度</span></div><div class="hourly-scroll" tabindex="0" aria-label="今日 24 小時逐時降雨機率與溫度"><div class="hourly-list">${hourlyRain.map((chance, index) => `<div class="hour-cell"><span>${String(index).padStart(2, "0")}</span><div class="rain-track"><i style="height:${Math.max(4, chance)}%"></i></div><strong>${chance}%</strong><small>${hourlyTemperature[index] ?? currentTemperature}°</small></div>`).join("")}</div></div><div class="weather-range"><span>今日最高 <strong>${weather.high ?? currentTemperature}°</strong></span><span>今日最低 <strong>${weather.low ?? currentTemperature}°</strong></span></div></div>
  </section>`;
}

function taskRow(item, course, compact = false) {
  const deadline = dueLabel(item.dueDate, today());
  const countdown = state.data.countdowns.some((entry) => entry.sourceType === "courseItem" && entry.sourceItemId === item.id);
  return `<div class="task-row ${item.completed ? "is-complete" : ""} ${compact ? "task-row-compact" : ""}">
    <button class="check-button ${item.completed ? "checked" : ""}" data-action="toggle-item" data-id="${escapeHtml(item.id)}" type="button" aria-label="${item.completed ? "標記未完成" : "標記完成"}：${escapeHtml(item.title)}" aria-pressed="${item.completed}">${item.completed ? "✓" : ""}</button>
    <div class="task-copy"><div class="task-name-line"><strong class="task-title">${escapeHtml(item.title)}</strong><span class="type-chip type-${escapeHtml(item.type)}">${escapeHtml(taskTypeLabels[item.type] || "待辦")}</span></div><div class="task-subline">${course ? `<span>${escapeHtml(course.title)}</span><span class="sub-dot">·</span>` : ""}<span>${formatShortDate(item.dueDate)}</span><span class="deadline-tag deadline-${deadline.tone}">${item.completed ? "已完成" : escapeHtml(deadline.label)}</span></div>${item.notes ? `<p class="task-note">${escapeHtml(item.notes)}</p>` : ""}</div>
    <div class="task-actions"><button class="icon-button" data-action="edit-item" data-id="${escapeHtml(item.id)}" aria-label="編輯${escapeHtml(item.title)}" type="button">✎</button>${countdown ? `<button class="icon-button active-countdown" data-action="remove-item-countdown" data-id="${escapeHtml(item.id)}" aria-label="移出倒數" type="button">◷</button>` : `<button class="icon-button" data-action="add-item-countdown" data-id="${escapeHtml(item.id)}" aria-label="加入倒數" type="button">◷</button>`}<button class="icon-button danger-icon" data-action="delete-item" data-id="${escapeHtml(item.id)}" aria-label="刪除${escapeHtml(item.title)}" type="button">×</button></div>
  </div>`;
}

function renderWeeklyTimetable(courses, items, date) {
  const table = buildWeekTable(courses, date);
  const todayDay = dateWeekday(date);
  const now = currentTimeLabel();
  const dayHeaders = table.days.map(({ weekday, date: dayDate }) => {
    const isToday = dayDate === date;
    return `<th scope="col" data-weekday="${weekday}" class="${isToday ? "is-today" : ""}"><span>${escapeHtml(weekLabel(weekday))}</span><strong>${escapeHtml(formatShortDate(dayDate))}</strong>${isToday ? `<i>今天</i>` : ""}</th>`;
  }).join("");
  const renderPeriod = ({ period, cells }) => `<tr><th scope="row"><span>第 ${String(period).padStart(2, "0")} 節</span><small>${periodStart(period)}–${periodEnd(period)}</small></th>${cells.map(({ weekday, courses: slotCourses, skip }) => {
    if (skip) return "";
    const todayClass = weekday === todayDay ? "schedule-today" : "";
    if (!slotCourses.length) return `<td data-weekday="${weekday}" class="empty-slot ${todayClass}"><button class="slot-add" data-action="new-course" data-weekday="${weekday}" type="button" aria-label="在${weekLabel(weekday)}第 ${period} 節新增課程">＋</button></td>`;
    const rowSpan = slotCourses.length === 1 ? ` rowspan="${slotCourses[0].spanPeriods}"` : "";
    const cellClasses = [todayClass, slotCourses.length === 1 && slotCourses[0].spanPeriods > 1 ? "multi-period-cell" : ""].filter(Boolean).join(" ");
    return `<td${rowSpan} data-weekday="${weekday}" class="${cellClasses}">${slotCourses.map((course) => {
      const related = items.filter((item) => item.courseId === course.id).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
      const visibleItems = related.slice(0, 2);
      const current = weekday === todayDay && now >= course.startTime && now < course.endTime;
      const hasOverlap = courses.some((other) => other.id !== course.id && Number(other.weekday) === Number(course.weekday) && course.startTime < other.endTime && course.endTime > other.startTime);
      return `<article class="timetable-course ${weekday === todayDay ? "is-today-course" : ""} ${current ? "is-current-course" : ""} ${course.spanPeriods > 1 ? "is-multi-period" : ""} ${course.spanPeriods > 2 ? "is-long-course" : ""} ${hasOverlap ? "has-overlap" : ""}" data-weekday="${weekday}" data-start-time="${escapeHtml(course.startTime)}" data-end-time="${escapeHtml(course.endTime)}" data-span-periods="${course.spanPeriods}"><div class="timetable-course-heading"><h3>${escapeHtml(course.title)}</h3><span class="course-badges">${hasOverlap ? `<span class="overlap-badge">⚠ 時段重疊</span>` : ""}${course.spanPeriods > 1 ? `<span class="course-span-badge">連續 ${course.spanPeriods} 節</span>` : ""}</span></div><span class="current-course-status" data-current-course-status ${current ? "" : "hidden"}>上課中 · ${escapeHtml(course.startTime)}–${escapeHtml(course.endTime)} · 現在 ${escapeHtml(now)}</span><div class="timetable-course-details"><div class="timetable-course-top"><span class="timetable-time">${escapeHtml(course.startTime)}–${escapeHtml(course.endTime)}</span><button class="icon-button timetable-edit" data-action="edit-course" data-id="${escapeHtml(course.id)}" type="button" aria-label="編輯${escapeHtml(course.title)}">✎</button></div><p class="timetable-room">${escapeHtml(course.location)}</p>${course.instructor ? `<p class="timetable-instructor">${escapeHtml(course.instructor)}</p>` : ""}${visibleItems.length ? `<div class="timetable-tasks">${visibleItems.map((item) => { const status = item.completed ? { label: "已完成", tone: "muted" } : dueLabel(item.dueDate, date); return `<div class="timetable-task ${item.completed ? "is-complete" : ""}"><button class="schedule-task-toggle ${item.completed ? "checked" : ""}" data-action="toggle-item" data-id="${escapeHtml(item.id)}" type="button" aria-label="${item.completed ? "標記未完成" : "標記完成"}：${escapeHtml(item.title)}" aria-pressed="${item.completed}">${item.completed ? "✓" : ""}</button><span class="timetable-task-copy"><span>${escapeHtml(item.title)}</span><small class="deadline-${status.tone}">${escapeHtml(status.label)}</small></span></div>`; }).join("")}${related.length > 2 ? `<button class="more-course-tasks" data-route="tasks" type="button">另有 ${related.length - 2} 項，查看全部</button>` : ""}</div>` : ""}<button class="timetable-add-task" data-action="new-item" data-course-id="${escapeHtml(course.id)}" type="button">＋ 新增事項</button></div></article>`;
    }).join("")}</td>`;
  }).join("")}</tr>`;
  const rows = table.rows.map((row) => `${renderPeriod(row)}${row.period === 4 ? `<tr class="lunch-break"><th colspan="${table.weekdays.length + 1}">午休時間 <span>12:00–13:00</span></th></tr>` : ""}`).join("");
  return `<div class="mobile-day-picker" role="group" aria-label="選擇一週課表">${table.weekdays.map((day) => `<button type="button" data-action="select-schedule-day" data-weekday="${day}" class="${day === state.mobileScheduleDay ? "active" : ""}" aria-pressed="${day === state.mobileScheduleDay}">${weekLabel(day).replace("星期", "週")}</button>`).join("")}</div><div class="timetable-scroll"><table class="weekly-timetable" data-mobile-day="${state.mobileScheduleDay}"><thead><tr><th scope="col" class="period-heading">節次</th>${dayHeaders}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

function studyPlanPanel(date) {
  const plan = state.studyPlan?.date === date ? state.studyPlan.text : "";
  const buttonText = state.studyPlanLoading
    ? "正在整理課表…"
    : (plan ? "重新產生建議" : "產生今日建議");
  return `<section class="panel study-plan-card">
    <div class="section-heading"><div><span class="eyebrow">GEMINI AI</span><h2>今日讀書建議</h2></div><span class="study-plan-icon" aria-hidden="true">✦</span></div>
    ${plan ? `<p class="study-plan-copy">${escapeHtml(plan)}</p>` : `<p class="muted-copy">根據今天的課程和近期未完成事項，整理一份可執行的讀書建議。</p>`}
    ${state.studyPlanError ? `<p class="study-plan-error" role="alert">${escapeHtml(state.studyPlanError)}</p>` : ""}
    <button class="button button-secondary button-small" type="button" data-action="generate-study-plan" ${state.studyPlanLoading ? "disabled" : ""}>${buttonText}</button>
    <p class="study-plan-disclosure">課表和近期未完成事項會傳送至 Gemini 產生建議。</p>
  </section>`;
}

function countdownPreview(countdowns, date) {
  return `<section class="panel countdown-panel"><div class="section-heading"><div><span class="eyebrow">COMING UP</span><h2>重要日子</h2></div><button class="icon-button" data-action="new-countdown" aria-label="新增事件倒數" type="button">＋</button></div>${countdowns.length ? `<div class="countdown-mini-list">${countdowns.map((item) => `<div class="countdown-mini"><div class="countdown-date-badge"><span>${formatShortDate(item.eventDate).split("/")[0]}</span><strong>${formatShortDate(item.eventDate).split("/")[1]}</strong></div><div class="countdown-mini-copy"><strong>${escapeHtml(item.titleSnapshot)}</strong><span>${escapeHtml(countdownLabel(item.eventDate, date))}</span></div></div>`).join("")}</div>` : `<div class="compact-empty">還沒有加入倒數的日子。</div>`}<button class="text-button countdown-all" data-route="countdowns">查看所有倒數 <span aria-hidden="true">→</span></button></section>`;
}

function horoscopePanel(date) {
  const sign = state.data.profile.zodiacSign;
  const horoscope = getDailyHoroscope(state.horoscopeIndex, sign, date);
  let content;
  if (horoscope.status === "unconfigured") {
    content = `<p class="muted-copy">選擇星座，看看今天給你的提醒。</p><button class="text-button" data-route="settings">設定星座 <span aria-hidden="true">→</span></button>`;
  } else if (state.horoscopeLoading) {
    content = `<p class="muted-copy" role="status">正在載入今日運勢資料…</p>`;
  } else if (state.horoscopeError) {
    content = `<p class="muted-copy" role="status">${escapeHtml(state.horoscopeError)}</p><button class="text-button" type="button" data-action="retry-horoscope">重新載入 <span aria-hidden="true">↻</span></button>`;
  } else if (horoscope.status === "missing") {
    content = `<span class="zodiac-pill">${escapeHtml(sign)}</span><p class="daily-copy">${escapeHtml(date)} 尚未提供運勢資料。</p><div class="source-line">沒有其他日期的內容可供替代。</div>`;
  } else {
    content = `<span class="zodiac-pill">${escapeHtml(horoscope.sign)}</span><p class="daily-copy">${escapeHtml(horoscope.text)}</p><div class="source-line">${escapeHtml(horoscope.date)} · 示範文案：${escapeHtml(horoscope.source)} · <a href="${escapeHtml(horoscope.sourceUrl)}" target="_blank" rel="noreferrer">查看來源</a></div>`;
  }
  return `<section class="panel horoscope-card"><div class="section-heading"><div><h2>今日星座運勢</h2></div><span class="daily-icon">✧</span></div>${content}</section>`;
}

function quotePanel(date) {
  const quote = getDailyQuote(state.quoteIndex, date);
  let content;
  if (state.quoteLoading) {
    content = `<p class="muted-copy" role="status">正在載入今日佳句…</p>`;
  } else if (state.quoteError) {
    content = `<p class="muted-copy" role="status">${escapeHtml(state.quoteError)}</p><button class="text-button" type="button" data-action="retry-quote">重新載入 <span aria-hidden="true">↻</span></button>`;
  } else if (quote.status === "missing") {
    content = `<p class="muted-copy">${escapeHtml(date)} 尚未提供佳句。</p><div class="source-line">沒有其他日期的內容可供替代。</div>`;
  } else {
    content = `<blockquote tabindex="0" aria-label="今日佳句，可水平捲動閱讀">${escapeHtml(quote.text)}</blockquote><div class="quote-attribution"><span>${escapeHtml(quote.author)}</span><span>${escapeHtml(quote.work)}</span></div><div class="source-line">${escapeHtml(quote.date)} · ${escapeHtml(quote.rightsNote)} · <a href="${escapeHtml(quote.sourceUrl)}" target="_blank" rel="noreferrer">查看來源</a></div>`;
  }
  return `<section class="panel quote-card"><span class="eyebrow">今日一句 · ${escapeHtml(date)}</span>${content}</section>`;
}

function renderHome() {
  const date = today();
  const courses = [...state.data.courses];
  const currentWeekday = dateWeekday(date);
  const now = currentTimeLabel();
  const todayCourses = courses.filter((course) => Number(course.weekday) === currentWeekday);
  const todayItems = state.data.courseItems.filter((item) => item.dueDate === date);
  const todayCompleted = todayItems.filter((item) => item.completed).length;
  const todayPending = todayItems.length - todayCompleted;
  const remainingWeekCourses = courses.filter((course) => Number(course.weekday) > currentWeekday || (Number(course.weekday) === currentWeekday && course.endTime > now));
  const countdowns = [...state.data.countdowns].sort((a, b) => a.eventDate.localeCompare(b.eventDate)).slice(0, 2);
  return `<div class="page-content dashboard-content">
    <div class="welcome-row"><div class="welcome-copy"><h1>本週課表</h1><p data-home-course-summary>${escapeHtml(state.user.displayName)}，今天有 ${todayCourses.length} 堂課；今日事項 ${todayCompleted} 項已完成、${todayPending} 項未完成；本週還有 ${remainingWeekCourses.length} 堂課。</p></div><div class="welcome-meta"><div><strong>${escapeHtml(formatDate(date))}</strong><span>${escapeHtml(currentWeekLabel(date, state.data.profile))}</span></div><details class="quick-create"><summary aria-label="新增課程或事項">＋</summary><div class="quick-create-menu"><button type="button" data-action="new-course">新增課程</button><button type="button" data-action="new-item">新增事項</button></div></details></div></div>
    <div class="dashboard-grid">
      <div class="dashboard-main-column">
        <section class="panel timetable-panel"><div class="section-heading timetable-heading"><span class="schedule-clock" data-current-time>現在 ${escapeHtml(currentTimeLabel())}</span><button class="text-button" data-route="courses">課程管理 <span aria-hidden="true">→</span></button></div>
          ${renderWeeklyTimetable(courses, state.data.courseItems, date)}
          ${courses.length ? "" : `<div class="timetable-empty-note">課表還是空的，點選空格的 ＋ 就能新增課程。</div>`}
        </section>
      </div>
      <aside class="dashboard-aside">${weatherPanel()}
        ${studyPlanPanel(date)}
        ${horoscopePanel(date)}
        ${countdownPreview(countdowns, date)}
      </aside>
    </div>
    <div class="dashboard-secondary">${quotePanel(date)}</div>
    <div class="privacy-note"><span>◈</span><p>登入由 Firebase Authentication 管理；課表與設定已依帳號同步至 Firestore。</p></div>
    <div class="footer-note">DAYLINE <span>·</span> 給每個日常一點從容</div>
  </div>`;
}

function renderCourses() {
  const courses = [...state.data.courses].sort((a, b) => a.weekday - b.weekday || a.startTime.localeCompare(b.startTime));
  return `<div class="page-content"><div class="page-heading-row"><div><span class="eyebrow">WEEKLY RHYTHM</span><h1>課程管理</h1><p>整理每週固定課表，讓下一堂課一目瞭然。</p></div><button class="button button-primary" data-action="new-course"><span class="plus">＋</span>新增課程</button></div><section class="panel management-panel"><div class="list-toolbar"><div><strong>每週課程</strong><span class="toolbar-subtitle">${courses.length} 堂課</span></div><span class="weeknote">時間以 24 小時制呈現</span></div>${courses.length ? `<div class="course-table">${courses.map((course) => {
    const count = state.data.courseItems.filter((item) => item.courseId === course.id).length;
    return `<article class="course-list-row"><span class="weekday-badge">${escapeHtml(weekLabel(course.weekday).replace("星期", "週"))}</span><div class="course-list-time">${escapeHtml(course.startTime)}<span>–</span>${escapeHtml(course.endTime)}</div><div class="course-list-copy"><strong>${escapeHtml(course.title)}</strong><span>${escapeHtml(course.location)}${course.instructor ? ` <i class="sub-dot">·</i> ${escapeHtml(course.instructor)}` : ""}</span></div><span class="course-item-count">${count} 項</span><div class="row-actions"><button class="icon-button" data-action="edit-course" data-id="${escapeHtml(course.id)}" aria-label="編輯${escapeHtml(course.title)}" type="button">✎</button><button class="icon-button danger-icon" data-action="delete-course" data-id="${escapeHtml(course.id)}" aria-label="刪除${escapeHtml(course.title)}" type="button">×</button></div></article>`;
  }).join("")}</div>` : `<div class="empty-state empty-state-large"><span class="empty-icon">▦</span><h3>開始建立你的課表</h3><p>加入每週固定課程，首頁會自動整理今天的上課時間。</p><button class="button button-primary" data-action="new-course">新增第一堂課</button></div>`}</section><div class="info-banner"><span>i</span><p>新增課程請選擇開始與結束節次；系統會阻止建立與既有課程時段重疊的課程。</p></div></div>`;
}

function renderTasks() {
  const items = tasksByCourse(state.data.courseItems, state.data.courses);
  const groups = state.data.courses.slice().sort((a, b) => a.weekday - b.weekday || a.startTime.localeCompare(b.startTime)).map((course) => ({ course, items: items.filter((item) => item.courseId === course.id) })).filter((group) => group.items.length);
  return `<div class="page-content"><div class="page-heading-row"><div><span class="eyebrow">COURSEWORK</span><h1>課程事項</h1><p>作業、考試與待辦集中整理，依截止日期排列。</p></div><button class="button button-primary" data-action="new-item"><span class="plus">＋</span>新增事項</button></div><div class="task-filter-strip"><span class="filter-pill"><i class="filter-dot dot-assignment"></i>作業</span><span class="filter-pill"><i class="filter-dot dot-exam"></i>考試</span><span class="filter-pill"><i class="filter-dot dot-todo"></i>待辦</span><span class="filter-total">${items.length} 項事項 · ${items.filter((item) => !item.completed).length} 項未完成</span></div>${groups.length ? `<div class="task-groups">${groups.map(({ course, items: courseItems }) => `<section class="panel task-group"><div class="task-group-heading"><span class="class-color"></span><div><h2>${escapeHtml(course.title)}</h2><p>${escapeHtml(weekLabel(course.weekday))} · ${escapeHtml(course.location)}</p></div><button class="text-button" data-action="new-item" data-course-id="${escapeHtml(course.id)}">＋ 新增事項</button></div><div class="task-list">${courseItems.map((item) => taskRow(item, course)).join("")}</div></section>`).join("")}</div>` : `<section class="panel empty-state empty-state-large"><span class="empty-icon">✓</span><h3>${state.data.courses.length ? "還沒有課程事項" : "先新增一門課程"}</h3><p>${state.data.courses.length ? "把作業、考試或待辦加進來，就能一起追蹤截止日。" : "課程事項需要先關聯一門課程。"}</p>${state.data.courses.length ? `<button class="button button-primary" data-action="new-item">新增第一項事項</button>` : `<button class="button button-primary" data-route="courses">前往課程管理</button>`}</section>`}</div>`;
}

function renderCountdowns() {
  const countdowns = [...state.data.countdowns].sort((a, b) => a.eventDate.localeCompare(b.eventDate));
  return `<div class="page-content"><div class="page-heading-row"><div><span class="eyebrow">MILESTONES</span><h1>事件倒數</h1><p>把重要日期放在眼前，倒數也可以是前進的節奏。</p></div><button class="button button-primary" data-action="new-countdown"><span class="plus">＋</span>新增自訂事件</button></div>${countdowns.length ? `<div class="countdown-grid">${countdowns.map((item) => `<article class="panel countdown-card"><div class="countdown-card-top"><span class="countdown-source ${item.sourceType === "custom" ? "source-custom" : "source-course"}">${item.sourceType === "custom" ? "自訂事件" : "課程事項"}</span><div class="row-actions">${item.sourceType === "custom" ? `<button class="icon-button" data-action="edit-countdown" data-id="${escapeHtml(item.id)}" aria-label="編輯${escapeHtml(item.titleSnapshot)}" type="button">✎</button><button class="icon-button danger-icon" data-action="delete-countdown" data-id="${escapeHtml(item.id)}" aria-label="刪除${escapeHtml(item.titleSnapshot)}" type="button">×</button>` : `<button class="icon-button" data-action="remove-item-countdown" data-id="${escapeHtml(item.sourceItemId)}" aria-label="移出倒數" title="移出倒數" type="button">×</button>`}</div></div><div class="countdown-number">${escapeHtml(countdownLabel(item.eventDate, today()))}</div><h2>${escapeHtml(item.titleSnapshot)}</h2><div class="countdown-card-date"><span class="calendar-icon">▣</span>${escapeHtml(formatDate(item.eventDate, { year: "numeric", month: "long", day: "numeric", weekday: "long" }))}</div></article>`).join("")}</div>` : `<section class="panel empty-state empty-state-large"><span class="empty-icon">◷</span><h3>重要日子，值得記下來</h3><p>建立自訂事件，或從課程事項加入倒數。</p><button class="button button-primary" data-action="new-countdown">新增自訂事件</button></section>`}<div class="info-banner"><span>i</span><p>課程事項倒數會跟著事項名稱與截止日更新；移出倒數不會刪除原事項。</p></div></div>`;
}

function renderSettings() {
  const profile = state.data.profile;
  const weatherLocation = state.weatherLocationSelection || profile.weatherLocation || TAIWAN_CITIES[0];
  const theme = ["auto", "day", "night"].includes(profile.uiTheme) ? profile.uiTheme : "auto";
  return `<div class="page-content settings-content"><div class="page-heading-row"><div><span class="eyebrow">PREFERENCES</span><h1>設定</h1><p>管理你的個人資料、天氣城市與每日內容偏好。</p></div></div><section class="panel settings-account"><div class="settings-avatar">${escapeHtml(state.user.initials)}</div><div><span class="eyebrow">目前登入帳號</span><h2>${escapeHtml(state.user.displayName)}</h2><p>${escapeHtml(state.user.email)}</p></div><span class="auth-badge"><i></i>Google 登入</span></section><form id="settings-form" class="settings-form">
      <section class="panel settings-section"><div class="settings-section-title"><div class="settings-section-icon">◐</div><div><h2>外觀模式</h2><p>預設依當地時間自動切換：早上與白天明亮，晚上使用暗色系。</p></div></div><label class="field-block theme-select-field"><span class="field-label">顯示方式</span><select class="input" name="uiTheme"><option value="auto" ${theme === "auto" ? "selected" : ""}>依時間自動切換</option><option value="day" ${theme === "day" ? "selected" : ""}>固定日間</option><option value="night" ${theme === "night" ? "selected" : ""}>固定夜間</option></select></label></section>
      <section class="panel settings-section"><div class="settings-section-title"><div class="settings-section-icon icon-weather">☼</div><div><h2>天氣地區</h2><p>搜尋台灣縣市、行政區或鄉鎮，顯示當地今日天氣。</p></div></div><div class="field-block weather-location-field"><label class="field-label" for="weather-city">搜尋地區</label><input class="input" id="weather-city" name="city" placeholder="輸入縣市或行政區，例如：台北市大安區" value="${escapeHtml(weatherLocation.label || "")}" autocomplete="off" required aria-controls="location-suggestions" aria-autocomplete="list" /><div class="location-suggestions" id="location-suggestions" role="listbox" aria-label="地區搜尋結果" hidden></div><span class="field-hint" id="selected-location-hint">目前地區：${escapeHtml(weatherLocation.label || "尚未選擇")}</span><span class="field-hint">即時天氣由 Open-Meteo 提供，30 分鐘內優先使用快取。</span></div></section>
      <section class="panel settings-section"><div class="settings-section-title"><div class="settings-section-icon">▦</div><div><h2>學期週次</h2><p>以設定日期作為第 1 週起點，首頁會顯示目前週次。</p></div></div><div class="form-grid"><label class="field-block"><span class="field-label">第 1 週開始日期</span><input class="input" name="weekStartDate" type="date" required value="${escapeHtml(profile.weekStartDate || `${today().slice(0, 4)}-09-01`)}" /></label><label class="field-block"><span class="field-label">計算週數</span><input class="input" name="weekCount" type="number" min="1" max="53" required value="${Number(profile.weekCount) || 18}" /></label><span class="field-hint field-full">預設 9 月 1 日開始，共 18 週，涵蓋至 12 月底。</span></div></section>
      <section class="panel settings-section"><div class="settings-section-title"><div class="settings-section-icon icon-zodiac">✧</div><div><h2>星座運勢</h2><p>選填；未設定時，首頁會提供設定入口。</p></div></div><div class="field-block"><label class="field-label" for="zodiac-sign">你的星座</label><select class="input" id="zodiac-sign" name="zodiac"><option value="">略過，不設定星座</option>${ZODIAC_SIGNS.map((sign) => `<option value="${escapeHtml(sign)}" ${profile.zodiacSign === sign ? "selected" : ""}>${escapeHtml(sign)}</option>`).join("")}</select><span class="field-hint">運勢是依台灣日期顯示的示範內容。</span></div></section>
      <section class="panel settings-section settings-about"><div><span class="eyebrow">ABOUT DAYLINE</span><h2>讓日常井然有序</h2><p>帳號由 Firebase Authentication 驗證；課表、事項與個人設定會同步至你的 Firestore 帳號空間。</p></div><div class="about-stamp">d.</div></section>
      <div class="settings-actions"><button class="button button-secondary" type="button" data-action="logout">登出 Google 帳號</button><button class="button button-primary" type="submit">儲存設定 <span aria-hidden="true">→</span></button></div>
    </form></div>`;
}

function openDialog(title, content, submitLabel = "儲存") {
  lastFocusedElement = document.activeElement;
  dialogRoot.innerHTML = `<div class="dialog-backdrop"><section class="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><div class="dialog-heading"><div><span class="eyebrow">DAYLINE</span><h2 id="dialog-title">${escapeHtml(title)}</h2></div><button type="button" class="icon-button dialog-close" data-action="close-dialog" aria-label="關閉">×</button></div><form id="dialog-form" novalidate>${content}<div class="form-error" id="dialog-error" role="alert" hidden></div><div class="dialog-actions"><button class="button button-quiet" type="button" data-action="close-dialog">取消</button><button class="button button-primary" type="submit">${escapeHtml(submitLabel)} <span aria-hidden="true">→</span></button></div></form></section></div>`;
  dialogRoot.querySelector(".dialog-backdrop").addEventListener("click", (event) => { if (event.target === event.currentTarget) closeDialog(); });
  dialogRoot.querySelector("#dialog-form").addEventListener("submit", (event) => event.preventDefault());
  dialogRoot.querySelector("#dialog-form").addEventListener("input", () => dialogError(""));
  dialogRoot.querySelector(".dialog").addEventListener("keydown", (event) => {
    if (event.key !== "Tab") return;
    const focusable = [...dialogRoot.querySelectorAll("button:not([disabled]), input:not([disabled]), select:not([disabled])")];
    if (event.shiftKey && document.activeElement === focusable[0]) { event.preventDefault(); focusable.at(-1).focus(); }
    else if (!event.shiftKey && document.activeElement === focusable.at(-1)) { event.preventDefault(); focusable[0].focus(); }
  });
  dialogRoot.querySelector(".dialog-close").focus();
}

function closeDialog() {
  dialogRoot.innerHTML = "";
  lastFocusedElement?.focus?.({ preventScroll: true });
}

function dialogError(message) {
  const error = dialogRoot.querySelector("#dialog-error");
  if (!error) return;
  error.textContent = message;
  error.hidden = !message;
}

function closestPeriod(time, boundaryIndex) {
  if (!time) return 1;
  const [hours, minutes] = time.split(":").map(Number);
  const target = hours * 60 + minutes;
  return PERIODS.reduce((closest, period, index) => {
    const [periodHours, periodMinutes] = period[boundaryIndex].split(":").map(Number);
    const distance = Math.abs(periodHours * 60 + periodMinutes - target);
    return distance < closest.distance ? { period: index + 1, distance } : closest;
  }, { period: 1, distance: Infinity }).period;
}

function coursePeriodOptions(startPeriod, selectedPeriod = Number(startPeriod)) {
  const firstPeriod = Number(startPeriod);
  const lastPeriod = firstPeriod <= 4 ? 4 : PERIODS.length;
  return PERIODS.slice(firstPeriod - 1, lastPeriod).map(([, end], index) => {
    const period = firstPeriod + index;
    return `<option value="${period}" ${period === Number(selectedPeriod) ? "selected" : ""}>第 ${period} 節（${periodStart(period)}–${end}）</option>`;
  }).join("");
}

function courseForm(course = null, preferredWeekday = null) {
  const source = course || {};
  const weekday = source.weekday || preferredWeekday || todayWeekday();
  const startPeriod = source.startTime ? closestPeriod(source.startTime, 0) : 2;
  const lastPeriod = startPeriod <= 4 ? 4 : PERIODS.length;
  const endPeriod = source.endTime
    ? Math.min(lastPeriod, Math.max(startPeriod, closestPeriod(source.endTime, 1)))
    : startPeriod;
  openDialog(course ? "編輯課程" : "新增每週課程", `<div class="form-grid">
    <label class="field-block field-full"><span class="field-label">課程名稱 <b>*</b></span><input class="input" name="title" maxlength="60" required value="${escapeHtml(source.title || "")}" placeholder="例如：服務設計" /></label>
    <label class="field-block"><span class="field-label">星期 <b>*</b></span><select class="input" name="weekday" required>${[1, 2, 3, 4, 5, 6, 7].map((day) => `<option value="${day}" ${Number(weekday) === day ? "selected" : ""}>${weekLabel(day)}</option>`).join("")}</select></label>
    <label class="field-block"><span class="field-label">教室 <b>*</b></span><input class="input" name="location" maxlength="60" required value="${escapeHtml(source.location || "")}" placeholder="例如：設計大樓 302" /></label>
    <label class="field-block"><span class="field-label">開始節次 <b>*</b></span><select class="input" name="startPeriod" required>${PERIODS.map(([, end], index) => { const period = index + 1; return `<option value="${period}" ${period === startPeriod ? "selected" : ""}>第 ${period} 節（${periodStart(period)}–${end}）</option>`; }).join("")}</select></label>
    <label class="field-block"><span class="field-label">結束節次 <b>*</b></span><select class="input" name="endPeriod" required>${coursePeriodOptions(startPeriod, endPeriod)}</select></label>
    <label class="field-block field-full"><span class="field-label">授課教師 <span class="optional-label">選填</span></span><input class="input" name="instructor" maxlength="50" value="${escapeHtml(source.instructor || "")}" placeholder="教師姓名" /></label>
    <div class="field-full overlap-note" id="overlap-note" role="alert" hidden></div>
  </div>`, course ? "儲存課程" : "建立課程");
  const form = dialogRoot.querySelector("#dialog-form");
  form.dataset.kind = "course";
  if (course) form.dataset.id = course.id;
  form.addEventListener("change", (event) => {
    dialogError("");
    if (event.target.name === "startPeriod") {
      const endSelect = form.elements.endPeriod;
      const currentEnd = Number(endSelect.value);
      const newStart = Number(form.elements.startPeriod.value);
      const lastPeriod = newStart <= 4 ? 4 : PERIODS.length;
      const newEnd = Math.min(lastPeriod, Math.max(newStart, currentEnd));
      endSelect.innerHTML = coursePeriodOptions(newStart, newEnd);
    }
    updateOverlapHint();
  });
  updateOverlapHint();
}

function updateOverlapHint() {
  const form = dialogRoot.querySelector('#dialog-form[data-kind="course"]');
  if (!form) return;
  const weekday = Number(form.elements.weekday.value);
  const start = periodStart(form.elements.startPeriod.value);
  const end = periodEnd(form.elements.endPeriod.value);
  const collisions = state.data.courses.filter((course) => course.id !== form.dataset.id && Number(course.weekday) === weekday && start && end && start < course.endTime && end > course.startTime);
  const note = dialogRoot.querySelector("#overlap-note");
  if (collisions.length) {
    const isCreating = !form.dataset.id;
    note.innerHTML = `<strong>${isCreating ? "無法新增：課程時段重疊" : "時段重疊提醒"}</strong><span>${escapeHtml(weekLabel(weekday))}與以下課程重疊：</span><ul>${collisions.map((course) => `<li>${escapeHtml(course.title)} · ${escapeHtml(course.startTime)}–${escapeHtml(course.endTime)}</li>`).join("")}</ul><span>${isCreating ? "請更換星期或節次；重疊課程不會建立。" : "請確認修改後的課程時間。"}</span>`;
    note.hidden = false;
  } else note.hidden = true;
}

function itemForm(item = null, preferredCourseId = "") {
  if (!state.data.courses.length) { showToast("請先建立一門課程，再新增課程事項。", "error"); navigate("courses"); return; }
  const source = item || {};
  const selectedCourse = source.courseId || preferredCourseId || state.data.courses[0].id;
  openDialog(item ? "編輯課程事項" : "新增課程事項", `<div class="form-grid">
    <label class="field-block field-full"><span class="field-label">事項名稱 <b>*</b></span><input class="input" name="title" maxlength="80" required value="${escapeHtml(source.title || "")}" placeholder="例如：閱讀心得初稿" /></label>
    <label class="field-block"><span class="field-label">所屬課程 <b>*</b></span><select class="input" name="courseId" required>${state.data.courses.slice().sort((a, b) => a.weekday - b.weekday || a.startTime.localeCompare(b.startTime)).map((course) => `<option value="${escapeHtml(course.id)}" ${course.id === selectedCourse ? "selected" : ""}>${escapeHtml(weekLabel(course.weekday))} · ${escapeHtml(course.title)}</option>`).join("")}</select></label>
    <label class="field-block"><span class="field-label">事項類型 <b>*</b></span><select class="input" name="type" required>${Object.entries(taskTypeLabels).map(([value, label]) => `<option value="${value}" ${source.type === value ? "selected" : ""}>${label}</option>`).join("")}</select></label>
    <label class="field-block"><span class="field-label">截止日期 <b>*</b></span><input class="input" name="dueDate" type="date" required value="${escapeHtml(source.dueDate || addDays(today(), 7))}" /></label>
    <label class="field-block"><span class="field-label">完成狀態</span><select class="input" name="completed"><option value="false" ${!source.completed ? "selected" : ""}>未完成</option><option value="true" ${source.completed ? "selected" : ""}>已完成</option></select></label>
    <label class="field-block field-full"><span class="field-label">備註 <span class="optional-label">選填</span></span><textarea class="input input-textarea" name="notes" maxlength="500" placeholder="補充事項說明、準備提醒或繳交方式">${escapeHtml(source.notes || "")}</textarea></label>
  </div>`, item ? "儲存事項" : "建立事項");
  const form = dialogRoot.querySelector("#dialog-form");
  form.dataset.kind = "item";
  if (item) form.dataset.id = item.id;
}

function countdownForm(countdown = null) {
  const source = countdown || {};
  openDialog(countdown ? "編輯自訂事件" : "新增自訂事件", `<div class="form-grid"><label class="field-block field-full"><span class="field-label">事件名稱 <b>*</b></span><input class="input" name="title" maxlength="80" required value="${escapeHtml(source.titleSnapshot || "")}" placeholder="例如：期末成果發表" /></label><label class="field-block field-full"><span class="field-label">事件日期 <b>*</b></span><input class="input" name="eventDate" type="date" required value="${escapeHtml(source.eventDate || addDays(today(), 14))}" /></label><div class="field-hint field-full">過去的日期也會保留，並顯示已過天數。</div></div>`, countdown ? "儲存事件" : "建立倒數");
  const form = dialogRoot.querySelector("#dialog-form");
  form.dataset.kind = "countdown";
  if (countdown) form.dataset.id = countdown.id;
}

async function saveDialogForm(form) {
  const data = new FormData(form);
  if (!form.reportValidity()) return;
  try {
    if (form.dataset.kind === "course") {
      const startPeriod = Number(data.get("startPeriod"));
      const endPeriod = Number(data.get("endPeriod"));
      if (endPeriod < startPeriod) { dialogError("結束節次不可早於開始節次。"); return; }
      const course = { id: form.dataset.id || undefined, title: data.get("title").trim(), weekday: Number(data.get("weekday")), startTime: periodStart(startPeriod), endTime: periodEnd(endPeriod), location: data.get("location").trim(), instructor: data.get("instructor").trim() || "" };
      const collisions = state.data.courses.filter((savedCourse) => savedCourse.id !== course.id && Number(savedCourse.weekday) === course.weekday && course.startTime < savedCourse.endTime && course.endTime > savedCourse.startTime);
      if (!course.id && collisions.length) {
        updateOverlapHint();
        const names = collisions.map((savedCourse) => savedCourse.title).join("、");
        const message = `課程時段與「${names}」重疊，無法新增。請更換星期或節次。`;
        dialogError(message);
        showToast("課程時段重疊，無法新增。", "error");
        return;
      }
      await mockRepository.saveCourse(state.user.id, course);
      closeDialog(); await refreshData(); render(); showToast(form.dataset.id ? "課程已更新。" : "課程已建立。");
    } else if (form.dataset.kind === "item") {
      const item = { id: form.dataset.id || undefined, title: data.get("title").trim(), courseId: data.get("courseId"), type: data.get("type"), dueDate: data.get("dueDate"), completed: data.get("completed") === "true", notes: data.get("notes").trim() };
      if (!item.title || !item.dueDate) { dialogError("請填寫事項名稱與截止日期。"); return; }
      await mockRepository.saveItem(state.user.id, item);
      closeDialog(); await refreshData(); render(); showToast(form.dataset.id ? "課程事項已更新。" : "課程事項已建立。");
    } else if (form.dataset.kind === "countdown") {
      const countdown = { id: form.dataset.id || undefined, sourceType: "custom", sourceItemId: null, titleSnapshot: data.get("title").trim(), eventDate: data.get("eventDate") };
      if (!countdown.titleSnapshot || !countdown.eventDate) { dialogError("請填寫事件名稱與日期。"); return; }
      await mockRepository.saveCustomCountdown(state.user.id, countdown);
      closeDialog(); await refreshData(); render(); showToast(form.dataset.id ? "自訂事件已更新。" : "已加入事件倒數。");
    }
  } catch (error) { dialogError(error.message || "儲存失敗，請確認資料後重試。"); }
}

async function refreshWeather(force = false) {
  const location = state.data?.profile.weatherLocation;
  state.weatherLoading = true;
  state.weatherError = "";
  if (state.route === "home") render();
  try {
    state.weather = await getWeather(location, { force });
    state.weatherError = state.weather.stale ? "無法連線，顯示上次成功取得的天氣資料。" : "";
  } catch (error) {
    state.weatherError = error.message || "天氣資料暫時無法更新。";
  } finally {
    state.weatherLoading = false;
    if (state.route === "home") render();
  }
}

async function handleClick(event) {
  const routeButton = event.target.closest("[data-route]");
  if (routeButton) { event.preventDefault(); navigate(routeButton.dataset.route); return; }
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const { action, id } = button.dataset;
  const createMenu = button.closest(".quick-create");
  if (createMenu) { createMenu.open = false; createMenu.querySelector("summary")?.focus({ preventScroll: true }); }
  if (action === "close-dialog") { closeDialog(); return; }
  if (action === "logout") {
    button.disabled = true;
    signOutFirebase().catch((cause) => showToast(cause.message || "登出失敗，請重試。", "error")).finally(() => { button.disabled = false; });
    return;
  }
  if (action === "retry-horoscope") {
    state.horoscopeLoading = true;
    state.horoscopeError = "";
    render();
    try {
      state.horoscopeIndex = await loadDailyHoroscopeIndex();
    } catch {
      state.horoscopeError = "運勢資料暫時無法載入，請確認網路後重試。";
    } finally {
      state.horoscopeLoading = false;
      if (state.route === "home") render();
    }
    return;
  }
  if (action === "retry-quote") {
    state.quoteLoading = true;
    state.quoteError = "";
    render();
    try {
      state.quoteIndex = await loadDailyQuoteIndex();
    } catch {
      state.quoteError = "佳句資料暫時無法載入，請確認網路後重試。";
    } finally {
      state.quoteLoading = false;
      if (state.route === "home") render();
    }
    return;
  }
  if (action === "toggle-theme") {
    const nextTheme = state.data.profile.uiTheme === "night" ? "day" : "night";
    button.disabled = true;
    try {
      await mockRepository.saveProfile(state.user.id, { uiTheme: nextTheme });
      await refreshData();
      render();
      showToast(nextTheme === "night" ? "已切換至夜間模式。" : "已切換至日間模式。");
    } finally {
      button.disabled = false;
    }
    return;
  }
  if (action === "select-weather-location") {
    const location = state.locationSearchResults[Number(button.dataset.index)];
    if (!location) return;
    state.weatherLocationSelection = location;
    const input = viewRoot.querySelector("#weather-city");
    const hint = viewRoot.querySelector("#selected-location-hint");
    const suggestions = viewRoot.querySelector("#location-suggestions");
    if (input) input.value = location.label;
    if (hint) hint.textContent = `已選擇：${location.label}`;
    if (suggestions) suggestions.hidden = true;
    return;
  }
  if (action === "new-course") { courseForm(null, button.dataset.weekday ? Number(button.dataset.weekday) : null); return; }
  if (action === "select-schedule-day") { state.mobileScheduleDay = Number(button.dataset.weekday); render(); return; }
  if (action === "edit-course") { courseForm(state.data.courses.find((course) => course.id === id)); return; }
  if (action === "delete-course") {
    const course = state.data.courses.find((item) => item.id === id);
    if (!course) return;
    const count = state.data.courseItems.filter((item) => item.courseId === id).length;
    const relatedCountdowns = state.data.countdowns.filter((item) => item.sourceType === "courseItem" && state.data.courseItems.some((task) => task.courseId === id && task.id === item.sourceItemId)).length;
    if (window.confirm(`確定刪除「${course.title}」？\n同時會刪除 ${count} 項課程事項及 ${relatedCountdowns} 項相關倒數。`)) {
      await mockRepository.deleteCourse(state.user.id, id); await refreshData(); render(); showToast("課程及其相關資料已刪除。");
    }
    return;
  }
  if (action === "new-item") { itemForm(null, button.dataset.courseId || ""); return; }
  if (action === "edit-item") { itemForm(state.data.courseItems.find((item) => item.id === id)); return; }
  if (action === "toggle-item") {
    const completed = await mockRepository.toggleItem(state.user.id, id); await refreshData(); render(); showToast(completed ? "已標記完成。" : "已標記未完成。"); return;
  }
  if (action === "delete-item") {
    const item = state.data.courseItems.find((record) => record.id === id);
    if (item && window.confirm(`確定刪除「${item.title}」？如果有相關倒數，也會一起移除。`)) { await mockRepository.deleteItem(state.user.id, id); await refreshData(); render(); showToast("課程事項已刪除。"); }
    return;
  }
  if (action === "add-item-countdown") {
    if (await mockRepository.addItemCountdown(state.user.id, id)) showToast("已加入事件倒數。");
    else showToast("這項事項已在倒數清單中。", "error");
    await refreshData(); render(); return;
  }
  if (action === "remove-item-countdown") { await mockRepository.removeItemCountdown(state.user.id, id); await refreshData(); render(); showToast("已移出倒數，課程事項仍保留。"); return; }
  if (action === "new-countdown") { countdownForm(); return; }
  if (action === "edit-countdown") { countdownForm(state.data.countdowns.find((item) => item.id === id)); return; }
  if (action === "delete-countdown") {
    const item = state.data.countdowns.find((record) => record.id === id);
    if (item && window.confirm(`確定刪除自訂事件「${item.titleSnapshot}」？`)) { await mockRepository.deleteCustomCountdown(state.user.id, id); await refreshData(); render(); showToast("自訂事件已刪除。"); }
    return;
  }
  if (action === "weather-refresh") { refreshWeather(true); return; }
  if (action === "weather-toggle") { state.weatherExpanded = !state.weatherExpanded; render(); return; }
  if (action === "generate-study-plan") {
    state.studyPlanLoading = true;
    state.studyPlanError = "";
    render();
    try {
      const date = today();
      const todayWeekday = dateWeekday(date);
      const courseTitles = new Map(state.data.courses.map((course) => [course.id, course.title]));
      const courses = state.data.courses
        .filter((course) => course.weekday === todayWeekday)
        .sort((left, right) => left.startTime.localeCompare(right.startTime))
        .map(({ title, startTime, endTime, location, instructor }) => ({ title, startTime, endTime, location, instructor }));
      const upcomingItems = state.data.courseItems
        .filter((item) => !item.completed && item.dueDate >= date && item.dueDate <= addDays(date, 6))
        .sort((left, right) => left.dueDate.localeCompare(right.dueDate))
        .slice(0, 40)
        .map(({ title, type, dueDate, courseId }) => ({
          title,
          type: taskTypeLabels[type] || type,
          dueDate,
          courseTitle: courseTitles.get(courseId) || "未命名課程",
        }));
      const plan = await generateDailyStudyPlan({ date, courses, upcomingItems });
      state.studyPlan = { date: plan.date, text: plan.text };
    } catch (cause) {
      state.studyPlanError = cause.message || "暫時無法產生讀書建議，請稍後再試。";
    } finally {
      state.studyPlanLoading = false;
      if (state.route === "home") render();
    }
    return;
  }
}

appShell.addEventListener("click", (event) => {
  handleClick(event).catch((cause) => showToast(cause.message || "雲端資料操作失敗，請重試。", "error"));
});
document.querySelector("#side-nav").addEventListener("click", (event) => {
  const button = event.target.closest("[data-route]");
  if (!button) return;
  event.preventDefault();
  event.stopPropagation();
  navigate(button.dataset.route);
});
dialogRoot.addEventListener("click", (event) => {
  handleClick(event).catch((cause) => showToast(cause.message || "雲端資料操作失敗，請重試。", "error"));
});
window.setInterval(() => {
  const now = currentTimeLabel();
  const weekday = String(todayWeekday());
  const clock = document.querySelector("[data-current-time]");
  if (clock) clock.textContent = `現在 ${now}`;
  document.querySelectorAll(".timetable-course[data-weekday]").forEach((card) => {
    const active = card.dataset.weekday === weekday && now >= card.dataset.startTime && now < card.dataset.endTime;
    card.classList.toggle("is-current-course", active);
    const status = card.querySelector("[data-current-course-status]");
    if (status) {
      status.hidden = !active;
      status.textContent = `上課中 · ${card.dataset.startTime}–${card.dataset.endTime} · 現在 ${now}`;
    }
  });
  const summary = document.querySelector("[data-home-course-summary]");
  if (summary && state.data && state.user) {
    const date = today();
    const currentWeekday = dateWeekday(date);
    const courses = state.data.courses;
    const todayCourses = courses.filter((course) => Number(course.weekday) === currentWeekday).length;
    const dueToday = state.data.courseItems.filter((item) => item.dueDate === date);
    const completedToday = dueToday.filter((item) => item.completed).length;
    const pendingToday = dueToday.length - completedToday;
    const remainingWeek = courses.filter((course) => Number(course.weekday) > currentWeekday || (Number(course.weekday) === currentWeekday && course.endTime > now)).length;
    summary.textContent = `${state.user.displayName}，今天有 ${todayCourses} 堂課；今日事項 ${completedToday} 項已完成、${pendingToday} 項未完成；本週還有 ${remainingWeek} 堂課。`;
  }
  applyAppearance();
}, 60_000);
viewRoot.addEventListener("input", (event) => {
  if (event.target.id !== "weather-city") return;
  state.weatherLocationSelection = null;
  const suggestions = viewRoot.querySelector("#location-suggestions");
  const hint = viewRoot.querySelector("#selected-location-hint");
  const query = event.target.value.trim();
  clearTimeout(locationSearchTimer);
  locationSearchController?.abort();
  if (hint) hint.textContent = "輸入並從搜尋結果選取地區。";
  if (!suggestions) return;
  if ([...query].length < 2) {
    suggestions.hidden = true;
    state.locationSearchResults = [];
    return;
  }
  suggestions.hidden = false;
  suggestions.innerHTML = `<div class="location-search-status">正在搜尋台灣地區…</div>`;
  locationSearchTimer = setTimeout(async () => {
    const controller = new AbortController();
    locationSearchController = controller;
    try {
      const results = await searchTaiwanLocations(query, controller.signal);
      if (controller.signal.aborted || viewRoot.querySelector("#weather-city") !== event.target) return;
      const exactCities = TAIWAN_CITIES.filter((item) => item.label.includes(query));
      const merged = [...results, ...exactCities].filter((item, index, all) => all.findIndex((candidate) => candidate.label === item.label) === index).slice(0, 10);
      state.locationSearchResults = merged;
      suggestions.innerHTML = merged.length
        ? merged.map((item, index) => `<button type="button" class="location-option" role="option" aria-selected="false" data-action="select-weather-location" data-index="${index}"><strong>${escapeHtml(item.label)}</strong><span>${escapeHtml([item.admin1, item.admin2].filter(Boolean).join(" · ") || "台灣")}</span></button>`).join("")
        : `<div class="location-search-status">找不到符合的地區，請試試其他縣市或行政區名稱。</div>`;
    } catch (cause) {
      if (cause.name === "AbortError") return;
      suggestions.innerHTML = `<div class="location-search-status">地區搜尋暫時無法使用，請稍後再試。</div>`;
    }
  }, 260);
});
viewRoot.addEventListener("submit", async (event) => {
  if (event.target.id !== "settings-form") return;
  event.preventDefault();
  const data = new FormData(event.target);
  const enteredLocation = data.get("city").trim();
  const city = state.weatherLocationSelection || (state.data.profile.weatherLocation?.label === enteredLocation ? state.data.profile.weatherLocation : null);
  if (!city || city.label !== enteredLocation) {
    showToast("請搜尋並從清單選擇一個台灣地區。", "error");
    document.querySelector("#weather-city")?.focus();
    return;
  }
  try {
    const weatherLocation = { label: city.label, latitude: city.latitude, longitude: city.longitude };
    await mockRepository.saveProfile(state.user.id, { weatherLocation, uiTheme: data.get("uiTheme") || "auto", zodiacSign: data.get("zodiac") || null, weekStartDate: data.get("weekStartDate"), weekCount: Number(data.get("weekCount")), timeZone: "Asia/Taipei" });
    await refreshData();
    showToast("個人設定已儲存。");
    navigate("home");
    refreshWeather();
  } catch (cause) {
    showToast(cause.message || "雲端儲存失敗，請重試。", "error");
  }
});

dialogRoot.addEventListener("submit", (event) => {
  if (event.target.id === "dialog-form") saveDialogForm(event.target).catch((cause) => {
    dialogError(cause.message || "雲端儲存失敗，請重試。");
  });
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && dialogRoot.querySelector(".dialog")) closeDialog();
});

if (!isFirebaseConfigured) {
  document.querySelector("#auth-note").textContent = "請先填入 js/firebase-config.js 的 Firebase Web app 設定，再啟用 Google 登入。";
}
loginView.hidden = false;
subscribeToAuth((user) => {
  if (user) startSession(user).catch((cause) => {
    clearSession();
    showLoginError(cause.message || "無法載入 Firestore 資料，請確認 Firebase 專案設定。");
  });
  else clearSession();
}).catch((cause) => {
  clearSession();
  showLoginError(cause.message || "無法連線 Firebase Authentication，請檢查網路與專案設定。");
});

