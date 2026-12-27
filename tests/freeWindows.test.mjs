import { test } from "node:test";
import assert from "node:assert/strict";
import { collectFreeWindows, kyivNow } from "../src/freeWindows.js";

// 2026-12-28 08:00 Київ (UTC+2) = 06:00 UTC
const NOW = Date.parse("2026-12-28T06:00:00Z");

test("kyivNow: дата і хвилини за Києвом", () => {
  assert.deepEqual(kyivNow(NOW), { date: "2026-12-28", min: 480 });
});

test("лише вільні: зайняті, закриті, VIP, приватні, притримані — ні", () => {
  const all = { "2026-12-28": {
    slot1000: { available: true }, slot1100: { available: false }, slot1400: { available: true, adminBlocked: true },
    slot1500: { available: true, vipOnly: true }, slot1600: { available: true, privateOnly: true },
    slot1700: { available: true, hold: { until: NOW + 60000 } }, slot1800: { available: true, hold: { until: NOW - 1 } },
    bookingStart: { x: 1 },
  } };
  assert.deepEqual(collectFreeWindows(all, { lunchEnabled: false, bookCutoffHours: 0 }, NOW), [
    { date: "2026-12-28", times: ["10:00", "18:00"] },
  ]);
});

test("ліміт «не пізніше ніж за N год» і обід", () => {
  const all = { "2026-12-28": { slot0900: { available: true }, slot1100: { available: true }, slot1200: { available: true }, slot1300: { available: true } } };
  // cutoff 2 год → 9:00 (через 1 год) не можна; обід 12–13 → 12:00 ні
  assert.deepEqual(collectFreeWindows(all, { bookCutoffHours: 2, lunchEnabled: true, lunchStart: 12, lunchEnd: 13 }, NOW), [
    { date: "2026-12-28", times: ["11:00", "13:00"] },
  ]);
});

test("тільки 7 днів, порожні дні пропускаються, сортування", () => {
  const all = {
    "2026-12-27": { slot1000: { available: true } },               // учора
    "2026-12-29": { slot1500: { available: true }, slot0900: { available: true } },
    "2027-01-03": { slot1000: { available: true } },               // 7-й день
    "2027-01-04": { slot1000: { available: true } },               // 8-й — ні
  };
  assert.deepEqual(collectFreeWindows(all, { lunchEnabled: false, bookCutoffHours: 0 }, NOW).map(d => [d.date, d.times]), [
    ["2026-12-29", ["09:00", "15:00"]], ["2027-01-03", ["10:00"]],
  ]);
});
