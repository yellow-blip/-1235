import { addDays, dateWeekday } from "./date-utils.js";

export const PERIODS = [
  ["08:00", "08:50"], ["09:00", "09:50"], ["10:00", "10:50"], ["11:00", "11:50"],
  ["13:00", "13:50"], ["14:00", "14:50"], ["15:00", "15:50"], ["16:00", "16:50"],
  ["17:00", "17:50"], ["18:00", "18:50"],
];

export function periodStart(period) { return PERIODS[Number(period) - 1]?.[0] || ""; }
export function periodEnd(period) { return PERIODS[Number(period) - 1]?.[1] || ""; }

function periodIndexForTime(time, isEnd = false) {
  const compareTime = (left, right) => left.localeCompare(right);
  const exact = PERIODS.findIndex((range) => range[isEnd ? 1 : 0] === time);
  if (exact >= 0) return exact;
  const matching = PERIODS.findIndex(([start, end]) => compareTime(time, start) >= 0 && compareTime(time, end) <= 0);
  if (matching >= 0) return matching;
  if (isEnd) {
    const prior = PERIODS.findLastIndex(([, end]) => compareTime(time, end) >= 0);
    return Math.max(0, prior);
  }
  const next = PERIODS.findIndex(([start]) => compareTime(start, time) >= 0);
  return next < 0 ? PERIODS.length - 1 : next;
}

export function periodForStart(time) { return periodIndexForTime(time) + 1; }
export function periodForEnd(time) { return periodIndexForTime(time, true) + 1; }

/** Build the seven weekly columns and ten ordered schedule slots for the home timetable. */
export function buildWeekTable(courses, referenceDate) {
  const weekday = dateWeekday(referenceDate);
  const monday = addDays(referenceDate, 1 - weekday);
  const weekdays = [1, 2, 3, 4, 5, 6, 7];
  const days = weekdays.map((day) => ({ weekday: day, date: addDays(monday, day - 1) }));
  const sortedCourses = new Map(weekdays.map((day) => [day,
    courses.filter((course) => Number(course.weekday) === day).sort((a, b) => a.startTime.localeCompare(b.startTime)),
  ]));
  const overlaps = new Set();
  for (const dayCourses of sortedCourses.values()) {
    for (let left = 0; left < dayCourses.length; left += 1) {
      for (let right = left + 1; right < dayCourses.length; right += 1) {
        const first = dayCourses[left];
        const second = dayCourses[right];
        if (first.startTime < second.endTime && second.startTime < first.endTime) {
          overlaps.add(first.id);
          overlaps.add(second.id);
        }
      }
    }
  }
  const occupiedUntil = new Map(weekdays.map((day) => [day, 0]));
  const rows = Array.from({ length: PERIODS.length }, (_, index) => ({
    period: index + 1,
    cells: weekdays.map((day) => {
      const orderedCourses = sortedCourses.get(day);
      if (index < occupiedUntil.get(day)) return { weekday: day, courses: [], skip: true };
      const coursesInSlot = orderedCourses.filter((course) => periodIndexForTime(course.startTime) === index);
      const courseSpans = coursesInSlot.map((course) => {
        const naturalLast = periodIndexForTime(course.endTime, true);
        const nextClassPeriod = orderedCourses
          .map((nextCourse) => periodIndexForTime(nextCourse.startTime))
          .filter((nextPeriod) => nextPeriod > index)
          .sort((a, b) => a - b)[0];
        const beforeNextClass = nextClassPeriod === undefined ? naturalLast : Math.min(naturalLast, nextClassPeriod - 1);
        const beforeLunch = index < 4 && beforeNextClass >= 4 ? 3 : beforeNextClass;
        return { ...course, spanPeriods: overlaps.has(course.id) ? 1 : Math.max(1, beforeLunch - index + 1) };
      });
      if (courseSpans.length === 1 && !overlaps.has(courseSpans[0].id)) occupiedUntil.set(day, index + courseSpans[0].spanPeriods);
      return { weekday: day, courses: courseSpans, skip: false };
    }),
  }));
  return { monday, friday: addDays(monday, 4), weekdays, days, rows };
}
