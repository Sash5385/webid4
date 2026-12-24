// Години пакета, що «згоріли» до виправлення 24.12.2026: урок перенесли, потім скасували — у записі стоїть
// «повернено в пакет», а списання лишилось у пакеті під старим записом (uses). Лише читання.
export function lostPackageHours(pkg, bookings) {
  if (!pkg || pkg.status !== "active") return [];
  const out = [];
  for (const [id, h] of Object.entries(pkg.uses || {})) {
    const hours = Number(h) || 0;
    if (!(hours > 0)) continue;
    // Оплата могла перейти кілька разів — ідемо до останнього запису
    let last = id, b = bookings?.[id];
    const seen = new Set([id]);
    while (b?.payment?.transferredTo && !seen.has(b.payment.transferredTo)) { last = b.payment.transferredTo; seen.add(last); b = bookings?.[last]; }
    if (b?.payment?.status === "returned_to_package") out.push({ id: last, hours, date: b.date || "", time: b.time || "" });
  }
  return out.sort((x, y) => `${x.date} ${x.time}`.localeCompare(`${y.date} ${y.time}`));
}
