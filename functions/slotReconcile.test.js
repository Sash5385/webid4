// Автозвірка слотів: дія лише на розбіжності, що трималась два прогони поспіль.
const test = require("node:test");
const assert = require("node:assert");
const { planSlotReconcile } = require("./slotReconcile");

const D = "2026-12-08";
const TODAY = "2026-12-07";

test("сирітський зайнятий слот: 1-й прогін — лише кандидат, 2-й — слот знову вільний", () => {
  const ts = { [D]: { slot1000: { available: false, time: "10:00" } } };
  const r1 = planSlotReconcile(ts, {}, TODAY, {});
  assert.deepStrictEqual(r1.updates, {});
  assert.strictEqual(r1.candidates[`${D}/slot1000`], "free");
  const r2 = planSlotReconcile(ts, {}, TODAY, r1.candidates);
  // справжній слот сітки знову відкриваємо, а не стираємо з розкладу
  assert.deepStrictEqual(r2.updates, { [`timeslots/${D}/slot1000/available`]: true });
  assert.strictEqual(r2.freed, 1);
  // phantom (створений лише під запис) — видаляємо
  const ph = { [D]: { slot1030: { available: false, time: "10:30", phantom: true } } };
  assert.deepStrictEqual(planSlotReconcile(ph, {}, TODAY, { [`${D}/slot1030`]: "free" }).updates, { [`timeslots/${D}/slot1030`]: null });
});

test("слот, на який запис заходить з середини, лишається зайнятим", () => {
  const ts = { [D]: { slot1400: { available: false, time: "14:00" } } };
  const bk = { u1: { b1: { date: D, startMin: 14 * 60 + 15, durMin: 60, status: "confirmed" } } };
  assert.ok(!planSlotReconcile(ts, bk, TODAY, { [`${D}/slot1400`]: "free" }).updates[`timeslots/${D}/slot1400/available`]);
});

test("зайнятий слот під активним записом (time+durationHours) не чіпаємо", () => {
  const ts = { [D]: { slot1000: { available: false }, slot1030: { available: false } } };
  const bk = { u1: { b1: { date: D, time: "10:00", durationHours: 1, status: "confirmed" } } };
  const r = planSlotReconcile(ts, bk, TODAY, { [`${D}/slot1000`]: "free", [`${D}/slot1030`]: "free" });
  assert.deepStrictEqual(r.updates, {});
  assert.deepStrictEqual(r.candidates, {});
});

test("навмисні стани і резерв черги не видаляємо", () => {
  const ts = { [D]: {
    slot0900: { available: false, adminBlocked: true },
    slot1000: { available: false, vipOnly: true },
    slot1100: { available: false, surcharge: 100 },
    slot1200: { available: false, reservedFor: "u2" },
  } };
  const r = planSlotReconcile(ts, {}, TODAY, {});
  assert.deepStrictEqual(r.candidates, {});
});

test("минулі дати не чіпаємо", () => {
  const ts = { "2026-12-01": { slot1000: { available: false } } };
  const r = planSlotReconcile(ts, {}, TODAY, { "2026-12-01/slot1000": "free" });
  assert.deepStrictEqual(r.updates, {});
});

test("запис без позначки зайнятості: 2-й прогін блокує з phantom і bookedBy", () => {
  const ts = { [D]: { slot1000: { available: true, time: "10:00" } } };
  const bk = { u1: { b1: { date: D, time: "10:00", durationHours: 1, status: "pending" } } };
  const r1 = planSlotReconcile(ts, bk, TODAY, {});
  assert.deepStrictEqual(r1.updates, {});
  const r2 = planSlotReconcile(ts, bk, TODAY, r1.candidates);
  assert.strictEqual(r2.blocked, 2);
  assert.strictEqual(r2.updates[`timeslots/${D}/slot1000/available`], false);
  assert.strictEqual(r2.updates[`timeslots/${D}/slot1000/bookingStart`], true);
  assert.strictEqual(r2.updates[`timeslots/${D}/slot1000/bookedBy`], "u1");
  assert.strictEqual(r2.updates[`timeslots/${D}/slot1000/phantom`], undefined);
  assert.strictEqual(r2.updates[`timeslots/${D}/slot1030/phantom`], true);
  assert.strictEqual(r2.updates[`timeslots/${D}/slot1030/bookingStart`], false);
});

test("скасовані записи і особисті події без bookedBy", () => {
  const bk = {
    u1: { b1: { date: D, time: "10:00", durationHours: 1, status: "cancelled" } },
    personal: { p1: { date: D, startMin: 720, durMin: 30, status: "personal" } },
  };
  const r1 = planSlotReconcile({}, bk, TODAY, {});
  assert.deepStrictEqual(Object.keys(r1.candidates), [`${D}/slot1200`]);
  const r2 = planSlotReconcile({}, bk, TODAY, r1.candidates);
  assert.strictEqual(r2.updates[`timeslots/${D}/slot1200/bookedBy`], undefined);
  assert.strictEqual(r2.updates[`timeslots/${D}/slot1200/available`], false);
});

test("розбіжність зникла між прогонами — нічого не робимо", () => {
  const prev = { [`${D}/slot1000`]: "free" };
  const r = planSlotReconcile({ [D]: { slot1000: { available: true } } }, {}, TODAY, prev);
  assert.deepStrictEqual(r.updates, {});
});
