const test = require("node:test");
const assert = require("node:assert");
const { planAutoSlots, addDays, computeDayUpdatesFor } = require("./autoSlots");

const week = Array.from({ length: 7 }, (_, i) => ({ enabled: i < 5, start: 9, end: 12, lunchEnabled: false }));
const mk = (db) => async (p) => db[p] ?? null;

test("addDays", () => assert.strictEqual(addDays("2026-11-30", 1), "2026-12-01"));

test("порожній робочий день заповнюється, вихідний — ні", async () => {
  const { all, marks } = await planAutoSlots({ settings: { weekSchedule: week, slotGenDays: 6 }, bookingsData: {}, today: "2026-11-02", read: mk({}) });
  assert.strictEqual(all["timeslots/2026-11-02/slot0900/available"], true);
  assert.ok(all["timeslots/2026-11-02/slot1100/time"]);
  assert.ok(!Object.keys(all).some((k) => k.includes("2026-11-07"))); // субота
  assert.ok(marks["autoSlotsDone/2026-11-02"]);
});

test("день зі слотами, заведеними вручну, не чіпається", async () => {
  const db = { "timeslots/2026-11-02": { slot1000: { time: "10:00", available: true } } };
  const { all } = await planAutoSlots({ settings: { weekSchedule: week, slotGenDays: 1 }, bookingsData: {}, today: "2026-11-02", read: mk(db) });
  assert.ok(!Object.keys(all).some((k) => k.includes("2026-11-02")));
});

test("позначений день не відновлює видалені вручну слоти", async () => {
  const day = "2026-11-02";
  const first = await planAutoSlots({ settings: { weekSchedule: week, slotGenDays: 0 }, bookingsData: {}, today: day, read: mk({}) });
  const db = { [`autoSlotsDone/${day}`]: first.marks[`autoSlotsDone/${day}`], [`timeslots/${day}`]: { slot0900: { time: "09:00", available: true } } };
  const again = await planAutoSlots({ settings: { weekSchedule: week, slotGenDays: 1 }, bookingsData: {}, today: day, read: mk(db) });
  assert.ok(!Object.keys(again.all).some((k) => k.includes("2026-11-02")));
});

test("запис поза сіткою не перебудовує день і не повертає видалений слот", async () => {
  const day = "2026-11-02";
  const first = await planAutoSlots({ settings: { weekSchedule: week, slotGenDays: 0 }, bookingsData: {}, today: day, read: mk({}) });
  // стара мітка з часом запису (12:30) — як її писала попередня версія
  const db = { [`autoSlotsDone/${day}`]: first.marks[`autoSlotsDone/${day}`] + ",12:30", [`timeslots/${day}`]: { slot1000: { time: "10:00", available: true } } };
  const bk = { u: { b: { date: day, time: "12:30", durMin: 30, status: "confirmed" } } };
  const again = await planAutoSlots({ settings: { weekSchedule: week, slotGenDays: 0 }, bookingsData: bk, today: day, read: mk(db) });
  assert.ok(!Object.keys(again.all).some((k) => k.includes(day)));
});

test("запис блокує слот", () => {
  const r = computeDayUpdatesFor({ weekSchedule: week }, [{ date: "2026-11-02", startMin: 600, durMin: 60 }], "2026-11-02", {});
  assert.strictEqual(r.updates["timeslots/2026-11-02/slot1000/available"], false);
});

test("force відкриває вихідний за шаблоном, overrides має пріоритет", () => {
  const off = [...week]; off[0] = { enabled: false };
  assert.strictEqual(computeDayUpdatesFor({ weekSchedule: off }, [], "2026-11-02", {}), null);
  assert.ok(computeDayUpdatesFor({ weekSchedule: off }, [], "2026-11-02", {}, { force: true }));
  const ov = [{ date: "2026-11-02", type: "closed" }];
  assert.strictEqual(computeDayUpdatesFor({ weekSchedule: week }, [], "2026-11-02", {}, { overrides: ov }), null);
});

test("free/blocked рахуються, буфер після уроку блокує слот", () => {
  const r = computeDayUpdatesFor({ weekSchedule: week, snapMin: 30 }, [{ date: "2026-11-02", startMin: 600, durMin: 60, bufferMin: 60 }], "2026-11-02", {});
  assert.strictEqual(r.updates["timeslots/2026-11-02/slot1100/available"], false);
  assert.ok(r.free > 0 && r.blocked > 0);
});

const DAY = "2026-11-02";
const plan = async (settings, db = {}, bookingsData = {}) => {
  const r = await planAutoSlots({ settings: { slotGenDays: 1, ...settings }, bookingsData, today: DAY, read: mk(db) });
  return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).filter(([p]) => p.includes(DAY)))])); // лише перший день
};
const sched = (o) => ({ weekSchedule: Array.from({ length: 7 }, () => ({ enabled: true, start: 9, end: 12, lunchEnabled: false, ...o })) });
const free = (...t) => Object.fromEntries(t.map((x) => [`slot${x.replace(":", "")}`, { time: x, available: true }]));

test("початок о 09:10 і обід о 11:10 — цілі хвилини; останній урок не довший за робочий день", async () => {
  const { marks } = await plan(sched({ start: 9 + 10 / 60, end: 14.5, lunchEnabled: true, lunchStart: 11 + 10 / 60, lunchEnd: 12 + 10 / 60 }));
  assert.strictEqual(marks[`autoSlotsDone/${DAY}`], "09:10,10:10,12:10,13:10");
});

test("урок о 10:15 займає годину сітки 11:00; крок перетягування не впливає", async () => {
  const { all } = await plan({ ...sched(), snapMin: 60 }, {}, { u: { b: { date: DAY, time: "10:15", durationHours: 1, status: "confirmed" } } });
  assert.strictEqual(all[`timeslots/${DAY}/slot1100/available`], false);
  assert.strictEqual(all[`timeslots/${DAY}/slot0900/available`], true);
});

test("графік скоротили — зайве прибрали, видалене вручну не повернулось; продовжили — день перебудовано", async () => {
  const db = { [`autoSlotsDone/${DAY}`]: "09:00,10:00,11:00", [`timeslots/${DAY}`]: free("09:00", "11:00") };
  const less = await plan(sched({ end: 11 }), db);
  assert.deepStrictEqual([Object.keys(less.all), less.removals, less.marks], [[], { [`timeslots/${DAY}/slot1100`]: null }, { [`autoSlotsDone/${DAY}`]: "09:00,10:00" }]);
  assert.strictEqual((await plan(sched({ end: 13 }), db)).all[`timeslots/${DAY}/slot1200/available`], true);
});

test("урок, записаний раніше відкриття дня, не заважає автовідкриттю", async () => {
  const db = { [`timeslots/${DAY}`]: { slot1000: { time: "10:00", available: false, bookingStart: true, bookedBy: "u" }, slot1030: { time: "10:30", available: false, phantom: true } } };
  const { all } = await plan(sched(), db, { u: { b: { date: DAY, time: "10:00", durationHours: 1, status: "confirmed" } } });
  assert.strictEqual(all[`timeslots/${DAY}/slot0900/available`], true);
  assert.strictEqual(all[`timeslots/${DAY}/slot1000/available`], false);
});

test("перенесений на дату обід не відкриває вихідний", () => {
  const settings = { weekSchedule: sched().weekSchedule.map((w) => ({ ...w, enabled: false })), dateOverrides: [{ date: DAY, type: "lunch", lunchStart: 13, lunchEnd: 14 }] };
  assert.strictEqual(computeDayUpdatesFor(settings, [], DAY, {}), null);
});
