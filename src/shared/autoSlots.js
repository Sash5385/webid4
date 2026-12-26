// АВТОГЕНЕРОВАНО з functions/autoSlots.js (scripts/sync-shared.mjs) — НЕ РЕДАГУВАТИ ВРУЧНУ.
// «Автовідкриття слотів» на сервері: той самий алгоритм, що й AutoSlots у адмінці
// (src/views/id4drive-admin-v5.jsx → computeDayUpdatesFor), але без входу майстра в застосунок.
// Чиста логіка без firebase — тестується окремо.

const bufferOf = (b) => { const n = Number(b?.bufferMin); return Number.isFinite(n) && n > 0 ? Math.min(120, Math.round(n)) : 0; };
const pad2 = (n) => String(n).padStart(2, "0");

// Дата YYYY-MM-DD через d днів від базової (рядкова арифметика, без залежності від TZ сервера)
function addDays(dateStr, d) {
  const t = new Date(`${dateStr}T12:00:00Z`);
  t.setUTCDate(t.getUTCDate() + d);
  return t.toISOString().slice(0, 10);
}

// Спільна для сервера й адмінки (src/shared/autoSlots.js генерується з цього файлу — див. scripts/sync-shared.mjs).
// opts: { root = "timeslots", force = false (ігнорувати вихідні за шаблоном), overrides (замість settings.dateOverrides) }
function computeDayUpdatesFor(settings, bookings, dateStr, existing, opts = {}) {
  const { root = "timeslots", force = false, overrides } = typeof opts === "string" ? { root: opts } : (opts || {});
  const d = new Date(`${dateStr}T12:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // Mon=0..Sun=6
  const ov = (overrides ?? settings.dateOverrides ?? []).find((o) => o && o.date === dateStr);
  if (ov?.type === "closed") return null;
  const ws = (settings.weekSchedule || [])[dow] || {};
  // Явний override на дату має пріоритет над тижневим шаблоном
  // (крім перенесеного на цю дату обіду: він не робить вихідний робочим)
  const opened = !!ov && ov.type !== "lunch";
  if (!force && !opened && ws.enabled === false) return null;
  if (!force && !opened && !ws.start && (settings.weekends || []).includes(dow)) return null;
  const start = ov?.start ?? ws.start ?? settings.workStart ?? 9;
  const end = ov?.end ?? ws.end ?? settings.workEnd ?? 18;
  const lunchEnabled = ov?.lunchEnabled ?? ws.lunchEnabled ?? settings.lunchEnabled ?? true;
  const lunchStart = ov?.lunchStart ?? ws.lunchStart ?? settings.lunchStart ?? 12;
  const lunchEnd = ov?.lunchEnd ?? ws.lunchEnd ?? settings.lunchEnd ?? 13;
  const step = 60;
  // Час зберігається годинами (9.166… = 09:10) — рахуємо в цілих хвилинах, інакше ключ «slot089.99…» ламає весь запис
  const startM = Math.round(start * 60), endM = Math.round(end * 60), lunchFrom = Math.round(lunchStart * 60), lunchTo = Math.round(lunchEnd * 60);
  const updates = {};
  const grid = []; // часи шаблонної сітки (без слотів під записи)
  for (let min = startM; min + step <= endM; min += step) { // останній урок має закінчитись у робочий час
    if (lunchEnabled && lunchTo > lunchFrom && min < lunchTo && min + step > lunchFrom) {
      min = lunchTo - step;
      continue;
    }
    const h = pad2(Math.floor(min / 60)), m = pad2(min % 60);
    const id = `slot${h}${m}`;
    if (!existing[id]?.adminBlocked) {
      updates[`${root}/${dateStr}/${id}/time`] = `${h}:${m}`;
      updates[`${root}/${dateStr}/${id}/available`] = true;
      if (existing[id]?.phantom) updates[`${root}/${dateStr}/${id}/phantom`] = null; // тепер це справжній час сітки — після скасування уроку не зникне
      grid.push(`${h}:${m}`);
    }
  }
  (bookings || []).filter((b) => b && b.date === dateStr && b.status !== "cancelled").forEach((b) => {
    const bEnd = b.startMin + b.durMin;
    // Час сітки всередині уроку зайнятий, навіть якщо урок почався о :15 (крок перетягування тут ні до чого)
    grid.forEach((t) => {
      const at = Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
      if (at >= b.startMin && at < bEnd + bufferOf(b)) updates[`${root}/${dateStr}/slot${t.replace(":", "")}/available`] = false;
    });
    for (let cur = b.startMin; cur < bEnd + bufferOf(b); cur += 30) {
      const h = pad2(Math.floor(cur / 60)), m = pad2(cur % 60);
      const id = `slot${h}${m}`;
      if (cur >= bEnd && !(`${root}/${dateStr}/${id}/available` in updates)) continue;
      if (!(`${root}/${dateStr}/${id}/available` in updates)) updates[`${root}/${dateStr}/${id}/phantom`] = true;
      updates[`${root}/${dateStr}/${id}/available`] = false;
      updates[`${root}/${dateStr}/${id}/time`] = `${h}:${m}`;
      updates[`${root}/${dateStr}/${id}/bookingStart`] = cur === b.startMin;
    }
  });
  let free = 0, blocked = 0;
  Object.entries(updates).forEach(([k, v]) => { if (k.endsWith("/available")) { if (v === true) free++; else blocked++; } });
  return { updates, grid, free, blocked };
}

// bookings/{uid}/{id} → плоский список з startMin/durMin
function flattenBookings(data) {
  const all = [];
  Object.values(data || {}).forEach((u) => {
    if (!u || typeof u !== "object") return;
    Object.values(u).forEach((b) => {
      if (!b || b.status === "cancelled" || !b.date) return;
      const [h, mi] = String(b.time || "0:0").split(":").map(Number);
      all.push({
        ...b,
        startMin: b.startMin ?? ((h || 0) * 60 + (mi || 0)),
        durMin: b.durMin ?? (b.durationHours ? Math.round(b.durationHours * 60) : 60),
      });
    });
  });
  return all;
}

const freeAuto = (sl) => sl?.available === true && !sl.vipOnly && !sl.privateOnly && !sl.surcharge && !sl.fixedPrice;

// Обчислює записи для одного майстра. today — YYYY-MM-DD (Київ).
// Повертає { removals, all, marks } (шляхи відносно instructors/{iid}/); read(path) → значення (async).
async function planAutoSlots({ settings, bookingsData, today, read, root = "timeslots" }) {
  const limit = settings.slotGenDays || 30;
  const days = Array.from({ length: limit + 1 }, (_, i) => addDays(today, i));
  const bookings = flattenBookings(bookingsData);
  const removals = {}, all = {}, marks = {};
  for (const dateStr of days) {
    const [done, existingRaw] = await Promise.all([read(`autoSlotsDone/${dateStr}`), read(`${root}/${dateStr}`)]);
    const existing = existingRaw || {};
    const result = computeDayUpdatesFor(settings, bookings, dateStr, existing, { root });
    if (!result) {
      Object.entries(existing).forEach(([slotId, sl]) => { if (freeAuto(sl)) removals[`${root}/${dateStr}/${slotId}`] = null; });
      if (done != null) removals[`autoSlotsDone/${dateStr}`] = null;
      continue;
    }
    // Підпис — лише шаблонна сітка: слоти під записи не повинні перебудовувати день (повертали б видалені вручну слоти)
    const sig = [...result.grid].sort().join(",");
    const gridSet = new Set(result.grid);
    // Старі мітки містили й часи записів поза сіткою — відфільтровуємо їх перед порівнянням
    const dayBk = bookings.filter((b) => b.date === dateStr);
    const covered = (t) => { const at = Number(t.slice(0, 2)) * 60 + Number(t.slice(-2)); return dayBk.some((b) => at >= b.startMin && at < b.startMin + b.durMin + bufferOf(b)); };
    const doneList = done == null ? [] : String(done).split(",").filter((t) => t && (gridSet.has(t) || !covered(t)));
    const doneNorm = done == null ? null : [...doneList].sort().join(",");
    // «Вручну» — лише слоти, які завів інструктор: створені під урок (урок записано раніше, ніж день відкрився) не рахуємо
    const hasExisting = Object.entries(existing).some(([id, sl]) => sl && !sl.phantom && (sl.time || sl.available != null) && (done != null || !covered(id.slice(4))));
    // Графік лише скоротили: прибираємо зайві вільні години і нічого не додаємо (видалене вручну не повертається)
    if (done != null && doneNorm !== sig && hasExisting && result.grid.every((t) => doneList.includes(t))) {
      doneList.filter((t) => !gridSet.has(t)).forEach((t) => {
        const id = `slot${t.replace(":", "")}`;
        if (freeAuto(existing[id])) removals[`${root}/${dateStr}/${id}`] = null;
      });
      marks[`autoSlotsDone/${dateStr}`] = sig;
      continue;
    }
    if (done == null && hasExisting) continue; // слоти заводились вручну — не чіпаємо
    if (done == null || (doneNorm !== sig && hasExisting)) {
      Object.entries(existing).forEach(([slotId, sl]) => {
        if (!(`${root}/${dateStr}/${slotId}/time` in result.updates) && freeAuto(sl)) removals[`${root}/${dateStr}/${slotId}`] = null;
      });
      Object.assign(all, result.updates);
      marks[`autoSlotsDone/${dateStr}`] = sig;
    }
  }
  return { removals, all, marks };
}

export { computeDayUpdatesFor, flattenBookings, planAutoSlots, addDays };
