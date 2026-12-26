// Дії інструктора зі слотами дня (тап по даті, «Сітка», закриття/відкриття дня). Чисті функції — tests/daySlots.test.mjs.
import { templateClosed } from "./availability.js";

// Звичайний вільний слот: без VIP/приватного/ціни — його можна прибрати й створити знову без втрат
export const isPlainFree = (s) => s?.available === true && !s.vipOnly && !s.privateOnly && !s.surcharge && s.fixedPrice == null;

// Розклад дня поверх того, що вже є: закриті вручну години, VIP і ціни лишаються;
// на годинах, які знову стають вільними, прибираємо сліди колишніх уроків і подій
export function openDayUpdates(dateStr, day, updates) {
  const out = { ...updates };
  for (const [id, s] of Object.entries(day || {})) {
    const at = `timeslots/${dateStr}/${id}`;
    if (!s || out[`${at}/available`] !== true) continue;
    for (const k of ["phantom", "bookingStart", "bookedBy", "personal"]) if (s[k] != null && !(`${at}/${k}` in out)) out[`${at}/${k}`] = null;
  }
  return out;
}

// Прибрати вільні слоти дня (plainOnly — крім VIP, приватних і з власною ціною). Зайняті й закриті вручну не чіпаємо.
export function clearDayUpdates(dateStr, day, plainOnly = false) {
  const upd = {};
  for (const [id, s] of Object.entries(day || {})) if (plainOnly ? isPlainFree(s) : s?.available === true) upd[`timeslots/${dateStr}/${id}`] = null;
  return upd;
}

// Закрити або відкрити день. Години й обід, задані саме на цю дату, памʼятаємо (was) і повертаємо при відкритті.
export function toggleDayOverride(settings, dateStr, wasClosed) {
  const list = settings.dateOverrides || [], rest = list.filter(o => o?.date !== dateStr);
  const old = list.find(o => o?.date === dateStr);
  if (!wasClosed) return [...rest, { ...old, date: dateStr, type: "closed", ...(old?.type && old.type !== "closed" ? { was: old.type } : {}) }];
  const { was, ...keep } = old || {};
  // Вихідний за шаблоном відкриваємо явною позначкою — інакше автовідкриття знову його закриє
  const type = templateClosed(settings, dateStr) ? "custom" : was;
  return type ? [...rest, { ...keep, date: dateStr, type }] : rest;
}
