import assert from "node:assert/strict";
import { after, test } from "node:test";
import { taipeiDate, dueLabel } from "../js/date-utils.js";
import { getWeather } from "../js/mock-services.js";
import { buildWeekTable } from "../js/timetable-utils.js";

const originalFetch = globalThis.fetch;
const originalStorage = globalThis.localStorage;
const storage = new Map();
globalThis.localStorage = {
  getItem: (key) => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, String(value)),
  removeItem: (key) => storage.delete(key),
};
after(() => {
  globalThis.fetch = originalFetch;
  if (originalStorage === undefined) delete globalThis.localStorage;
  else globalThis.localStorage = originalStorage;
});

function forecastFixture() {
  const date = taipeiDate();
  const times = Array.from({ length: 24 }, (_, hour) => `${date}T${String(hour).padStart(2, "0")}:00`);
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Taipei", hour: "2-digit", hour12: false }).format(new Date()));
  return {
    current: { time: times[hour], temperature_2m: 24, apparent_temperature: 25, is_day: 1, precipitation: 0.4, weather_code: 61, cloud_cover: 90, wind_speed_10m: 12 },
    hourly: { time: times, temperature_2m: Array(24).fill(24), precipitation_probability: Array(24).fill(65), weather_code: Array(24).fill(61) },
    daily: { temperature_2m_max: [27], temperature_2m_min: [20], precipitation_probability_max: [80], weather_code: [61] },
  };
}

test("Open-Meteo forecast normalization, source, advice, and hourly arrays", async () => {
  storage.clear();
  globalThis.fetch = async (url) => {
    assert.match(String(url), /^https:\/\/api\.open-meteo\.com\/v1\/forecast/);
    return { ok: true, json: async () => forecastFixture() };
  };
  const weather = await getWeather({ label: "台北市", latitude: 25.033, longitude: 121.5654 }, { force: true });
  assert.equal(weather.condition, "下雨");
  assert.equal(weather.kind, "rainy");
  assert.equal(weather.source, "Open-Meteo");
  assert.equal(weather.high, 27);
  assert.equal(weather.low, 20);
  assert.equal(weather.hourlyRain.length, 24);
  assert.match(weather.advice, /雨具/);
});

test("30 minute cache avoids a second request and failed refresh can use stale cache", async () => {
  storage.clear();
  let requests = 0;
  globalThis.fetch = async () => {
    requests += 1;
    return { ok: true, json: async () => forecastFixture() };
  };
  const location = { label: "台中市", latitude: 24.1477, longitude: 120.6736 };
  await getWeather(location);
  const cached = await getWeather(location);
  assert.equal(requests, 1);
  assert.equal(cached.cached, true);

  globalThis.fetch = async () => { throw new Error("offline"); };
  const stale = await getWeather(location, { force: true });
  assert.equal(stale.stale, true);
  assert.equal(stale.condition, "下雨");
});

test("week timetable includes weekend dates and preserves custom course times", () => {
  const courses = [
    { id: "wed", title: "週三測試課", weekday: 3, startTime: "09:00", endTime: "10:00", location: "R1" },
    { id: "sat", title: "週六測試課", weekday: 6, startTime: "13:00", endTime: "15:00", location: "R2" },
  ];
  const table = buildWeekTable(courses, "2026-12-13");
  assert.deepEqual(table.weekdays, [1, 2, 3, 4, 5, 6, 7]);
  const weekdayCell = table.rows.flatMap((row) => row.cells).find((cell) => cell.weekday === 3 && cell.courses.some((course) => course.id === "wed"));
  const weekendCell = table.rows.flatMap((row) => row.cells).find((cell) => cell.weekday === 6 && cell.courses.some((course) => course.id === "sat"));
  assert.ok(weekdayCell);
  assert.ok(weekendCell);
  assert.equal(weekdayCell.courses[0].startTime, "09:00");
  assert.equal(weekdayCell.courses[0].endTime, "10:00");
});

test("overlapping courses remain visible instead of being hidden by a row span", () => {
  const courses = [
    { id: "long", title: "連堂", weekday: 3, startTime: "09:00", endTime: "10:30", location: "R1" },
    { id: "overlap", title: "重疊課", weekday: 3, startTime: "10:00", endTime: "11:00", location: "R2" },
  ];
  const table = buildWeekTable(courses, "2026-12-13");
  const visible = table.rows.flatMap((row) => row.cells).flatMap((cell) => cell.courses).map((course) => course.id);
  assert.ok(visible.includes("long"));
  assert.ok(visible.includes("overlap"));
  assert.equal(table.rows.flatMap((row) => row.cells).flatMap((cell) => cell.courses).find((course) => course.id === "long").spanPeriods, 1);
});

test("deadline labels distinguish today, tomorrow, and overdue items", () => {
  assert.equal(dueLabel("2026-12-13", "2026-12-13").label, "今天到期");
  assert.equal(dueLabel("2026-12-14", "2026-12-13").label, "明天到期");
  assert.equal(dueLabel("2026-12-11", "2026-12-13").label, "逾期 2 天");
});
