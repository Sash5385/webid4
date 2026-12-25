// Запуск: node --test functions/calendarFeed.test.js
const test = require("node:test");
const assert = require("node:assert");
const { buildIcs, newCalToken, tokenFromPath } = require("./calendarFeed");

const NOW = Date.UTC(2026, 11, 9, 12, 0);
// розгортає перенесені рядки (RFC 5545) перед перевірками
const build = (...a) => buildIcs(...a).replace(/\r\n /g, "");
const bk = (o) => ({ id: "b1", date: "2026-12-10", time: "10:00", durationHours: 1, status: "confirmed", serviceName: "Автошкола 1 год", ...o });

test("подія: київський час, тривалість, нагадування, без імені й телефону", () => {
  const ics = build([bk({ studentName: "Петро", phone: "380991112233" })], { calName: "ID4Drive", location: "Київ, Верховинна 44", domain: "id4drive", now: NOW });
  assert.match(ics, /DTSTART;TZID=Europe\/Kiev:20261210T100000/);
  assert.match(ics, /DTEND;TZID=Europe\/Kiev:20261210T110000/);
  assert.match(ics, /BEGIN:VTIMEZONE/);
  assert.match(ics, /TRIGGER:-PT1H/);
  assert.match(ics, /STATUS:CONFIRMED/);
  assert.match(ics, /LOCATION:Київ\\, Верховинна 44/);
  assert.doesNotMatch(ics, /Петро|380991112233/);
  assert.ok(ics.includes("\r\n") && ics.endsWith("END:VCALENDAR\r\n"));
});

test("очікує — TENTATIVE з позначкою; скасовані й старі — не потрапляють", () => {
  const ics = build([
    bk({ id: "p", status: "pending" }),
    bk({ id: "c", status: "cancelled" }),
    bk({ id: "old", date: "2026-01-01" }),
    bk({ id: "bad", time: null }),
  ], { now: NOW });
  assert.match(ics, /UID:p@/);
  assert.match(ics, /\(очікує\)/);
  assert.match(ics, /STATUS:TENTATIVE/);
  assert.doesNotMatch(ics, /UID:c@|UID:old@|UID:bad@/);
});

test("1.5 год через північ і дублікати", () => {
  const ics = build([bk({ time: "23:00", durationHours: 1.5 }), bk({})], { now: NOW });
  assert.match(ics, /DTEND;TZID=Europe\/Kiev:20261211T003000/);
  assert.equal(ics.split("BEGIN:VEVENT").length - 1, 1);
});

test("довгі рядки переносяться не довше 75 байт", () => {
  const ics = buildIcs([bk({ serviceName: "Дуже довга назва послуги ".repeat(6) })], { now: NOW });
  for (const l of ics.split("\r\n")) assert.ok(Buffer.byteLength(l) <= 75, l);
});

test("токен і шлях", () => {
  const t = newCalToken();
  assert.match(t, /^[A-Za-z0-9_-]{32}$/);
  assert.equal(tokenFromPath(`/cal/${t}.ics`), t);
  assert.equal(tokenFromPath("/cal/../x.ics"), null);
  assert.equal(tokenFromPath("/cal/short.ics"), null);
});

test("тривалість у хвилинах (durMin) важливіша за години", () => {
  assert.match(build([bk({ date: "2099-01-01", time: "10:00", durationHours: undefined, durMin: 120 })], { now: NOW }), /DTEND;[^\r]*T120000/);
});
