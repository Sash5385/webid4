// Журнал «було → стало»: зміни вже створеного запису — дата/час, тривалість, ціна, борг.
// Зберігається в admin_data/bookingLog/{bookingId}/{id} = { ts, from: {...}, to: {...} } (учням недоступно).
const MERGE_MS = 60 * 1000; // правки одного запису з паузою до хвилини (перетягування, «Скасувати дію») — один рядок
const KEEP = 20;

const num = (v) => (v == null || v === "" ? null : Number(v));
const hoursOf = (b) => num(b.durationHours) ?? (b.durMin ? Number(b.durMin) / 60 : null);
const snapshot = (b) => ({
  when: b.date && b.time ? `${b.date} ${b.time}` : null,
  hours: hoursOf(b),
  price: num(b.price),
  debt: num(b.debtAmount) || 0,
});

// null — показувати нічого
function diffBooking(before, after, now) {
  if (!before || !after || after.status === "cancelled" || after.status === "personal") return null;
  const a = snapshot(before), z = snapshot(after), from = {}, to = {};
  const fresh = now - Number(after.createdAt || 0) < MERGE_MS; // ціну й борг щойно створеного запису уточнює сервер
  const serverPrice = before.priceCorrectedAt !== after.priceCorrectedAt;
  for (const k of Object.keys(a)) {
    if (a[k] === z[k] || z[k] == null || a[k] == null) continue;
    if ((k === "price" && (fresh || serverPrice)) || (k === "debt" && fresh)) continue;
    from[k] = a[k]; to[k] = z[k];
  }
  return Object.keys(to).length ? { from, to } : null;
}

// Додає зміну до журналу запису. Подія може прийти двічі (id той самий) або злитися з попередньою правкою.
function addEntry(log, id, ts, d) {
  const out = { ...(log || {}) };
  if (out[id] || Object.values(out).some((e) => e.ids?.[id])) return out;
  const [lastId, last] = Object.entries(out).sort((x, y) => y[1].ts - x[1].ts)[0] || [];
  if (last && Math.abs(ts - last.ts) < MERGE_MS) {
    const late = ts < last.ts; // тригери можуть прийти не по черзі
    const from = late ? { ...last.from, ...d.from } : { ...d.from, ...last.from };
    const to = late ? { ...d.to, ...last.to } : { ...last.to, ...d.to };
    for (const k of Object.keys(to)) if (from[k] === to[k]) { delete from[k]; delete to[k]; }
    // Повернули як було — запис лишаємо порожнім, щоб повтор події його не «воскресив»
    out[lastId] = { ts: Math.max(ts, last.ts), from, to, ids: { ...(last.ids || {}), [id]: true } };
  } else out[id] = { ts, ...d };
  const old = Object.entries(out).sort((x, y) => y[1].ts - x[1].ts).slice(KEEP);
  for (const [k] of old) delete out[k];
  return out;
}

async function logBookingEdit(db, bookingId, before, after, event) {
  const ts = Date.parse(event.time) || Date.now();
  const d = diffBooking(before, after, ts);
  if (!d) return;
  const id = String(event.id || ts).replace(/[.#$/[\]]/g, "_");
  await db.ref(`admin_data/bookingLog/${bookingId}`).transaction((log) => addEntry(log, id, ts, d));
}

module.exports = { diffBooking, addEntry, logBookingEdit };
