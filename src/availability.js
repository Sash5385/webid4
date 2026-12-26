// Доступність дня для запису: робочі години, обід, вихідні, записи, ручні блокування.
// Чисті функції (без React/Firebase) — покриті тестами в tests/availability.test.mjs.

const dowOf = (ds) => (new Date(ds + "T12:00:00").getDay() + 6) % 7; // 0 = Пн

// День закритий: override type=closed, або вимкнений у розкладі тижня, або «вихідний» без годин.
// Перенесений на цю дату обід (type=lunch) вихідний робочим не робить.
export function isClosedDay(settings, ds) {
  const ov = (settings.dateOverrides || []).find(o => o.date === ds);
  if (ov && ov.type !== "lunch") return ov.type === "closed";
  return templateClosed(settings, ds);
}
// Вихідний за тижневим розкладом
export function templateClosed(settings, ds) {
  const dow = dowOf(ds);
  const ws = (settings.weekSchedule || [])[dow] || {};
  return ws.enabled === false || (!ws.start && (settings.weekends || []).includes(dow));
}

// Робочі години ДАНОЇ дати (у хвилинах): override → розклад дня → глобальні налаштування
export function dayWindow(settings, ds) {
  const ov = (settings.dateOverrides || []).find(o => o.date === ds);
  const ws = (settings.weekSchedule || [])[dowOf(ds)] || {};
  return {
    st: Math.round((ov?.start ?? ws.start ?? settings.workStart ?? 9) * 60),
    en: Math.round((ov?.end ?? ws.end ?? settings.workEnd ?? 18) * 60),
    lOn: ov?.lunchEnabled ?? ws.lunchEnabled ?? settings.lunchEnabled ?? true,
    ls: Math.round((ov?.lunchStart ?? ws.lunchStart ?? settings.lunchStart ?? 12) * 60),
    le: Math.round((ov?.lunchEnd ?? ws.lunchEnd ?? settings.lunchEnd ?? 13) * 60),
  };
}

// Кінець робочого дня для дати (у вихідний, де запис дозволено з попередженням, — глобальний)
export function dayEndMin(settings, ds) {
  return isClosedDay(settings, ds) ? Math.round(settings.workEnd * 60) : dayWindow(settings, ds).en;
}

// Зайняті інтервали по датах: активні записи + вручну заблоковані слоти (timeslots/…/adminBlocked).
// dateOf(booking) — як дістати дату запису, якщо немає поля date.
export function buildBusyByDate(bookings, blockedSlots, dateOf = () => undefined) {
  const byDate = {};
  (bookings || []).forEach(x => {
    if (x.status === "cancelled" || x.type === "vip-slot" || x.startMin == null || !x.durMin) return;
    const ds = x.date || dateOf(x);
    (byDate[ds] = byDate[ds] || []).push(x);
  });
  Object.entries(blockedSlots || {}).forEach(([ds, day]) => {
    Object.entries(day || {}).forEach(([time, sl]) => {
      if (!sl?.adminBlocked) return;
      const [h, m] = time.split(":").map(Number);
      if (Number.isNaN(h)) return;
      (byDate[ds] = byDate[ds] || []).push({ startMin: h * 60 + m, durMin: sl.durMin || 60, blocked: true });
    });
  });
  return byDate;
}

// Перетин інтервалу [s, s+d) з зайнятими того дня
export function overlapsBusy(byDate, ds, s, d) {
  return (byDate[ds] || []).some(x => s < x.startMin + x.durMin && s + d > x.startMin);
}

// Чи є на дату вільне вікно під послугу тривалістю minDur: робочі години дня, обід,
// зайняті інтервали і (для сьогодні) поточний час. step — крок сітки в хвилинах.
export function dayHasFreeWindow({ settings, byDate, ds, minDur, step, isToday = false, nowMin = 0 }) {
  const { st, en, lOn, ls, le } = dayWindow(settings, ds);
  for (let m = st; m + minDur <= en; m += step) {
    if (isToday && m < nowMin) continue;
    if (lOn && le > ls && m < le && m + minDur > ls) continue;
    if (!overlapsBusy(byDate, ds, m, minDur)) return true;
  }
  return false;
}
