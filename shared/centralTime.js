/**
 * Central Time helpers for scheduling. The clinic is in Arkansas, which
 * observes Central Time with daylight saving (CST in winter, CDT in summer),
 * so all schedule entry and display uses the America/Chicago time zone.
 * Times are stored in UTC; these helpers convert between a Central "wall
 * clock" date/time and UTC, and do calendar arithmetic on date keys
 * ("YYYY-MM-DD").
 */

export const CLINIC_TIME_ZONE = 'America/Chicago'

const partsFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: CLINIC_TIME_ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  weekday: 'short',
})

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const pad = (value) => String(value).padStart(2, '0')

/**
 * Returns the Central Time wall-clock parts of an instant.
 *
 * @param {Date|string|number} instant The instant.
 * @returns {{year: number, month: number, day: number, hour: number, minute: number, weekday: number, dateKey: string, time: string}} The parts.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function centralParts(instant) {
  const values = {}
  for (const part of partsFormatter.formatToParts(new Date(instant))) values[part.type] = part.value
  const year = Number(values.year)
  const month = Number(values.month)
  const day = Number(values.day)
  const hour = Number(values.hour)
  const minute = Number(values.minute)
  return {
    year, month, day, hour, minute,
    weekday: WEEKDAYS.indexOf(values.weekday),
    dateKey: `${year}-${pad(month)}-${pad(day)}`,
    time: `${pad(hour)}:${pad(minute)}`,
  }
}

function offsetMinutes(utcMs) {
  const parts = centralParts(utcMs)
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute)
  return Math.round((asUtc - Math.floor(utcMs / 60000) * 60000) / 60000)
}

/**
 * Converts a Central Time date and time to a UTC instant. Times skipped by the
 * spring-forward change resolve to the nearest valid time.
 *
 * @param {string} dateKey The date, "YYYY-MM-DD".
 * @param {string} time The time, "HH:MM" (24-hour).
 * @returns {Date|null} The instant, or null for invalid input.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function centralToUtc(dateKey, time) {
  const date = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey ?? '')
  const clock = /^(\d{2}):(\d{2})$/.exec(time ?? '')
  if (!date || !clock) return null
  const [year, month, day] = date.slice(1).map(Number)
  const [hour, minute] = clock.slice(1).map(Number)
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null

  const guess = Date.UTC(year, month - 1, day, hour, minute)
  const check = new Date(guess)
  if (check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null

  let result = guess - offsetMinutes(guess) * 60000
  const corrected = guess - offsetMinutes(result) * 60000
  if (corrected !== result) result = corrected
  return new Date(result)
}

/**
 * Formats an instant in Central Time, with the CST/CDT abbreviation.
 *
 * @param {Date|string|number} instant The instant.
 * @param {Intl.DateTimeFormatOptions} [options] Extra format options.
 * @returns {string} The formatted time, e.g. "Tue, Dec 9, 2026, 9:00 AM CST".
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function formatCentral(instant, options = { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) {
  return new Intl.DateTimeFormat('en-US', { timeZone: CLINIC_TIME_ZONE, timeZoneName: 'short', ...options }).format(new Date(instant))
}

/**
 * Returns today's date key in Central Time.
 *
 * @param {number} [nowMs] The current time, for tests.
 * @returns {string} "YYYY-MM-DD".
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function centralToday(nowMs = Date.now()) {
  return centralParts(nowMs).dateKey
}

/**
 * Adds days to a date key.
 *
 * @param {string} dateKey "YYYY-MM-DD".
 * @param {number} days Days to add (may be negative).
 * @returns {string} The new date key.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function addDays(dateKey, days) {
  const [year, month, day] = dateKey.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day + days))
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`
}

/**
 * Adds months to a date key, clamping to the month's last day.
 *
 * @param {string} dateKey "YYYY-MM-DD".
 * @param {number} months Months to add (may be negative).
 * @returns {string} The new date key.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function addMonths(dateKey, months) {
  const [year, month, day] = dateKey.split('-').map(Number)
  const first = new Date(Date.UTC(year, month - 1 + months, 1))
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
  return `${first.getUTCFullYear()}-${pad(first.getUTCMonth() + 1)}-${pad(Math.min(day, lastDay))}`
}

/**
 * Returns the weekday (0 = Sunday) of a date key.
 *
 * @param {string} dateKey "YYYY-MM-DD".
 * @returns {number} The weekday.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function weekdayOf(dateKey) {
  const [year, month, day] = dateKey.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay()
}

/**
 * Returns the Sunday that starts the week containing a date key.
 *
 * @param {string} dateKey "YYYY-MM-DD".
 * @returns {string} The week's first day.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function startOfWeek(dateKey) {
  return addDays(dateKey, -weekdayOf(dateKey))
}

/**
 * Formats a date key for headings, e.g. "Tuesday, December 9, 2026".
 *
 * @param {string} dateKey "YYYY-MM-DD".
 * @param {Intl.DateTimeFormatOptions} [options] Format options.
 * @returns {string} The formatted date.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function formatDateKey(dateKey, options = { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }) {
  const [year, month, day] = dateKey.split('-').map(Number)
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }).format(new Date(Date.UTC(year, month - 1, day)))
}

/**
 * Formats a "HH:MM" time as "9:00 AM".
 *
 * @param {string} time "HH:MM".
 * @returns {string} The 12-hour time.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function formatClock(time) {
  const [hour, minute] = time.split(':').map(Number)
  return `${hour % 12 || 12}:${pad(minute)} ${hour < 12 ? 'AM' : 'PM'}`
}

/**
 * Returns the first and last date keys a calendar view shows.
 *
 * @param {'month'|'week'|'day'} view The view.
 * @param {string} anchor The anchor date key.
 * @returns {{first: string, last: string}} The visible range.
 * @author Lee Charles
 * @since 20261203
 * @company Lazy Software
 */
export function calendarRange(view, anchor) {
  if (view === 'day') return { first: anchor, last: anchor }
  if (view === 'week') {
    const first = startOfWeek(anchor)
    return { first, last: addDays(first, 6) }
  }
  const first = startOfWeek(`${anchor.slice(0, 7)}-01`)
  return { first, last: addDays(first, 41) }
}
