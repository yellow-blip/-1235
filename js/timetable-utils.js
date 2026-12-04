import { addDays, dateWeekday } from "./date-utils.js";

/** Build the five weekday columns and ten ordered schedule slots for the home timetable. */
export function buildWeekTable(courses, referenceDate) {
  const weekday = dateWeekday(referenceDate);
  const monday = addDays(referenceDate, 1 - weekday);
  const weekdays = [1, 2, 3, 4, 5];
  const days = weekdays.map((day) => ({ weekday: day, date: addDays(monday, day - 1) }));
  const sortedCourses = new Map(weekdays.map((day) => [day,
    courses.filter((course) => Number(course.weekday) === day).sort((a, b) => a.startTime.localeCompare(b.startTime)),
  ]));
  const rows = Array.from({ length: 10 }, (_, index) => ({
    period: index + 1,
    cells: weekdays.map((day) => {
      const orderedCourses = sortedCourses.get(day);
      const coursesInSlot = index === 9 ? orderedCourses.slice(index) : orderedCourses.slice(index, index + 1);
      return { weekday: day, courses: coursesInSlot };
    }),
  }));
  return { monday, friday: addDays(monday, 4), weekdays, days, rows };
}
