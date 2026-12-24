import test from "node:test";
import assert from "node:assert/strict";
import { lostPackageHours } from "../src/views/lostPackageHours.js";

const B = (status, o = {}, time = "10:00") => ({ date: "2026-12-01", time, payment: { status, ...o } });
const pkg = (uses, status = "active") => ({ status, uses });

test("перенесений і скасований урок — години втрачено (і через два перенесення)", () => {
  const b = { o: B("transferred", { transferredTo: "m" }), m: B("transferred", { transferredTo: "n" }), n: B("returned_to_package", {}, "14:00") };
  assert.deepEqual(lostPackageHours(pkg({ o: 2 }), b), [{ id: "n", hours: 2, date: "2026-12-01", time: "14:00" }]);
});
test("чинні, перенесені без скасування, повернені гроші й зациклені — не показуємо", () => {
  assert.deepEqual(lostPackageHours(pkg({ a: 1 }), { a: B("paid") }), []);
  assert.deepEqual(lostPackageHours(pkg({ o: 1 }), { o: B("transferred", { transferredTo: "n" }), n: B("paid") }), []);
  assert.deepEqual(lostPackageHours(pkg({ o: 1 }, "refunded"), { o: B("returned_to_package") }), []);
  assert.deepEqual(lostPackageHours(pkg({ o: 1 }), { o: B("transferred", { transferredTo: "o" }) }), []);
  assert.deepEqual(lostPackageHours(pkg({ o: 1 }), null), []);
});
