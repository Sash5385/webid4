// Ціна уроку, який створює чи пересуває інструктор: ті самі правила, що й на сервері
// (functions/pricing.js). Без React/Firebase — покрито тестами. Файл однаковий в обох адмінках.
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
// Знижка в старих картках могла зберегтись текстом ("150") — читаємо і таку
export const numText = (v) => (typeof v === "string" && v.trim() !== "" ? num(Number(v)) : num(v));
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

// users → { uid: { discount, customPrice } } (лише ті, у кого щось задано)
export function studentRates(users) {
  const out = {};
  for (const [uid, u] of Object.entries(users || {})) {
    const discount = Math.max(0, numText(u?.discount) || 0), customPrice = numText(u?.customPrice) > 0 ? numText(u.customPrice) : null;
    if (discount || customPrice) out[uid] = { discount, customPrice };
  }
  return out;
}

// Знижка ₴/год, що діє на цей урок: записана в урок; для уроку інструктора без збереженої ціни — з картки учня
export const lessonDiscount = (b, rate) => numText(b?.discountAmt) ?? (b?.createdBy === "admin" && num(b.price) == null ? rate?.discount || 0 : 0);

// Урок + знижка/індивідуальна ціна з картки учня — для показу й перерахунку в адмінці
export function withStudentRate(b, rates) {
  const r = rates?.[b?.userId];
  const discount = lessonDiscount(b, r), customPrice = r?.customPrice ?? null;
  if (!discount && !customPrice) return b;
  return { ...b, ...(discount && { discount }), ...(customPrice && { customPrice }) };
}

// Новий урок. perHour — тариф за годину на цю дату; slots — слоти дня { "10:00": { surcharge, fixedPrice, durMin } }
export function newLessonPrice({ perHour, startMin, durMin, slots, rate }) {
  const hours = durMin / 60, at = (m) => slots?.[hhmm(m)] || {};
  const custom = rate?.customPrice || null, disc = custom ? 0 : rate?.discount || 0;
  const hourPrice = (sur) => (custom ?? Math.max(0, perHour - disc)) + sur;
  let fixed = null;
  if (durMin <= (at(startMin).durMin || 60) || !Number.isInteger(hours)) fixed = at(startMin).fixedPrice || null;
  else {
    let sum = 0, any = false;
    for (let i = 0; i < hours; i++) {
      const s = at(startMin + i * 60);
      if (s.fixedPrice) { any = true; sum += s.fixedPrice; } else sum += hourPrice(s.surcharge || 0);
    }
    if (any) fixed = Math.round(sum);
  }
  if (fixed) return { price: fixed, manualPrice: fixed };
  let surcharge = 0;
  for (let m = startMin; m < startMin + durMin; m += 60) surcharge += at(m).surcharge || 0;
  const price = Math.max(0, Math.round((custom ?? perHour) * hours) + surcharge - Math.round(disc * hours));
  return { price, ...(surcharge && { surcharge }), ...(disc && { discountAmt: disc }) };
}
