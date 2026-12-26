// Чисті функції розрахунку ціни запису (без React/Firebase) — покриті tests/bookingPrice.test.mjs.
// Ціна послуги на конкретну дату уроку: якщо задано nextPrice/nextPriceFrom
// і дата уроку вже досягла nextPriceFrom — використовуємо нову ціну.
export function effectivePrice(svc, dateStr) {
  if (!svc) return 0;
  if (svc.nextPrice != null && svc.nextPriceFrom && dateStr && dateStr >= svc.nextPriceFrom) {
    return svc.nextPrice;
  }
  return svc.price;
}

export function computeBookingPrice(b, services) {
  if (b.manualPrice != null) return b.manualPrice;
  // Ціна, записана в слот при бронюванні (клієнт: тариф + надбавка − знижка/індив. ціна) —
  // джерело істини, поки тривалість не змінилась після запису.
  const _hrs = b.durationHours != null ? b.durationHours : b.durMin / 60;
  if (typeof b.price === "number" && b.price >= 0 && Math.round(_hrs * 60) === b.durMin) return b.price;
  // Індивідуальна фікс. ціна учня (₴/год у картці учня) — виставляється
  // адміном вручну і діє на всі уроки цього учня замість тарифу послуги;
  // знижка при цьому не застосовується (ціна вже персональна).
  if (b.customPrice != null) {
    const base = Math.round((b.customPrice / 60) * b.durMin);
    return Math.max(0, Math.round(base + (b.surcharge || 0)));
  }
  const svc = services.find(s => s.id === b.serviceId)
           || services.find(s => s.active && s.type===(b.serviceType||b.type) && Number(s.duration)===b.durMin);
  const dateStr = b.date || (() => {
    const d = new Date(); d.setHours(0,0,0,0); d.setDate(d.getDate() + (b.day || 0));
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  })();
  const base = svc
    ? Math.round((effectivePrice(svc, dateStr) / svc.duration) * b.durMin)
    : b.price && b.durationHours
      ? Math.round((b.price / (b.durationHours * 60)) * b.durMin)
      : (b.price || 0);
  // Знижка учня (грн/год, фіксована сума) — діє на годину, тож масштабується
  // на тривалість запису (2 год = знижка ×2). Не застосовується там, де ціну
  // виставлено вручну (manualPrice — свідомий override адміна).
  const discount = (b.discountAmt ?? b.discount ?? 0) * (b.durMin / 60);
  return Math.max(0, Math.round(base + (b.surcharge || 0) - discount));
}
