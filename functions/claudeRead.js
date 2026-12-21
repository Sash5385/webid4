// Доступ Claude до розкладу ЛИШЕ НА ЧИТАННЯ (функція claudeRead).
// Чиста логіка без Firebase — тестується окремо (claudeRead.test.js).
//
// Безпека:
// - читає тільки шляхи з READ_PATHS (зараз лише "bookings"), запису в базу немає взагалі;
// - віддає лише дату, час, тривалість, статус, ім'я учня й послугу — без телефонів, оплат, токенів;
// - ключ — секрет CLAUDE_READ_KEY, порівняння за сталий час (timingSafeEqual по sha256);
// - ліміт запитів і блокування після кількох невірних ключів (в пам'яті, maxInstances: 1).
const crypto = require("crypto");

const READ_PATHS = Object.freeze(["bookings"]);
const ACTIVE = new Set(["pending", "confirmed"]);
const KEY_RE = /^[A-Za-z0-9_-]{32,128}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{1,2}:\d{2}$/;
const MAX_DAYS = 31;
const MAX_COUNT = 20;

// Ключ з заголовка Authorization: Bearer <ключ> або з шляху .../mcp/<ключ>
function keyFromRequest(path, authHeader) {
  const m = /^Bearer\s+(\S+)$/.exec(authHeader || "");
  if (m && KEY_RE.test(m[1])) return m[1];
  const p = /\/mcp\/([^/]+)\/?$/.exec(path || "");
  return p && KEY_RE.test(p[1]) ? p[1] : null;
}

const sha = (s) => crypto.createHash("sha256").update(String(s)).digest();
function keyMatches(given, expected) {
  if (!given || !expected || !KEY_RE.test(String(expected).trim())) return false;
  return crypto.timingSafeEqual(sha(given), sha(String(expected).trim()));
}

// Ліміт: limit запитів за windowMs; після maxFails невірних ключів — пауза lockMs для всіх
function createLimiter({ limit = 30, windowMs = 60e3, maxFails = 5, failWindowMs = 15 * 60e3, lockMs = 15 * 60e3 } = {}) {
  let hits = []; let fails = []; let lockedUntil = 0;
  return {
    allow(now = Date.now()) {
      if (now < lockedUntil) return false;
      hits = hits.filter((t) => t > now - windowMs);
      if (hits.length >= limit) return false;
      hits.push(now);
      return true;
    },
    fail(now = Date.now()) {
      fails = fails.filter((t) => t > now - failWindowMs);
      fails.push(now);
      if (fails.length >= maxFails) { lockedUntil = now + lockMs; fails = []; }
    },
  };
}

// Київська дата й час "зараз"
function kyivNow(now = Date.now()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Kiev", hour12: false, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).formatToParts(now).reduce((a, p) => { a[p.type] = p.value; return a; }, {});
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour === "24" ? "00" : parts.hour}:${parts.minute}` };
}
const padTime = (t) => (t.length === 4 ? "0" + t : t);
const addDays = (date, n) => { const d = new Date(date + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// bookings: { uid: { id: booking } } → плаский список активних уроків лише з дозволеними полями
function flatten(bookingsVal) {
  const out = [];
  if (!bookingsVal || typeof bookingsVal !== "object") return out;
  for (const byUser of Object.values(bookingsVal)) {
    if (!byUser || typeof byUser !== "object") continue;
    for (const b of Object.values(byUser)) {
      if (!b || typeof b !== "object" || !ACTIVE.has(b.status)) continue;
      if (typeof b.date !== "string" || !DATE_RE.test(b.date) || typeof b.time !== "string" || !TIME_RE.test(b.time)) continue;
      out.push({
        date: b.date,
        time: padTime(b.time),
        durationHours: Number(b.durationHours) > 0 ? Number(b.durationHours) : 1,
        status: b.status,
        studentName: typeof b.studentName === "string" ? b.studentName.slice(0, 80) : "Учень",
        service: typeof (b.serviceName || b.service) === "string" ? String(b.serviceName || b.service).slice(0, 80) : "",
      });
    }
  }
  return out.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
}

// Найближчі count уроків, що ще не почались (за київським часом)
function nextLessons(bookingsVal, { count = 1, now = Date.now() } = {}) {
  const n = Math.min(Math.max(parseInt(count, 10) || 1, 1), MAX_COUNT);
  const k = kyivNow(now); const nowKey = k.date + k.time;
  return flatten(bookingsVal).filter((b) => b.date + b.time >= nowKey).slice(0, n);
}

// Уроки з from (включно) на days днів
function schedule(bookingsVal, { from, days = 7, now = Date.now() } = {}) {
  const start = typeof from === "string" && DATE_RE.test(from) ? from : kyivNow(now).date;
  const d = Math.min(Math.max(parseInt(days, 10) || 7, 1), MAX_DAYS);
  const end = addDays(start, d); // не включно
  return flatten(bookingsVal).filter((b) => b.date >= start && b.date < end);
}

// --- MCP (JSON-RPC 2.0 через HTTP), щоб функцію можна було додати в Claude як власний конектор ---
const TOOLS = [
  {
    name: "next_lessons",
    description: "Найближчі уроки ID4Drive (ще не почались), за київським часом: дата, час, тривалість, статус, ім'я учня, послуга. Лише читання.",
    inputSchema: { type: "object", properties: { count: { type: "integer", minimum: 1, maximum: MAX_COUNT, description: "Скільки уроків (типово 1)" } } },
    annotations: { readOnlyHint: true },
  },
  {
    name: "schedule",
    description: "Розклад уроків ID4Drive за період: з дати from (YYYY-MM-DD, типово сьогодні) на days днів (1–31, типово 7). Лише читання.",
    inputSchema: { type: "object", properties: { from: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" }, days: { type: "integer", minimum: 1, maximum: MAX_DAYS } } },
    annotations: { readOnlyHint: true },
  },
];

// read(path) — асинхронне читання з бази; викликається лише з шляхами з READ_PATHS
async function readAllowed(read, path) {
  if (!READ_PATHS.includes(path)) throw new Error("path not allowed");
  return read(path);
}

async function runTool(name, args, read, now = Date.now()) {
  const a = args && typeof args === "object" ? args : {};
  if (name === "next_lessons") return nextLessons(await readAllowed(read, "bookings"), { count: a.count, now });
  if (name === "schedule") return schedule(await readAllowed(read, "bookings"), { from: a.from, days: a.days, now });
  return null;
}

// Один JSON-RPC запит → відповідь (або null для сповіщень без id)
async function handleRpc(msg, read, now = Date.now()) {
  const id = msg && Object.prototype.hasOwnProperty.call(msg, "id") ? msg.id : undefined;
  const ok = (result) => ({ jsonrpc: "2.0", id, result });
  const err = (code, message) => ({ jsonrpc: "2.0", id: id === undefined ? null : id, error: { code, message } });
  if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return err(-32600, "Invalid Request");
  if (id === undefined) return null; // notifications/initialized тощо
  switch (msg.method) {
    case "initialize":
      return ok({
        protocolVersion: typeof msg.params?.protocolVersion === "string" ? msg.params.protocolVersion : "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "id4drive-read", version: "1.0.0" },
        instructions: "Розклад уроків ID4Drive лише на читання. Час київський.",
      });
    case "ping": return ok({});
    case "tools/list": return ok({ tools: TOOLS });
    case "tools/call": {
      const data = await runTool(msg.params?.name, msg.params?.arguments, read, now);
      if (data === null) return err(-32602, "Unknown tool");
      return ok({ content: [{ type: "text", text: JSON.stringify({ lessons: data }) }], structuredContent: { lessons: data } });
    }
    default: return err(-32601, "Method not found");
  }
}

module.exports = {
  READ_PATHS, KEY_RE, TOOLS,
  keyFromRequest, keyMatches, createLimiter, kyivNow, flatten, nextLessons, schedule, runTool, handleRpc,
};
