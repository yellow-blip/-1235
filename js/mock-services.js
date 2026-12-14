import { addDays, currentTimeLabel, taipeiDate } from "./date-utils.js";

export const TAIWAN_CITIES = [
  { label: "台北市", latitude: 25.033, longitude: 121.5654 },
  { label: "新北市", latitude: 25.0169, longitude: 121.4628 },
  { label: "桃園市", latitude: 24.9936, longitude: 121.301 },
  { label: "新竹市", latitude: 24.8138, longitude: 120.9675 },
  { label: "台中市", latitude: 24.1477, longitude: 120.6736 },
  { label: "嘉義市", latitude: 23.4801, longitude: 120.4491 },
  { label: "台南市", latitude: 22.9999, longitude: 120.2269 },
  { label: "高雄市", latitude: 22.6273, longitude: 120.3014 },
  { label: "宜蘭縣", latitude: 24.7021, longitude: 121.7378 },
  { label: "花蓮縣", latitude: 23.9872, longitude: 121.6015 },
  { label: "台東縣", latitude: 22.7972, longitude: 121.171 },
];

export async function searchTaiwanLocations(query, signal) {
  const name = String(query || "").trim();
  if (name.length < 2) return [];
  const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
  url.search = new URLSearchParams({
    name,
    count: "10",
    language: "zh",
    countryCode: "TW",
    format: "json",
  });
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("地區搜尋暫時無法使用，請稍後再試。");
  const data = await response.json();
  return (data.results || []).map((result) => {
    const parts = [...new Set([result.name, result.admin3, result.admin2, result.admin1].filter(Boolean))];
    return {
      label: parts.join(" · "),
      latitude: result.latitude,
      longitude: result.longitude,
      countryCode: result.country_code,
      admin1: result.admin1 || "",
      admin2: result.admin2 || "",
      admin3: result.admin3 || "",
    };
  }).filter((location) => location.label);
}

export const ZODIAC_SIGNS = ["牡羊座", "金牛座", "雙子座", "巨蟹座", "獅子座", "處女座", "天秤座", "天蠍座", "射手座", "摩羯座", "水瓶座", "雙魚座"];

const WEATHER_CACHE_TTL = 30 * 60 * 1000;
const WEATHER_CACHE_PREFIX = "dayline.weather.open-meteo.v1.";

function weatherCodeDetails(code) {
  if (code === 0) return { condition: "晴朗", kind: "clear", icon: "☀️" };
  if ([1, 2].includes(code)) return { condition: "多雲時晴", kind: "cloudy", icon: "🌤️" };
  if (code === 3) return { condition: "陰天", kind: "cloudy", icon: "☁️" };
  if ([45, 48].includes(code)) return { condition: "有霧", kind: "foggy", icon: "🌫️" };
  if ([51, 53, 55, 56, 57].includes(code)) return { condition: "毛毛雨", kind: "rainy", icon: "🌦️" };
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return { condition: "下雨", kind: "rainy", icon: "🌧️" };
  if ([71, 73, 75, 77, 85, 86].includes(code)) return { condition: "降雪", kind: "snowy", icon: "🌨️" };
  if ([95, 96, 99].includes(code)) return { condition: "雷雨", kind: "stormy", icon: "⛈️" };
  return { condition: "天氣多變", kind: "cloudy", icon: "☁️" };
}

function readWeatherCache(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "null");
    return value && value.weather && Number.isFinite(value.savedAt) ? value : null;
  } catch { return null; }
}

function writeWeatherCache(key, weather, savedAt) {
  try { localStorage.setItem(key, JSON.stringify({ weather, savedAt })); } catch { /* Cache is optional when browser storage is unavailable. */ }
}

export async function getWeather(location, { now = new Date(), force = false, signal } = {}) {
  if (!location) throw new Error("請先在設定中選擇天氣城市。");
  const cacheKey = `${WEATHER_CACHE_PREFIX}${Number(location.latitude).toFixed(3)}_${Number(location.longitude).toFixed(3)}`;
  const cached = readWeatherCache(cacheKey);
  if (!force && cached && Date.now() - cached.savedAt < WEATHER_CACHE_TTL) return { ...cached.weather, cached: true };

  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.search = new URLSearchParams({
    latitude: String(location.latitude), longitude: String(location.longitude),
    current: "temperature_2m,apparent_temperature,is_day,precipitation,weather_code,cloud_cover,wind_speed_10m",
    hourly: "temperature_2m,precipitation_probability,weather_code",
    daily: "temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code",
    timezone: "Asia/Taipei", forecast_days: "1",
  });
  try {
    const response = await fetch(url, { signal: signal || AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error(`天氣服務回應 ${response.status}`);
    const data = await response.json();
    const current = data.current;
    const daily = data.daily;
    const hourly = data.hourly;
    if (!current || !daily || !hourly || !Array.isArray(hourly.time)) throw new Error("天氣服務沒有回傳完整預報資料。");
    const date = taipeiDate(now);
    const todayHours = hourly.time.map((time, index) => ({ time, index })).filter(({ time }) => time.startsWith(date));
    const details = weatherCodeDetails(Number(current.weather_code));
    const currentDetails = weatherCodeDetails(Number(hourly.weather_code?.[todayHours.find(({ time }) => Number(time.slice(11, 13)) === Number(current.time?.slice(11, 13)))?.index] ?? current.weather_code));
    const currentHour = Number(current.time?.slice(11, 13) ?? currentTimeLabel(now).slice(0, 2));
    const advice = Number(hourly.precipitation_probability?.[todayHours.find(({ time }) => Number(time.slice(11, 13)) === currentHour)?.index] ?? 0) >= 40
      ? "降雨機率偏高，出門記得帶雨具。"
      : Number(current.apparent_temperature ?? current.temperature_2m) >= 28
        ? "體感偏熱，記得補充水分並做好防曬。"
        : Number(current.apparent_temperature ?? current.temperature_2m) <= 16
          ? "氣溫偏低，外出可加件外套。"
          : "目前沒有特別的穿著或雨具提醒。";
    const weather = {
      location: location.label,
      currentTemperature: Math.round(Number(current.temperature_2m)),
      feelsLike: Math.round(Number(current.apparent_temperature ?? current.temperature_2m)),
      condition: currentDetails.condition,
      kind: currentDetails.kind,
      icon: currentDetails.icon,
      high: Math.round(Number(daily.temperature_2m_max?.[0])),
      low: Math.round(Number(daily.temperature_2m_min?.[0])),
      hourlyRain: todayHours.map(({ index }) => Math.round(Number(hourly.precipitation_probability?.[index] ?? 0))),
      hourlyTemperature: todayHours.map(({ index }) => Math.round(Number(hourly.temperature_2m?.[index] ?? current.temperature_2m))),
      hourlyWeather: todayHours.map(({ index }) => weatherCodeDetails(Number(hourly.weather_code?.[index])).condition),
      dailyRain: Math.round(Number(daily.precipitation_probability_max?.[0] ?? 0)),
      updatedAt: `${date} ${currentTimeLabel(now)}`,
      source: "Open-Meteo",
      sourceUrl: "https://open-meteo.com/",
      advice,
      cached: false,
      stale: false,
      weatherCode: Number(current.weather_code),
    };
    // Normalize current condition through the same mapping used for the background.
    weather.condition = details.condition;
    weather.kind = details.kind;
    weather.icon = details.icon;
    writeWeatherCache(cacheKey, weather, Date.now());
    return weather;
  } catch (error) {
    if (cached) return { ...cached.weather, cached: true, stale: true };
    throw new Error(error?.name === "TimeoutError" ? "天氣服務逾時，請稍後重試。" : "目前無法取得天氣資料，請確認網路後重試。");
  }
}

let dailyHoroscopeIndexPromise;

export function loadDailyHoroscopeIndex() {
  if (!dailyHoroscopeIndexPromise) {
    dailyHoroscopeIndexPromise = fetch(new URL("../data/horoscope-by-date.json", import.meta.url))
      .then((response) => {
        if (!response.ok) throw new Error(`運勢資料載入失敗（HTTP ${response.status}）。`);
        return response.json();
      })
      .then((index) => {
        if (index?.version !== 1 || index?._meta?.timezone !== "Asia/Taipei" || typeof index?._meta?.source !== "string" || typeof index?._meta?.sourceUrl !== "string") {
          throw new Error("運勢資料格式不正確。");
        }
        const sourceUrl = new URL(index._meta.sourceUrl);
        if (sourceUrl.protocol !== "https:") throw new Error("運勢資料來源網址必須使用 HTTPS。");
        for (const [date, signs] of Object.entries(index)) {
          if (date === "version" || date === "_meta") continue;
          if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !signs || typeof signs !== "object") throw new Error("運勢資料包含無效日期。");
          if (ZODIAC_SIGNS.some((sign) => typeof signs[sign] !== "string" || !signs[sign].trim())) {
            throw new Error(`${date} 的十二星座資料不完整。`);
          }
        }
        return index;
      })
      .catch((error) => {
        dailyHoroscopeIndexPromise = null;
        throw error;
      });
  }
  return dailyHoroscopeIndexPromise;
}

export function getDailyHoroscope(index, sign, date = taipeiDate()) {
  if (!sign) return { status: "unconfigured", date };
  const text = index?.[date]?.[sign];
  if (typeof text !== "string" || !text.trim()) return { status: "missing", date, sign };
  return {
    status: "available",
    date,
    sign,
    text,
    source: index._meta.source,
    sourceUrl: index._meta.sourceUrl,
  };
}

let dailyQuoteIndexPromise;

export function loadDailyQuoteIndex() {
  if (!dailyQuoteIndexPromise) {
    dailyQuoteIndexPromise = fetch(new URL("../data/daily-quotes-by-date.json", import.meta.url))
      .then((response) => {
        if (!response.ok) throw new Error(`佳句資料載入失敗（HTTP ${response.status}）。`);
        return response.json();
      })
      .then((index) => {
        if (index?.version !== 1 || index?._meta?.timezone !== "Asia/Taipei" || typeof index?._meta?.rightsBasis !== "string") {
          throw new Error("佳句資料格式不正確。");
        }
        for (const [date, quote] of Object.entries(index)) {
          if (date === "version" || date === "_meta") continue;
          if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !quote || quote.date !== date) throw new Error("佳句資料包含無效日期。");
          if (["text", "author", "work", "sourceUrl", "rightsNote"].some((field) => typeof quote[field] !== "string" || !quote[field].trim())) {
            throw new Error(`${date} 的佳句來源資料不完整。`);
          }
          if (new URL(quote.sourceUrl).protocol !== "https:") throw new Error(`${date} 的佳句來源網址必須使用 HTTPS。`);
        }
        return index;
      })
      .catch((error) => {
        dailyQuoteIndexPromise = null;
        throw error;
      });
  }
  return dailyQuoteIndexPromise;
}

export function getDailyQuote(index, date = taipeiDate()) {
  const quote = index?.[date];
  if (!quote) return { status: "missing", date };
  return { status: "available", ...quote };
}
