// Критичні сценарії бронювання на рівні слотів: створення, скасування, перенесення.
// Мета правил: після скасування/перенесення день виглядає РІВНО так, як до запису.
const test = require("node:test");
const assert = require("node:assert");
const { blockRangeUpdates, restoreRangeUpdates } = require("./slotRules");

const P = "timeslots/2026-12-07/";
// Застосовує multi-path update до копії дня (як RTDB update(): null видаляє)
function apply(day, upd) {
  const d = structuredClone(day);
  for (const [path, v] of Object.entries(upd)) {
    const [id, field] = path.slice(P.length).split("/");
    if (!field) { if (v === null) delete d[id]; else d[id] = v; continue; }
    if (v === null) { if (d[id]) { delete d[id][field]; if (!Object.keys(d[id]).length) delete d[id]; } continue; }
    d[id] = { ...(d[id] || {}), [field]: v };
  }
  return d;
}
// Нормалізує день для порівняння: лише значущі поля
const norm = (d) => Object.fromEntries(Object.entries(d).sort().map(([k, v]) => [k, { available: v.available, time: v.time, ...(v.durMin ? { durMin: v.durMin } : {}) }]));
const grid = () => ({
  slot0900: { time: "09:00", available: true },
  slot1000: { time: "10:00", available: true, durMin: 60 },
  slot1100: { time: "11:00", available: true },
  slot1200: { time: "12:00", available: true },
});
const book = (day, start, dur) => apply(day, blockRangeUpdates(day, P, start, dur, { bookingStart: true }));
const cancel = (day, start, dur) => apply(day, restoreRangeUpdates(day, P, start, dur));
// Перенесення — так само, як buildRescheduleSlotUpdates у index.js
const move = (day, from, to, dur) => apply(day, {
  ...blockRangeUpdates(day, P, to, dur, { bookingStart: true }),
  ...restoreRangeUpdates(day, P, from, dur, { skipRange: { start: to, end: to + dur } }),
});

test("створення: слоти діапазону зайняті, проміжні :30 — phantom", () => {
  const d = book(grid(), 600, 120);
  assert.strictEqual(d.slot1000.available, false);
  assert.strictEqual(d.slot1030.phantom, true);
  assert.strictEqual(d.slot1100.available, false);
  assert.strictEqual(d.slot1000.bookingStart, true);
  assert.strictEqual(d.slot0900.available, true);
});

test("скасування повертає день рівно до стану до запису (phantom прибрано, durMin збережено)", () => {
  const before = grid();
  const after = cancel(book(before, 600, 120), 600, 120);
  assert.deepStrictEqual(norm(after), norm(before));
  assert.ok(!after.slot1030);
  assert.strictEqual(after.slot1000.durMin, 60);
});

test("повторне скасування нешкідливе (ідемпотентність клієнт + сервер)", () => {
  const booked = book(grid(), 600, 120);
  const once = cancel(booked, 600, 120);
  const twice = cancel(once, 600, 120);
  assert.deepStrictEqual(norm(twice), norm(once));
});

test("скасування не воскрешає вручну видалені слоти", () => {
  const booked = book(grid(), 600, 120);
  delete booked.slot1100; // адмін прибрав слот під час запису
  const after = cancel(booked, 600, 120);
  assert.ok(!after.slot1100);
});

test("перенесення в інший час того ж дня: старе місце вільне, нове зайняте", () => {
  const before = grid();
  const after = move(book(before, 540, 60), 540, 660, 60);
  assert.strictEqual(after.slot0900.available, true);
  assert.strictEqual(after.slot1100.available, false);
  assert.strictEqual(after.slot1100.bookingStart, true);
});

test("перенесення з перекриттям (9:00→9:30, 2 год) не звільняє спільні позиції", () => {
  const after = move(book(grid(), 540, 120), 540, 570, 120);
  assert.strictEqual(after.slot0900.available, true);   // звільнено
  for (const id of ["slot0930", "slot1000", "slot1030", "slot1100"]) assert.strictEqual(after[id].available, false, id);
});

test("перенесення туди й назад (відміна ↩) повертає день як після першого запису", () => {
  const booked = book(grid(), 540, 60);
  const back = move(move(booked, 540, 660, 60), 660, 540, 60);
  assert.deepStrictEqual(norm(back), norm(booked));
});
