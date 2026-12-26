const test = require("node:test");
const assert = require("node:assert");
const { diffBooking, addEntry } = require("./bookingLog");

const NOW = 1e12;
const B = { date: "2026-12-28", time: "10:00", durationHours: 1, price: 600, status: "confirmed", createdAt: 1 };

test("різниця: лише змінені поля", () => {
  assert.deepStrictEqual(diffBooking(B, { ...B, time: "12:00", durationHours: 2, price: 1200 }, NOW),
    { from: { when: "2026-12-28 10:00", hours: 1, price: 600 }, to: { when: "2026-12-28 12:00", hours: 2, price: 1200 } });
  assert.deepStrictEqual(diffBooking(B, { ...B, debtAmount: 300 }, NOW), { from: { debt: 0 }, to: { debt: 300 } });
  assert.deepStrictEqual(diffBooking({ ...B, debtAmount: 300 }, B, NOW), { from: { debt: 300 }, to: { debt: 0 } });
  assert.strictEqual(diffBooking(B, { ...B, tag: "x", durMin: 60, price: "600" }, NOW), null);
});

test("різниця: скасування, створення й правки сервера не потрапляють", () => {
  assert.strictEqual(diffBooking(null, B, NOW), null);
  assert.strictEqual(diffBooking(B, null, NOW), null);
  assert.strictEqual(diffBooking(B, { ...B, status: "cancelled", price: 0 }, NOW), null);
  assert.strictEqual(diffBooking(B, { ...B, price: 700, priceCorrectedAt: 5 }, NOW), null);
  assert.strictEqual(diffBooking({ ...B, createdAt: NOW }, { ...B, createdAt: NOW, price: 700, debtAmount: 5 }, NOW + 1000), null);
});

test("злиття: до хвилини — один рядок, повтор події й повернення назад не показуються", () => {
  const w = (a, b) => ({ from: { when: a }, to: { when: b } });
  let l = addEntry(null, "e1", 1000, w("A", "B"));
  l = addEntry(l, "e2", 20000, w("B", "C"));
  assert.deepStrictEqual(l.e1.from, { when: "A" }); assert.deepStrictEqual(l.e1.to, { when: "C" });
  assert.deepStrictEqual(addEntry(l, "e2", 20000, w("B", "C")), l);
  l = addEntry(l, "e3", 30000, w("C", "A"));
  assert.deepStrictEqual(l.e1.to, {}); assert.strictEqual(l.e1.ts, 30000);
  l = addEntry(l, "e4", 200000, w("A", "D"));
  assert.deepStrictEqual(Object.keys(l), ["e1", "e4"]);
  const late = addEntry(addEntry(null, "b", 2000, w("B", "C")), "a", 1000, w("A", "B"));
  assert.deepStrictEqual([late.b.from.when, late.b.to.when], ["A", "C"]);
});

test("зберігаємо не більше 20 останніх змін", () => {
  let l = null;
  for (let i = 0; i < 25; i++) l = addEntry(l, `e${i}`, i * 100000, { from: { hours: i }, to: { hours: i + 1 } });
  assert.strictEqual(Object.keys(l).length, 20); assert.ok(l.e24); assert.ok(!l.e4);
});
