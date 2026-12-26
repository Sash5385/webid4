// Запуск: node functions/pricing.test.js
const assert = require("node:assert");
const { computeExpectedBookingPrice: c, buildPricePatch: p } = require("./pricing");
const svcs = [{ id: "sv1", type: "school", duration: 60, price: 600, active: true }, { id: "sv3", type: "private", duration: 60, price: 700, active: true, nextPrice: 800, nextPriceFrom: "2026-12-01" }];
const day = { slot1000: { available: false, time: "10:00" }, slot1100: { available: false, surcharge: 100 }, slot1200: { fixedPrice: 450 } };
const mk = (o) => ({ id: "n", date: "2026-11-10", time: "10:00", serviceId: "sv1", serviceType: "school", durationHours: 1, ...o });
let r = c({ booking: mk({ price: 600 }), user: {}, services: svcs, day });
assert.equal(r.expected.price, 600); assert.deepEqual(p(mk({ price: 600 }), r), {});
assert.deepEqual(p(mk({ price: 1 }), r), { price: 600 });                       // підроблена ціна
assert.deepEqual(p(mk({ price: 600, manualPrice: 5 }), r), { manualPrice: null }); // manualPrice лише для fixedPrice
// знижка, 2 години, надбавка на другу годину
r = c({ booking: mk({ durationHours: 2, price: 1200 + 100 - 100, surcharge: 100, discountAmt: 50 }), user: { discount: 50 }, services: svcs, day });
assert.equal(r.expected.price, 1200 + 100 - 100); assert.equal(r.expected.surcharge, 100); assert.equal(r.expected.discountAmt, 50);
// індивідуальна ціна
r = c({ booking: mk({ price: 500 }), user: { customPrice: 500, discount: 50 }, services: svcs, day });
assert.equal(r.expected.price, 500); assert.equal(r.expected.discountAmt, null);
// фіксована ціна слота
r = c({ booking: mk({ time: "12:00", price: 450, manualPrice: 450 }), user: {}, services: svcs, day });
assert.equal(r.expected.price, 450); assert.deepEqual(p(mk({ time: "12:00", price: 450, manualPrice: 450 }), r), {});
// nextPrice, запис без ціни (claimQueueOffer: без serviceId) -> заповнюється
r = c({ booking: mk({ serviceId: undefined, serviceType: "private", date: "2026-12-05", time: "15:00" }), user: {}, services: svcs, day });
assert.equal(r.expected.price, 800); assert.deepEqual(p(mk({ serviceId: undefined, serviceType: "private", date: "2026-12-05", time: "15:00" }), r), { price: 800 });
// безкоштовно (знижка > ціни) -> саме 0, а не «ціни немає»: інакше статистика додає повний тариф
r = c({ booking: mk({}), user: { discount: 900 }, services: svcs, day });
assert.equal(r.expected.price, 0);
// невідома послуга / тип -> не перевіряємо, позначаємо
assert.equal(c({ booking: mk({ serviceId: "zz" }), user: {}, services: svcs, day }).ok, false);
assert.equal(c({ booking: mk({ serviceType: "private" }), user: {}, services: svcs, day }).ok, false);
// тривалість не відповідає слоту
assert.ok(c({ booking: mk({ durationHours: 5, price: 3000 }), user: {}, services: svcs, day }).flags.includes("duration-mismatch"));
// перенесення: допустима лише коректна ціна (тариф × години + надбавка − знижка)
const ub = { o1: { id: "o1", date: "2026-11-01", time: "09:00", status: "confirmed", serviceId: "sv1", price: 1200, durationHours: 2, createdAt: 1 } };
const rb = (price) => mk({ durationHours: 2, price, rescheduledFrom: "2026-11-01 09:00" });
r = c({ booking: rb(1200), user: {}, services: svcs, day: {}, userBookings: ub }); assert.deepEqual(p(rb(1200), r), {});
assert.deepEqual(p(rb(600), r), { price: 1200 });       // стара формула клієнта (без множення на години) — виправляється
assert.deepEqual(p(rb(1), r), { price: 1200 });
// rescheduledFrom без реального старого запису -> як новий запис
r = c({ booking: mk({ price: 1, rescheduledFrom: "x y" }), user: {}, services: svcs, day, userBookings: ub }); assert.deepEqual(p(mk({ price: 1, rescheduledFrom: "x y" }), r), { price: 600 });
// Кілька годинних слотів: фіксована ціна діє лише на свою годину
{
  const S1 = [{ id: "s", type: "school", duration: 60, price: 600, active: true }], sl = (time, o) => ({ time, available: true, ...o });
  const price = (day, user = {}, hours = 2) => c({ booking: { date: "2026-01-05", time: "09:00", durationHours: hours, serviceId: "s" }, user, services: S1, day }).expected;
  const A = require("assert");
  A.deepStrictEqual(price({ slot0900: sl("09:00", { fixedPrice: 500 }), slot1000: sl("10:00") }), { price: 1100, manualPrice: 1100, surcharge: null, discountAmt: null });
  A.strictEqual(price({ slot0900: sl("09:00"), slot1000: sl("10:00", { fixedPrice: 500 }) }, { discount: 50 }).price, 1050);
  A.strictEqual(price({ slot0900: sl("09:00", { fixedPrice: 900, durMin: 120 }), slot0930: { time: "09:30", phantom: true }, slot1000: { time: "10:00", phantom: true } }).price, 900);
  A.strictEqual(price({ slot0900: sl("09:00", { fixedPrice: 500 }), slot1000: sl("10:00") }, {}, 1).price, 500);
  A.strictEqual(price({ slot0900: sl("09:00"), slot1000: sl("10:00", { surcharge: 100 }) }).price, 1300);
  // знижка й індивідуальна ціна, збережені текстом
  A.strictEqual(price({ slot0900: sl("09:00") }, { discount: "150" }, 1).price, 450);
  A.strictEqual(price({ slot0900: sl("09:00") }, { customPrice: "500", discount: "" }, 1).price, 500);
}
// Послуга на 2 год (1400) після перенесення лишається 1400, а не множиться ще раз на години
{
  const S2 = [{ id: "s2", type: "school", duration: 120, price: 1400, active: true }];
  const old = { o: { id: "o", date: "2026-11-01", time: "09:00", status: "confirmed", serviceId: "s2", createdBy: "admin", durationHours: 2, createdAt: 1 } };
  const e = (u) => c({ booking: { date: "2026-12-05", time: "09:00", durationHours: 2, serviceId: "s2", serviceType: "school", rescheduledFrom: "2026-11-01 09:00" }, user: u, services: S2, day: {}, userBookings: old }).expected.price;
  assert.equal(e({}), 1400);
  assert.equal(e({ discount: 100 }), 1200);
}
console.log("pricing tests OK");
