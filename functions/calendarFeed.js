// Підписка учня на календар (iCalendar / .ics за секретним посиланням).
// Чиста логіка без Firebase — тестується окремо (calendarFeed.test.js).
// У подіях лише час і послуга — без імені й телефону, тож витік посилання майже нічого не розкриває.
const crypto = require("crypto");

// Europe/Kiev (а не Kyiv) — стара назва, яку знають усі календарі; VTIMEZONE все одно додаємо,
// тож час правильний і в учня за кордоном (Туреччина тощо).
const TZID = "Europe/Kiev";
const VTIMEZONE = [
  "BEGIN:VTIMEZONE", `TZID:${TZID}`,
  "BEGIN:STANDARD", "DTSTART:19701025T040000", "TZOFFSETFROM:+0300", "TZOFFSETTO:+0200", "TZNAME:EET", "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU", "END:STANDARD",
  "BEGIN:DAYLIGHT", "DTSTART:19700329T030000", "TZOFFSETFROM:+0200", "TZOFFSETTO:+0300", "TZNAME:EEST", "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU", "END:DAYLIGHT",
  "END:VTIMEZONE",
];

const PAST_DAYS = 60; // минулі уроки в календарі — за 2 місяці

const newCalToken = () => crypto.randomBytes(24).toString("base64url");
const TOKEN_RE = /^[A-Za-z0-9_-]{20,64}$/;
const tokenFromPath = (p) => { const m = /\/cal\/([^/]+)\.ics$/.exec(p || ""); return m && TOKEN_RE.test(m[1]) ? m[1] : null; };

const esc = (s) => String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
// Рядки довші за 75 байт переносяться (RFC 5545), не розриваючи UTF-8 символ
function fold(line) {
  const out = []; let cur = ""; let bytes = 0;
  for (const ch of line) {
    const b = Buffer.byteLength(ch);
    if (bytes + b > (out.length ? 74 : 75)) { out.push(cur); cur = ""; bytes = 0; }
    cur += ch; bytes += b;
  }
  out.push(cur);
  return out.join("\r\n ");
}
const pad = (n) => String(n).padStart(2, "0");
// Місцевий (київський) час без зсуву: "2026-12-10" + "10:00" + хвилини → 20261210T100000
function local(date, time, addMin = 0) {
  const [y, mo, d] = date.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  const t = new Date(Date.UTC(y, mo - 1, d, h, mi + addMin));
  return `${t.getUTCFullYear()}${pad(t.getUTCMonth() + 1)}${pad(t.getUTCDate())}T${pad(t.getUTCHours())}${pad(t.getUTCMinutes())}00`;
}
const utcStamp = (ms) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

// bookings: [{ id, date, time, durMin, durationHours, status, serviceName }]
function buildIcs(bookings, { calName, location, domain, now = Date.now() } = {}) {
  const minDate = new Date(now - PAST_DAYS * 864e5).toISOString().slice(0, 10);
  const stamp = utcStamp(now);
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", `PRODID:-//${domain || "id4drive"}//uroky//UK`, "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    `X-WR-CALNAME:${esc(calName || "Уроки водіння")}`, `X-WR-TIMEZONE:${TZID}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H", "X-PUBLISHED-TTL:PT1H",
    ...VTIMEZONE,
  ];
  const seen = new Set();
  for (const b of bookings || []) {
    if (!b || !b.id || seen.has(b.id)) continue;
    if (b.status !== "confirmed" && b.status !== "pending") continue; // скасовані зникають
    if (typeof b.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(b.date) || typeof b.time !== "string" || !/^\d{1,2}:\d{2}$/.test(b.time)) continue;
    if (b.date < minDate) continue;
    seen.add(b.id);
    const mins = Number(b.durMin) > 0 ? Math.round(Number(b.durMin)) : Math.round((Number(b.durationHours) > 0 ? Number(b.durationHours) : 1) * 60);
    const pending = b.status === "pending";
    const title = `🚗 Урок водіння${b.serviceName ? " · " + b.serviceName : ""}${pending ? " (очікує)" : ""}`;
    lines.push(
      "BEGIN:VEVENT",
      `UID:${b.id}@${domain || "id4drive"}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;TZID=${TZID}:${local(b.date, b.time)}`,
      `DTEND;TZID=${TZID}:${local(b.date, b.time, mins)}`,
      `SUMMARY:${esc(title)}`,
      ...(location ? [`LOCATION:${esc(location)}`] : []),
      `STATUS:${pending ? "TENTATIVE" : "CONFIRMED"}`,
      "TRANSP:OPAQUE",
      "BEGIN:VALARM", "ACTION:DISPLAY", "TRIGGER:-PT1H", `DESCRIPTION:${esc("Урок водіння через годину")}`, "END:VALARM",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

module.exports = { buildIcs, newCalToken, tokenFromPath, TOKEN_RE };
