// Урок із кількох сусідніх записів (10:00 + 11:00) у розкладі — одна картка, тож і рахуємо його одним.
// Чисті функції для статистики й картки учня — tests/lessonMerge.test.mjs.

// Учень пише лише time і durationHours — початок і тривалість у хвилинах добудовуємо, як у розкладі (App.jsx)
export function lessonSpan(b) {
  const [h, m] = String(b?.time || "").split(":").map(Number);
  const startMin = b?.startMin ?? (b?.time && Number.isFinite(h) ? h * 60 + (m || 0) : null);
  return { startMin, durMin: b?.durMin ?? (b?.durationHours ? b.durationHours * 60 : 60) };
}

// Урок проведено: підтверджений і вже закінчився. Одне правило для «Історії», «Прогресу» і кабінету учня
export const lessonDone = (b, now = Date.now()) => (b?.status === "confirmed" || b?.status === "completed") && !!b.date
  && new Date(`${b.date}T${b.time || "00:00"}:00`).getTime() + lessonSpan(b).durMin * 60000 < now;

// Ключі записів, які продовжують попередній урок того ж учня без перерви
export function mergedContinuations(bookings, uidOf = (b) => b._uid, keyOf = (b) => b._key) {
  const byDay = {};
  for (const b of bookings) {
    const st = b.status || "confirmed";
    if ((st !== "confirmed" && st !== "pending" && st !== "completed") || !b.date) continue;
    const s = lessonSpan(b);
    if (s.startMin != null) (byDay[`${b.date}_${uidOf(b)}`] ||= []).push({ key: keyOf(b), ...s });
  }
  const out = new Set();
  for (const list of Object.values(byDay)) {
    list.sort((a, b) => a.startMin - b.startMin);
    for (let i = 1; i < list.length; i++) if (list[i].startMin === list[i - 1].startMin + list[i - 1].durMin) out.add(list[i].key);
  }
  return out;
}

// 1 подія, 2 події, 5 подій, 21 подія
export const plural = (n, one, few, many) => {
  const a = Math.abs(n) % 100, b = a % 10;
  return a > 10 && a < 20 ? many : b === 1 ? one : b >= 2 && b <= 4 ? few : many;
};
