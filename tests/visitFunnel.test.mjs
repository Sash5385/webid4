import { test } from "node:test";
import assert from "node:assert/strict";
import { buildFunnel } from "../src/visitFunnel.js";

const NOW = Date.UTC(2026, 11, 27);
const D = 864e5;

test("воронка: гості, учні й ті, хто записався сам за період", () => {
  const visitors = [
    { id: "v1", uid: null, last: NOW - D },
    { id: "u_a", uid: "a", last: NOW - D },
    { id: "u_b", uid: "b", last: NOW - 2 * D },
    { id: "u_c", uid: "c", last: NOW - 40 * D },
  ];
  const bookings = {
    a: { k1: { createdAt: NOW - D, createdBy: "student" } },
    b: { k2: { createdAt: NOW - D, createdBy: "admin" }, k3: { createdAt: NOW - D, source: "finddrive" } },
    c: { k4: { createdAt: NOW - 40 * D } },
  };
  const f7 = buildFunnel(visitors, bookings, 7, NOW);
  assert.deepEqual(f7.map(s => s.n), [3, 2, 1]);
  assert.deepEqual(f7.map(s => s.pct), [100, 67, 33]);
  const f90 = buildFunnel(visitors, bookings, 90, NOW);
  assert.deepEqual(f90.map(s => s.n), [4, 3, 2]);
});

test("порожні дані — нулі без ділення на нуль", () => {
  assert.deepEqual(buildFunnel([], null, 30, NOW).map(s => [s.n, s.pct]), [[0, 100], [0, 0], [0, 0]]);
});
