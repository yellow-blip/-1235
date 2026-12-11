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

export async function getMockWeather(location, now = new Date()) {
  await new Promise((resolve) => setTimeout(resolve, 280));
  if (!location) throw new Error("請先在設定中選擇天氣城市。");
  const date = taipeiDate(now);
  const dateSeed = date.replace(/\D/g, "").split("").reduce((sum, digit) => sum + Number(digit), 0);
  const seed = [...location.label].reduce((sum, char) => sum + char.charCodeAt(0), dateSeed);
  const currentTemperature = 21 + (seed % 9);
  const hourlyRain = Array.from({ length: 24 }, (_, hour) => {
    const wave = Math.abs(Math.sin((hour + seed % 7) * 0.58));
    return Math.round(wave * (seed % 3 === 0 ? 58 : 38));
  });
  const currentHour = Number(currentTimeLabel(now).slice(0, 2));
  const condition = hourlyRain[currentHour] >= 48 ? "短暫陣雨" : ["多雲時晴", "晴時多雲", "陰時多雲"][seed % 3];
  return {
    location: location.label,
    currentTemperature,
    condition,
    high: currentTemperature + 4,
    low: currentTemperature - 5,
    hourlyRain,
    hourlyTemperature: hourlyRain.map((_, hour) => Math.round(currentTemperature + Math.sin((hour - 14) * Math.PI / 12) * 3)),
    updatedAt: `${date} ${currentTimeLabel(now)}`,
    source: "模擬天氣資料 · Open-Meteo 欄位示意",
  };
}

const horoscopeCopy = [
  "今天適合把心思放回手邊的小事。穩穩完成一件事，就已經向前走了一步。",
  "留一點空白給意外的好消息。新的想法，可能從一次輕鬆的對話裡冒出來。",
  "需要做決定時，先確認什麼對你最重要。理清順序，答案會慢慢清楚。",
  "今天的節奏不必和別人一樣。照顧好自己的步調，反而能走得更遠。",
];
export function getDailyHoroscope(sign, date = taipeiDate()) {
  if (!sign) return null;
  const index = ([...`${sign}${date}`].reduce((sum, char) => sum + char.charCodeAt(0), 0)) % horoscopeCopy.length;
  return { date, sign, text: horoscopeCopy[index], source: "Dayline 示範運勢資料" };
}

const demoQuotes = [
  { text: "慢一點也沒關係，重要的是知道自己正往哪裡去。", author: "Dayline 編輯部" },
  { text: "Small steps still move you forward.", author: "Dayline" },
  { text: "把注意力放在能做的事上，下一步自然會出現。", author: "Dayline 編輯部" },
  { text: "Let the day unfold, one thoughtful choice at a time.", author: "Dayline" },
  { text: "不必一次抵達，持續出發也算一種方向。", author: "Dayline 編輯部" },
  { text: "Make room for what matters, and begin where you are.", author: "Dayline" },
  { text: "留心正在發生的事，答案常藏在眼前。", author: "Dayline 編輯部" },
];
export function getDailyQuote(date = taipeiDate()) {
  const index = Number(date.slice(-2)) % demoQuotes.length;
  const quote = demoQuotes[index];
  return { date, ...quote, work: "每日練習", sourceUrl: "—", rightsNote: "Dayline 原創示範句 · Original sample quote" };
}
