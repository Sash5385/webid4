// Винесено з id4drive-admin-v5.jsx без змін логіки.
import { useRef, useEffect } from "react";
import { ref, update, get } from "firebase/database";
import { db } from "../../firebase";
import { computeDayUpdatesFor as computeDayUpdatesShared, planAutoSlots, addDays } from "../../shared/autoSlots";

// ═══════════════════════════════════════════════════════════════
// AUTO SLOTS — автовідкриття слотів за тижневим шаблоном
// ═══════════════════════════════════════════════════════════════
// Спільний з Cloud Function алгоритм (functions/autoSlots.js → src/shared/autoSlots.js)
function computeDayUpdatesFor(settings, bookings, dateStr, existing, force = false, overridesParam) {
  return computeDayUpdatesShared(settings, bookings, dateStr, existing, { force, overrides: overridesParam });
}

const dateStrAhead = (absDay) => {
  const d = new Date(); d.setHours(0,0,0,0);
  d.setDate(d.getDate() + absDay);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
};

// «Автовідкриття слотів». Працює з моменту входу в застосунок, на будь-якій вкладці.
// Дні в межах slotGenDays, де слотів ще немає, заповнюються за тижневим шаблоном; закриті дні очищаються від вільних слотів.
// Кожен день заповнюється один раз (мітка autoSlotsDone/{дата}), тож вручну видалені слоти не повертаються.
function AutoSlots({ settings, bookings }) {
  const busyRef = useRef(false), againRef = useRef(false), runRef = useRef(null), bookingsRef = useRef(bookings);
  useEffect(() => { bookingsRef.current = bookings; }, [bookings]);
  useEffect(() => {
    if (!settings.autoSlots) return;
    const run = async () => {
      if (busyRef.current) { againRef.current = true; return { busy: true }; }
      busyRef.current = true;
      try {
        // Той самий план, що й на сервері (functions/autoSlots.js); дні читаємо разом, а не по одному
        const today = dateStrAhead(0), cache = {};
        await Promise.all(Array.from({ length: (settings.slotGenDays || 30) + 1 }, (_, d) => addDays(today, d))
          .flatMap(d => [`autoSlotsDone/${d}`, `timeslots/${d}`]).map(async p => { cache[p] = (await get(ref(db, p))).val(); }));
        const { removals, all, marks } = await planAutoSlots({ settings, bookingsData: { all: bookingsRef.current }, today, read: async p => cache[p] ?? null });
        // Пачками: RTDB відхиляє один update() з надто великою кількістю ключів під тригерами (TOO_MANY_TRIGGERS)
        const chunked = async (u) => { const e = Object.entries(u); for (let i = 0; i < e.length; i += 400) await update(ref(db, "/"), Object.fromEntries(e.slice(i, i + 400))); };
        if (Object.keys(removals).length) await chunked(removals);
        if (Object.keys(all).length) await chunked(all);
        if (Object.keys(marks).length) await update(ref(db, "/"), marks);
        return { days: Object.keys(marks).length, removed: Object.keys(removals).length };
      } catch (e) { console.error("autoSlots", e); return { error: String(e?.code || e?.message || e).slice(0, 80) }; }
      finally {
        busyRef.current = false;
        if (againRef.current) { againRef.current = false; runRef.current?.(); }
      }
    };
    runRef.current = run;
    // Кнопка «Заповнити зараз» у налаштуваннях: подія з callback, що отримує підсумок
    const onManual = (e) => { run().then(r => e.detail?.cb?.(r)); };
    window.addEventListener("autoslots-run", onManual);
    const t = setTimeout(run, 400);
    return () => { clearTimeout(t); window.removeEventListener("autoslots-run", onManual); };
  }, [settings.autoSlots, settings.slotGenDays, JSON.stringify(settings.weekSchedule), JSON.stringify(settings.dateOverrides)]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}


export { computeDayUpdatesFor, dateStrAhead, AutoSlots };
