// Воронка відвідувачів для «глазка» в Журналі: зайшли → увійшли в кабінет → записались самі.
// Рахується лише з того, що вже є в базі (visits, users, bookings), без нових даних про людей.
// visitors — результат buildVisitors (пристрої одного учня вже злиті в один рядок).
export const FUNNEL_DAYS = [7, 30, 90];

// Запис, який учень зробив сам із сайту: не адмінський, не з FindDrive, не особиста подія
export const selfBooking = b => !!b && b.type !== "personal" && b.createdBy !== "admin" && b.origCreatedBy !== "admin" && b.source !== "finddrive" && Number(b.createdAt) > 0;

export function buildFunnel(visitors, bookings, days, now = Date.now()) {
  const since = now - days * 864e5;
  const seen = (visitors || []).filter(e => e.last >= since);
  const signed = seen.filter(e => e.uid);
  const booked = signed.filter(e => Object.values(bookings?.[e.uid] || {}).some(b => selfBooking(b) && Number(b.createdAt) >= since));
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  return [
    { id: "seen", label: "Зайшли на сайт", n: seen.length, pct: 100 },
    { id: "signed", label: "Увійшли в кабінет", n: signed.length, pct: pct(signed.length, seen.length) },
    { id: "booked", label: "Записались самі", n: booked.length, pct: pct(booked.length, seen.length) },
  ];
}
