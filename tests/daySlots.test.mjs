import test from "node:test";
import assert from "node:assert/strict";
import { isPlainFree, openDayUpdates, clearDayUpdates, toggleDayOverride } from "../src/daySlots.js";
import { isClosedDay } from "../src/availability.js";
const D = "2030-01-07"; // понеділок
const p = (id, k) => `timeslots/${D}/${id}${k ? "/" + k : ""}`;

test("«Сітка»: прибирає лише звичайні вільні; VIP, ціни, закриті вручну й зайняті лишаються", () => {
  const day = { slot0900: { available: true }, slot1000: { available: true, vipOnly: true }, slot1100: { available: true, fixedPrice: 900 }, slot1200: { available: false, adminBlocked: true }, slot1300: { available: false, bookedBy: "u" } };
  assert.deepEqual(clearDayUpdates(D, day, true), { [p("slot0900")]: null });
  assert.deepEqual(Object.keys(clearDayUpdates(D, day)), [p("slot0900"), p("slot1000"), p("slot1100")]);
  assert.equal(isPlainFree({ available: true, surcharge: 50 }), false); assert.equal(isPlainFree(undefined), false);
});
test("відкриття дня поверх наявного: сліди старих записів прибрано, решта полів не зачеплена", () => {
  const day = { slot0900: { available: false, bookedBy: "u", phantom: true }, slot1000: { available: false, bookedBy: "x" } };
  const upd = { [p("slot0900", "available")]: true, [p("slot1000", "available")]: false };
  assert.deepEqual(openDayUpdates(D, day, upd), { ...upd, [p("slot0900", "phantom")]: null, [p("slot0900", "bookedBy")]: null });
});
test("закрити й відкрити день: перенесений обід і власні години повертаються", () => {
  const lunch = { date: D, type: "lunch", lunchStart: 14, lunchEnd: 15 }, s = { weekSchedule: [], weekends: [], dateOverrides: [lunch] };
  const closed = toggleDayOverride(s, D, false);
  assert.equal(isClosedDay({ ...s, dateOverrides: closed }, D), true);
  assert.deepEqual(toggleDayOverride({ ...s, dateOverrides: closed }, D, true), [lunch]);
  assert.deepEqual(toggleDayOverride({ ...s, dateOverrides: toggleDayOverride({ ...s, dateOverrides: [] }, D, false) }, D, true), []);
});
test("вихідний за шаблоном: відкритий стає «custom» навіть після ручного закриття; обід на дату його не відкриває", () => {
  const s = { weekSchedule: [{ enabled: false }], weekends: [], dateOverrides: [{ date: D, type: "closed" }] };
  const open = toggleDayOverride(s, D, true);
  assert.deepEqual(open, [{ date: D, type: "custom" }]); assert.equal(isClosedDay({ ...s, dateOverrides: open }, D), false);
  assert.equal(isClosedDay({ ...s, dateOverrides: [{ date: D, type: "lunch" }] }, D), true);
});
