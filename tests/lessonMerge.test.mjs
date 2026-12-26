import { test } from "node:test";
import assert from "node:assert/strict";
import { lessonSpan, lessonDone, mergedContinuations, plural } from "../src/lessonMerge.js";

test("записи учня без startMin/durMin зливаються так само, як записи інструктора", () => {
  const own = [{ _uid: "a", _key: "1", date: "2026-12-01", time: "10:00", durationHours: 1, status: "confirmed" }, { _uid: "a", _key: "2", date: "2026-12-01", time: "11:00", durationHours: 1, status: "confirmed" }];
  assert.deepEqual([...mergedContinuations(own)], ["2"]);
  assert.deepEqual([...mergedContinuations([{ ...own[0], startMin: 600, durMin: 60 }, own[1]])], ["2"]);
});
test("інший учень, перерва або скасований запис — не продовження", () => {
  const a = { _uid: "a", _key: "1", date: "2026-12-01", time: "10:00", durationHours: 1 };
  assert.equal(mergedContinuations([a, { ...a, _uid: "b", _key: "2", time: "11:00" }]).size, 0);
  assert.equal(mergedContinuations([a, { ...a, _key: "2", time: "12:00" }]).size, 0);
  assert.equal(mergedContinuations([{ ...a, status: "cancelled" }, { ...a, _key: "2", time: "11:00" }]).size, 0);
});
test("lessonSpan: 90 хв і порожній час", () => {
  assert.deepEqual(lessonSpan({ time: "09:30", durationHours: 1.5 }), { startMin: 570, durMin: 90 });
  assert.equal(lessonSpan({}).startMin, null);
});
test("відмінювання", () => {
  const f = (n) => plural(n, "подія", "події", "подій");
  assert.deepEqual([0, 1, 2, 5, 11, 14, 21, 22, 111].map(f), ["подій", "подія", "події", "подій", "подій", "подій", "подія", "події", "подій"]);
});
test("проведений урок — лише підтверджений і закінчений", () => {
  const now = new Date("2026-12-01T11:30:00").getTime(), b = { date: "2026-12-01", time: "10:00", durationHours: 1, status: "confirmed" };
  assert.equal(lessonDone(b, now), true);
  assert.equal(lessonDone({ ...b, durationHours: 2 }, now), false);
  for (const status of ["pending", "cancelled", "noshow"]) assert.equal(lessonDone({ ...b, status }, now), false);
});
