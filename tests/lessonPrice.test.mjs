// Ціна уроку інструктора (src/lessonPrice.js) — має збігатись із розрахунком сервера (functions/pricing.js)
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { newLessonPrice, studentRates, withStudentRate, lessonDiscount } from "../src/lessonPrice.js";
const { computeExpectedBookingPrice } = createRequire(import.meta.url)("../functions/pricing.js");

const SVC = [{ id: "s", type: "auto", duration: 60, price: 700, active: true }];
const nul = (v) => v ?? null;
const same = (name, { user = {}, slots = {}, hours = 1 }, price) => test(name, () => {
  const day = Object.fromEntries(Object.entries(slots).map(([t, s]) => [`slot${t.replace(":", "")}`, { time: t, ...s }]));
  const srv = computeExpectedBookingPrice({ booking: { date: "2030-01-07", time: "10:00", durationHours: hours, serviceId: "s", serviceType: "auto" }, user, services: SVC, day }).expected;
  const our = newLessonPrice({ perHour: 700, startMin: 600, durMin: hours * 60, slots, rate: studentRates({ u: user }).u });
  assert.equal(our.price, price);
  for (const k of ["price", "manualPrice", "surcharge", "discountAmt"]) assert.equal(nul(our[k]), nul(srv[k]), k);
});
same("тариф", {}, 700);
same("знижка за кожну годину", { user: { discount: 100 }, hours: 2 }, 1200);
same("знижка, збережена текстом", { user: { discount: "150" } }, 550);
same("індивідуальна ціна замість тарифу, без знижки", { user: { discount: 100, customPrice: 500 }, hours: 2 }, 1000);
same("надбавка слота", { slots: { "10:00": { surcharge: 100 }, "11:00": { surcharge: 50 } }, hours: 2 }, 1550);
same("фіксована ціна слота", { user: { discount: 100 }, slots: { "10:00": { fixedPrice: 999 } } }, 999);
same("дві години, фіксована лише перша", { user: { discount: 100 }, slots: { "10:00": { fixedPrice: 999 }, "11:00": { surcharge: 50 } }, hours: 2 }, 999 + 650);

test("урок інструктора без ціни бере знижку з картки; збережена ціна й знижка уроку — головніші", () => {
  const rates = studentRates({ a: { discount: 100 }, b: { customPrice: "500" }, c: { name: "x" } });
  assert.deepEqual(rates, { a: { discount: 100, customPrice: null }, b: { discount: 0, customPrice: 500 } });
  assert.equal(withStudentRate({ userId: "a", createdBy: "admin" }, rates).discount, 100);
  assert.equal(withStudentRate({ userId: "a", createdBy: "admin", price: 700 }, rates).discount, undefined);
  assert.equal(lessonDiscount({ discountAmt: 50, price: 650 }, rates.a), 50);
  assert.equal(withStudentRate({ userId: "b", price: 700 }, rates).customPrice, 500);
  const b = { userId: "c" }; assert.equal(withStudentRate(b, rates), b);
});
