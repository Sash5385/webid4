import test from "node:test";
import assert from "node:assert/strict";
import { isClosedDay, dayWindow, dayEndMin, buildBusyByDate, overlapsBusy, dayHasFreeWindow } from "../src/availability.js";

// 2030-01-07 — понеділок (dow 0), 2030-01-12 — субота (dow 5)
const MON = "2030-01-07", SAT = "2030-01-12";
const base = { workStart: 9, workEnd: 18, lunchEnabled: true, lunchStart: 12, lunchEnd: 13, weekends: [5, 6] };

test("вихідні з weekends закриті, будні — ні", () => {
  assert.equal(isClosedDay(base, SAT), true);
  assert.equal(isClosedDay(base, MON), false);
});
test("розклад дня з годинами відкриває вихідний; enabled:false закриває будній", () => {
  assert.equal(isClosedDay({ ...base, weekSchedule: [, , , , , { start: 10, end: 14 }] }, SAT), false);
  assert.equal(isClosedDay({ ...base, weekSchedule: [{ enabled: false }] }, MON), true);
});
test("override важливіший за розклад", () => {
  assert.equal(isClosedDay({ ...base, dateOverrides: [{ date: MON, type: "closed" }] }, MON), true);
  assert.equal(isClosedDay({ ...base, dateOverrides: [{ date: SAT, type: "open", start: 10, end: 12 }] }, SAT), false);
});
test("dayWindow: override → розклад дня → глобальні", () => {
  assert.deepEqual(dayWindow(base, MON), { st: 540, en: 1080, lOn: true, ls: 720, le: 780 });
  const s = { ...base, weekSchedule: [{ start: 8, end: 15, lunchEnabled: false }] };
  assert.deepEqual(dayWindow(s, MON), { st: 480, en: 900, lOn: false, ls: 720, le: 780 });
  const o = { ...s, dateOverrides: [{ date: MON, start: 10.5, end: 13, lunchEnabled: true, lunchStart: 11, lunchEnd: 11.5 }] };
  assert.deepEqual(dayWindow(o, MON), { st: 630, en: 780, lOn: true, ls: 660, le: 690 });
});
test("dayEndMin: у закритий день — глобальний кінець", () => {
  assert.equal(dayEndMin(base, SAT), 1080);
  assert.equal(dayEndMin({ ...base, weekSchedule: [{ end: 15 }] }, MON), 900);
});
test("buildBusyByDate: скасовані та vip-слоти ігноруються, adminBlocked додається", () => {
  const bookings = [
    { date: MON, startMin: 600, durMin: 60 },
    { date: MON, startMin: 700, durMin: 60, status: "cancelled" },
    { date: MON, startMin: 800, durMin: 60, type: "vip-slot" },
    { day: 2, startMin: 540, durMin: 30 },
    { date: MON, startMin: null, durMin: 60 },
  ];
  const blocked = { [MON]: { "15:00": { adminBlocked: true, durMin: 120 }, "16:00": { available: true }, "xx": { adminBlocked: true } } };
  const m = buildBusyByDate(bookings, blocked, x => "D" + x.day);
  assert.deepEqual(m[MON].map(x => x.startMin), [600, 900]);
  assert.equal(m[MON][1].durMin, 120);
  assert.equal(m.D2.length, 1);
});
test("overlapsBusy: межі інтервалів", () => {
  const m = { [MON]: [{ startMin: 600, durMin: 60 }] };
  assert.equal(overlapsBusy(m, MON, 540, 60), false); // впритул до
  assert.equal(overlapsBusy(m, MON, 540, 61), true);
  assert.equal(overlapsBusy(m, MON, 660, 60), false); // впритул після
  assert.equal(overlapsBusy(m, MON, 659, 30), true);
});
const free = (o) => dayHasFreeWindow({ settings: base, byDate: {}, ds: MON, minDur: 60, step: 30, ...o });
test("dayHasFreeWindow: порожній день вільний; обід і кінець дня враховано", () => {
  assert.equal(free({}), true);
  assert.equal(free({ settings: { ...base, workStart: 12, workEnd: 13 } }), false); // лише обід
  assert.equal(free({ minDur: 600 }), false); // довша за день
});
test("dayHasFreeWindow: повністю зайнятий день і ручне блокування", () => {
  const full = { [MON]: [{ startMin: 540, durMin: 540 }] };
  assert.equal(free({ byDate: full }), false);
  const blocked = buildBusyByDate([], { [MON]: { "09:00": { adminBlocked: true, durMin: 540 } } });
  assert.equal(free({ byDate: blocked }), false);
});
test("dayHasFreeWindow: сьогодні — минулий час не рахується", () => {
  assert.equal(free({ isToday: true, nowMin: 17 * 60 + 1 }), false);
  assert.equal(free({ isToday: true, nowMin: 16 * 60 }), true);
});
test("dayHasFreeWindow: графік дня коротший за глобальний", () => {
  const s = { ...base, weekSchedule: [{ start: 9, end: 10 }] };
  assert.equal(free({ settings: s, minDur: 60 }), true);
  assert.equal(free({ settings: s, minDur: 90 }), false);
});
