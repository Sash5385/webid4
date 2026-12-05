// Тести розрахунку ціни запису в адмінці (src/views/schedule/bookingPrice.js)
import test from "node:test";
import assert from "node:assert/strict";
import { computeBookingPrice, effectivePrice } from "../src/views/schedule/bookingPrice.js";

const SVC = [
  { id: "a", type: "auto", duration: 60, price: 600, active: true },
  { id: "m", type: "manual", duration: 90, price: 900, active: true, nextPrice: 1200, nextPriceFrom: "2027-01-01" },
];

test("manualPrice має пріоритет над усім", () => {
  assert.equal(computeBookingPrice({ manualPrice: 0, price: 500, durMin: 60, durationHours: 1 }, SVC), 0);
  assert.equal(computeBookingPrice({ manualPrice: 777, serviceId: "a", durMin: 60 }, SVC), 777);
});

test("збережена ціна запису діє, поки тривалість не змінилась", () => {
  assert.equal(computeBookingPrice({ price: 650, durationHours: 1, durMin: 60, serviceId: "a" }, SVC), 650);
});

test("після зміни тривалості ціна перераховується за тарифом", () => {
  assert.equal(computeBookingPrice({ price: 650, durationHours: 1, durMin: 120, serviceId: "a", date: "2026-12-10" }, SVC), 1200);
});

test("тариф послуги пропорційно тривалості", () => {
  assert.equal(computeBookingPrice({ serviceId: "a", durMin: 90, date: "2026-12-10" }, SVC), 900);
});

test("пошук послуги за типом і тривалістю, якщо нема serviceId", () => {
  assert.equal(computeBookingPrice({ type: "manual", durMin: 90, date: "2026-12-10" }, SVC), 900);
});

test("nextPrice діє з дати nextPriceFrom", () => {
  assert.equal(computeBookingPrice({ serviceId: "m", durMin: 90, date: "2026-12-31" }, SVC), 900);
  assert.equal(computeBookingPrice({ serviceId: "m", durMin: 90, date: "2027-01-01" }, SVC), 1200);
});

test("знижка масштабується на тривалість, надбавка додається", () => {
  assert.equal(computeBookingPrice({ serviceId: "a", durMin: 120, date: "2026-12-10", discount: 50, surcharge: 30 }, SVC), 1200 + 30 - 100);
});

test("індивідуальна ціна учня (₴/год) без знижки", () => {
  assert.equal(computeBookingPrice({ customPrice: 500, durMin: 90, discount: 100, surcharge: 20 }, SVC), 770);
});

test("ціна ніколи не від'ємна", () => {
  assert.equal(computeBookingPrice({ serviceId: "a", durMin: 60, date: "2026-12-10", discount: 1000 }, SVC), 0);
});

test("невідома послуга без ціни → 0", () => {
  assert.equal(computeBookingPrice({ serviceId: "zzz", durMin: 60 }, []), 0);
});

test("effectivePrice без послуги → 0", () => {
  assert.equal(effectivePrice(null, "2026-12-10"), 0);
});
