// Turns the weekly hours in settings.js into real dates and times, and reserves them.
import { CALENDARS, BOOKING_RULES, BUSINESS } from './settings.js';
import { sql } from './db.js';

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const TZ = BUSINESS.timezone;

const partsFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
});
const localParts = (d) => Object.fromEntries(partsFmt.formatToParts(d).map((p) => [p.type, p.value]));
export const localDate = (d) => { const p = localParts(d); return `${p.year}-${p.month}-${p.day}`; };

/** '2027-01-05' + '16:00' in the business time zone -> the exact moment (handles daylight saving). */
export function toInstant(date, time) {
  const wanted = Date.parse(`${date}T${time}:00Z`);
  let t = wanted;
  for (let i = 0; i < 2; i++) {
    const p = localParts(new Date(t));
    t += wanted - Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`);
  }
  return new Date(t);
}

export const formatDate = (d) => new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).format(d);
export const formatTime = (d) => new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }).format(d);
const formatEnd = (d) => new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(d);
export const formatRange = (start, minutes) => `${formatTime(start)} to ${formatEnd(new Date(+start + minutes * 60000))}`;

const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s);

/** Every start time on a date, with `open: false` for ones that are too soon or too far out. */
function daySlots(calendarId, date, now = new Date()) {
  const cal = CALENDARS[calendarId];
  if (!cal || !isDate(date) || cal.daysOff.includes(date)) return [];
  const times = cal.weekly[DAYS[new Date(`${date}T12:00:00Z`).getUTCDay()]] || [];
  const first = +now + BOOKING_RULES.minHoursAhead * 3600e3;
  const last = +now + BOOKING_RULES.maxDaysAhead * 86400e3;
  return times.map((t) => toInstant(date, t)).map((start) => ({ start, open: +start >= first && +start <= last }));
}

/** Is this exact moment a real, bookable start time? */
export function findSlot(calendarId, iso) {
  const at = new Date(iso);
  if (typeof iso !== 'string' || Number.isNaN(+at)) return null;
  const hit = daySlots(calendarId, localDate(at)).find((s) => +s.start === +at);
  return hit && hit.open ? hit.start : null;
}

/** A month of days and times for the calendar: { '2027-01-05': [{ start, label, open }] } */
export async function monthAvailability(calendarId, month) {
  const [y, m] = month.split('-').map(Number);
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const days = {};
  for (let d = 1; d <= count; d++) {
    const date = `${month}-${String(d).padStart(2, '0')}`;
    const list = daySlots(calendarId, date);
    if (list.length) days[date] = list;
  }
  const all = Object.values(days).flat();
  if (!all.length) return {};
  const from = all[0].start, to = all[all.length - 1].start;
  const rows = await sql`select starts_at, count(*)::int as n from slots
    where calendar = ${calendarId} and starts_at between ${from.toISOString()} and ${to.toISOString()}
      and (hold_until is null or hold_until > now()) group by starts_at`;
  const taken = new Map(rows.map((r) => [+new Date(r.starts_at), r.n]));
  const spots = CALENDARS[calendarId].spots;
  return Object.fromEntries(Object.entries(days).map(([date, list]) => [date, list.map((s) => ({
    start: s.start.toISOString(), label: formatTime(s.start), open: s.open && (taken.get(+s.start) || 0) < spots,
  }))]));
}

/**
 * Take one seat for an order. The database only lets one order own a seat, so when two people
 * tap the same time at the same moment exactly one of them gets it.
 * holdMinutes: how long to keep it while they pay. null = booked for good.
 */
export async function takeSeat(calendarId, start, orderId, holdMinutes) {
  const spots = CALENDARS[calendarId].spots;
  for (let seat = 1; seat <= spots; seat++) {
    const rows = await sql`insert into slots (calendar, starts_at, seat, order_id, hold_until)
      values (${calendarId}, ${start.toISOString()}, ${seat}, ${orderId}, now() + ${holdMinutes}::int * interval '1 minute')
      on conflict (calendar, starts_at, seat) do update
        set order_id = excluded.order_id, hold_until = excluded.hold_until
        where slots.hold_until is not null and slots.hold_until <= now()
      returning seat`;
    if (rows.length) return true;
  }
  return false;
}

export const releaseSeat = (orderId) => sql`delete from slots where order_id = ${orderId} and hold_until is not null`;
