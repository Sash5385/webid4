// Винесено з id4drive-admin-v5.jsx без змін логіки.
import { useRef, useEffect } from "react";
import { ref, update, get } from "firebase/database";
import { db } from "../../firebase";
import { computeDayUpdatesFor as computeDayUpdatesShared } from "../../shared/autoSlots";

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
        const limit = settings.slotGenDays || 30;
        const days = Array.from({ length: limit + 1 }, (_, d) => dateStrAhead(d));
        const reads = await Promise.all(days.map(dateStr => Promise.all([get(ref(db, `autoSlotsDone/${dateStr}`)), get(ref(db, `timeslots/${dateStr}`))])));
        const all = {}, marks = {}, removals = {};
        const freeAuto = (sl) => sl?.available === true && !sl.vipOnly && !sl.privateOnly && !sl.surcharge && !sl.fixedPrice;
        days.forEach((dateStr, i) => {
          const [done, snap] = reads[i];
          const existing = snap.val() || {};
          const result = computeDayUpdatesFor(settings, bookingsRef.current, dateStr, existing);
          if (!result) {
            Object.entries(existing).forEach(([slotId, sl]) => { if (freeAuto(sl)) removals[`timeslots/${dateStr}/${slotId}`] = null; });
            if (done.exists()) removals[`autoSlotsDone/${dateStr}`] = null;
            return;
          }
          // Підпис сітки дня: змінився шаблон (обід, години) — день перебудовується
          // (лише шаблонна сітка: слоти під записи не повинні перебудовувати день і повертати видалені вручну слоти)
          const sig = [...result.grid].sort().join(",");
          const gridSet = new Set(result.grid);
          // Старі мітки містили й часи записів поза сіткою — відфільтровуємо їх перед порівнянням
          const doneNorm = done.exists() ? String(done.val()).split(",").filter(t => gridSet.has(t)).sort().join(",") : null;
          if (!done.exists() && snap.exists()) return;           // слоти заводились вручну — не чіпаємо
          if (!done.exists() || (doneNorm !== sig && snap.exists())) {
            // вільні слоти поза новою сіткою (напр. годину обіду, яку додали пізніше) прибираємо
            Object.entries(existing).forEach(([slotId, sl]) => {
              const inGrid = `timeslots/${dateStr}/${slotId}/time` in result.updates;
              if (!inGrid && freeAuto(sl)) removals[`timeslots/${dateStr}/${slotId}`] = null;
            });
            Object.assign(all, result.updates);
            marks[`autoSlotsDone/${dateStr}`] = sig;
          }
        });
        // Пачками: RTDB відхиляє один update() з надто великою кількістю ключів під тригерами (TOO_MANY_TRIGGERS)
        const chunked = async (u) => { const e = Object.entries(u); for (let i = 0; i < e.length; i += 400) await update(ref(db, "/"), Object.fromEntries(e.slice(i, i + 400))); };
        if (Object.keys(removals).length) await chunked(removals);
        if (Object.keys(all).length) { await chunked(all); await update(ref(db, "/"), marks); }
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
