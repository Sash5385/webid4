// Запуск: node --test functions/claudeRead.test.js
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const CR = require("./claudeRead");

// 21.12.2026 17:00 за Києвом (UTC+2)
const NOW = Date.UTC(2026, 11, 21, 15, 0);
const KEY = "a".repeat(20) + "B".repeat(20) + "_-09";
const DB = {
  u1: {
    b1: { date: "2026-12-21", time: "16:00", status: "confirmed", studentName: "Петро", phone: "380991112233", serviceName: "Автошкола", durationHours: 2, payment: { invoiceId: "x" } },
    b2: { date: "2026-12-21", time: "18:00", status: "pending", studentName: "Іра", serviceName: "Приватний", durationHours: 1 },
    b3: { date: "2026-12-22", time: "9:00", status: "cancelled", studentName: "Скасований" },
  },
  u2: {
    b4: { date: "2026-12-22", time: "10:00", status: "confirmed", studentName: "Денис", service: "Відновлення" },
    b5: { date: "bad", time: "10:00", status: "confirmed" },
    b6: null,
  },
  u3: "сміття",
};

test("ключ: з заголовка або зі шляху /mcp/<ключ>, короткий — ні", () => {
  assert.strictEqual(CR.keyFromRequest("/", `Bearer ${KEY}`), KEY);
  assert.strictEqual(CR.keyFromRequest(`/mcp/${KEY}`, ""), KEY);
  assert.strictEqual(CR.keyFromRequest("/mcp/short", ""), null);
  assert.strictEqual(CR.keyFromRequest("/", "Bearer short"), null);
  assert.strictEqual(CR.keyFromRequest("/", ""), null);
});

test("ключ: збіг лише з точним секретом; порожній секрет нічого не відкриває", () => {
  assert.ok(CR.keyMatches(KEY, KEY));
  assert.ok(CR.keyMatches(KEY, KEY + "\n")); // секрет, вставлений з переносом рядка
  assert.ok(!CR.keyMatches(KEY.replace("a", "c"), KEY));
  assert.ok(!CR.keyMatches(KEY, ""));
  assert.ok(!CR.keyMatches(KEY, undefined));
  assert.ok(!CR.keyMatches(null, KEY));
});

test("ліміт: 30 за хвилину, блок після 5 невірних ключів", () => {
  const l = CR.createLimiter();
  for (let i = 0; i < 30; i++) assert.ok(l.allow(NOW));
  assert.ok(!l.allow(NOW));
  assert.ok(l.allow(NOW + 61e3));
  const l2 = CR.createLimiter();
  for (let i = 0; i < 5; i++) l2.fail(NOW);
  assert.ok(!l2.allow(NOW + 1000));
  assert.ok(l2.allow(NOW + 16 * 60e3));
});

test("наступний урок: після «зараз», лише активні, без телефону й оплати", () => {
  const [n] = CR.nextLessons(DB, { now: NOW });
  assert.deepStrictEqual(n, { date: "2026-12-21", time: "18:00", durationHours: 1, status: "pending", studentName: "Іра", service: "Приватний" });
  const three = CR.nextLessons(DB, { count: 3, now: NOW });
  assert.deepStrictEqual(three.map((x) => x.studentName), ["Іра", "Денис"]);
  const json = JSON.stringify(CR.flatten(DB));
  assert.doesNotMatch(json, /380991112233|invoiceId|Скасований/);
});

test("розклад: період і межі", () => {
  assert.deepStrictEqual(CR.schedule(DB, { from: "2026-12-21", days: 1, now: NOW }).map((x) => x.time), ["16:00", "18:00"]);
  assert.deepStrictEqual(CR.schedule(DB, { from: "2026-12-22", now: NOW }).map((x) => x.studentName), ["Денис"]);
  assert.strictEqual(CR.schedule(DB, { from: "2026-12-21", days: 999, now: NOW }).length, 3);
  assert.strictEqual(CR.schedule(DB, { from: "зламано", now: NOW }).length, 3); // з сьогодні
});

test("MCP: initialize, tools/list, tools/call, невідоме", async () => {
  const reads = [];
  const read = async (p) => { reads.push(p); return DB; };
  const init = await CR.handleRpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26" } }, read, NOW);
  assert.strictEqual(init.result.protocolVersion, "2025-03-26");
  assert.ok(init.result.capabilities.tools);
  assert.strictEqual(await CR.handleRpc({ jsonrpc: "2.0", method: "notifications/initialized" }, read, NOW), null);
  const list = await CR.handleRpc({ jsonrpc: "2.0", id: 2, method: "tools/list" }, read, NOW);
  assert.deepStrictEqual(list.result.tools.map((t) => t.name), ["next_lessons", "schedule"]);
  assert.ok(list.result.tools.every((t) => t.annotations.readOnlyHint === true));
  const call = await CR.handleRpc({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "next_lessons", arguments: {} } }, read, NOW);
  assert.strictEqual(call.result.structuredContent.lessons[0].studentName, "Іра");
  assert.match(call.result.content[0].text, /Іра/);
  const bad = await CR.handleRpc({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "delete_all" } }, read, NOW);
  assert.strictEqual(bad.error.code, -32602);
  const none = await CR.handleRpc({ jsonrpc: "2.0", id: 5, method: "resources/list" }, read, NOW);
  assert.strictEqual(none.error.code, -32601);
  assert.strictEqual((await CR.handleRpc({ foo: 1 }, read, NOW)).error.code, -32600);
  assert.deepStrictEqual([...new Set(reads)], ["bookings"]); // читається лише вузол bookings
});

test("код функції не пише в базу", () => {
  const src = fs.readFileSync(path.join(__dirname, "claudeRead.js"), "utf8");
  const idx = fs.readFileSync(path.join(__dirname, "index.js"), "utf8");
  const handler = idx.slice(idx.indexOf("exports.claudeRead"));
  // чиста логіка взагалі не знає про базу
  assert.doesNotMatch(src, /firebase-admin|\bref\(|\bdb\b/);
  // обробник звертається до бази лише як db.ref(path).get()
  const refs = handler.match(/db\.ref\([^)]*\)\.\w+/g) || [];
  assert.ok(refs.length >= 1);
  assert.ok(refs.every((r) => r.endsWith(".get")), refs.join(", "));
  assert.doesNotMatch(handler, /\.(push|remove|transaction|setValue)\s*\(|admin\.(auth|messaging)/);
  assert.deepStrictEqual(CR.READ_PATHS, ["bookings"]);
});
