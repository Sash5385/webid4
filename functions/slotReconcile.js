// Автоматична звірка timeslots з активними записами (scheduled reconcileSlots).
// Робить те саме, що ручні кнопки «Очистити сирітські слоти» і «Відновити
// позначки зайнятості» в Налаштуваннях, але сама і безпечно:
//  - лише сьогодні й майбутні дати (історію не чіпаємо);
//  - дію виконуємо, тільки якщо розбіжність була і на ПОПЕРЕДНЬОМУ прогоні —
//    так не зачіпаємо запис, що саме зараз створюється / переноситься /
//    скасовується (між записом бронювання і оновленням слотів є мить);
//  - навмисні стани (adminBlocked / vipOnly / privateOnly / surcharge /
//    резерв черги) не чіпаємо.
const { slotIdAt, slotTimeAt, slotExists } = require("./slotRules");

// Діапазон запису — так само, як bookingRange (index.js) і deriveBooking (адмінка):
// клієнтські самозаписи мають лише time + durationHours.
function bookingSpan(b) {
  if (!b || !b.date) return null;
  let start = b.startMin;
  if (start == null && b.time) {
    const [h, m] = String(b.time).split(":").map(Number);
    if (!Number.isNaN(h) && !Number.isNaN(m)) start = h * 60 + m;
  }
  if (start == null) return null;
  const dur = b.durMin || (b.durationHours ? b.durationHours * 60 : 60);
  return { start, dur };
}

// timeslots — {date: day}; bookingsRoot — весь вузол bookings;
// fromDate — "YYYY-MM-DD" (сьогодні за Києвом);
// prev — кандидати попереднього прогону {"date/slotId": "free" | "block"}.
// Повертає multi-path updates, нових кандидатів (ще не виправлені) і лічильники.
function planSlotReconcile(timeslots, bookingsRoot, fromDate, prev = {}) {
  const spans = {};
  for (const [uid, list] of Object.entries(bookingsRoot || {})) {
    for (const b of Object.values(list || {})) {
      if (!b || typeof b !== "object" || b.status === "cancelled") continue;
      if (!b.date || b.date < fromDate) continue;
      const s = bookingSpan(b);
      if (!s) continue;
      // Власник слота (правила БД) — лише реальний акаунт учня
      const owner = (uid !== "personal" && uid !== "admin" && b.status !== "personal") ? uid : null;
      (spans[b.date] || (spans[b.date] = [])).push({ ...s, owner });
    }
  }

  const updates = {};
  const candidates = {};
  let freed = 0;
  let blocked = 0;
  const dates = new Set([
    ...Object.keys(timeslots || {}).filter(d => d >= fromDate),
    ...Object.keys(spans),
  ]);

  for (const date of dates) {
    const day = (timeslots || {})[date] || {};
    const daySpans = spans[date] || [];
    const prefix = `timeslots/${date}/`;

    // 1. «Зайняті» слоти без жодного запису: phantom видаляємо, справжні знову відкриваємо.
    // Слот, на який запис лише заходить (подія о 14:15 закриває й 14:00), — зайнятий по праву.
    for (const [id, node] of Object.entries(day)) {
      if (!node || typeof node !== "object" || node.available !== false) continue;
      if (node.adminBlocked || node.vipOnly || node.privateOnly || node.surcharge) continue;
      if (node.reservedFor || node.offeredTo) continue;
      const mm = /^slot(\d{2})(\d{2})$/.exec(id);
      if (!mm) continue;
      const min = Number(mm[1]) * 60 + Number(mm[2]);
      if (daySpans.some(s => s.start < min + 30 && min < s.start + s.dur)) continue;
      const key = `${date}/${id}`;
      if (prev[key] !== "free") { candidates[key] = "free"; continue; }
      freed++;
      if (node.phantom) { updates[`${prefix}${id}`] = null; continue; }
      updates[`${prefix}${id}/available`] = true;
      for (const f of ["bookingStart", "bookedBy", "personal"]) if (node[f] != null) updates[`${prefix}${id}/${f}`] = null;
    }

    // 2. Активні записи без позначки зайнятості → дописуємо (як ручна кнопка)
    const seen = new Set();
    for (const s of daySpans) {
      for (let i = 0; i < s.dur; i += 30) {
        const min = s.start + i;
        const id = slotIdAt(min);
        const node = day[id];
        if (node && node.available === false) continue;
        const key = `${date}/${id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (prev[key] !== "block") { candidates[key] = "block"; continue; }
        if (!slotExists(node)) updates[`${prefix}${id}/phantom`] = true;
        updates[`${prefix}${id}/available`] = false;
        updates[`${prefix}${id}/time`] = slotTimeAt(min);
        updates[`${prefix}${id}/bookingStart`] = i === 0;
        if (s.owner) updates[`${prefix}${id}/bookedBy`] = s.owner;
        blocked++;
      }
    }
  }
  return { updates, candidates, freed, blocked };
}

module.exports = { planSlotReconcile, bookingSpan };
