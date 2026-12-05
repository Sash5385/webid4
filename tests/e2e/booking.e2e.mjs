// E2E: адмінка на емуляторах Firebase — створення → перенесення (drag) → скасування запису.
// Перевіряє і інтерфейс, і те, що реально лягло в базу (bookings + timeslots).
// Запуск (з кореня репо):
//   npx firebase-tools emulators:exec --only database,auth --project id4drive-booking-44182 "node tests/e2e/run.mjs"
// Змінні: E2E_URL (за замовчуванням піднімається vite з VITE_E2E=1), PW_CHROMIUM — шлях до Chromium.
import { chromium } from "playwright";
import { dbGet, dbSet, resetAuth, ADMIN_EMAIL, ADMIN_PASS } from "./emu.mjs";

const BASE = (process.env.E2E_URL || "http://localhost:5199").replace(/\/$/, "");
const SHOTS = process.env.E2E_SHOTS || "";
const DATE = "2030-03-06";             // середа; «сьогодні» в браузері — пн 2030-03-04
const STU = { uid: "stu1", name: "Тест Учень", phone: "+380501112233" };

let fails = 0;
const check = (name, ok, info = "") => { if (!ok) fails++; console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : "  → " + info}`); };
const until = async (fn, ms = 8000) => { const t0 = Date.now(); let v; while (Date.now() - t0 < ms) { v = await fn(); if (v) return v; await new Promise(r => setTimeout(r, 200)); } return v; };
const slots = async () => (await dbGet(`timeslots/${DATE}`)) || {};
const busy = (s, key) => !!s[key] && s[key].available === false;
const freeOrGone = (s, key) => !s[key] || s[key].available !== false;
const theBooking = async () => { const all = (await dbGet(`bookings/${STU.uid}`)) || {}; return Object.values(all)[0] || null; };

// ── чиста база ─────────────────────────────────────────────────────────
await dbSet("", { users: { [STU.uid]: { profile: { name: STU.name, phone: STU.phone } } } });
await resetAuth();

const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined });
const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, serviceWorkers: "block", timezoneId: "Europe/Kyiv", locale: "uk-UA" });
const page = await ctx.newPage();
await page.clock.setFixedTime(new Date("2030-03-04T08:00:00+02:00"));
const errors = [];
page.on("pageerror", e => errors.push(e.message));
const btn = (t) => page.locator("button:visible", { hasText: t });
const shot = (n) => SHOTS ? page.screenshot({ path: `${SHOTS}/${n}.png` }) : null;

try {
  // ── вхід ───────────────────────────────────────────────────────────
  await page.goto(BASE + "/");
  await page.fill("input[type=email]", ADMIN_EMAIL);
  await page.fill("input[type=password]", ADMIN_PASS);
  await page.getByText("Увійти").click();
  await page.getByText("ОБІД").first().waitFor({ timeout: 20000 });
  check("вхід адміна, розклад відкрився", true);

  // ── 1. створення: «+» → учень → дата → час → послуга → Створити ────
  await page.getByLabel("Новий запис").first().click();
  await page.getByText(STU.name).first().click();
  await btn(/^6$/).first().click();
  await btn(/^10:00/).first().click();
  await btn(/Автошкола 1 год/).first().click();
  await btn(/Створити/).first().click();
  const created = await until(async () => { const b = await theBooking(); return b?.startMin === 600 ? b : null; });
  check("запис створено в базі", !!created, JSON.stringify(await theBooking()));
  check("дані запису коректні", created?.date === DATE && created?.time === "10:00" && created?.durMin === 60 && created?.serviceId === "sv1" && created?.status === "confirmed", JSON.stringify(created));
  let s = await until(async () => { const v = await slots(); return busy(v, "slot1000") && busy(v, "slot1030") ? v : null; });
  check("слоти 10:00–11:00 зайняті", !!s, JSON.stringify(await slots()));
  await shot("1-created");

  // ── 2. перенесення: утримання 1с і перетягування на 12:00 → 14:00 ─
  const card = page.locator(`[data-bid="${created?.id}"]:visible`).first();
  await card.waitFor({ timeout: 8000 });
  await page.waitForTimeout(1500);
  const cb = await card.boundingBox();
  const y10 = (await page.getByText("10:00", { exact: true }).first().boundingBox()).y;
  const y14 = (await page.getByText("14:00", { exact: true }).first().boundingBox()).y;
  const x = cb.x + cb.width / 2, y = cb.y + cb.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.waitForTimeout(1000);                       // утримання → розблоковує перетягування
  const dy = y14 - y10, n = Math.ceil(dy / 4);           // дрібні кроки, як палець
  for (let i = 1; i <= n; i++) { await page.mouse.move(x, y + dy * i / n); await page.waitForTimeout(16); }
  await page.mouse.up();
  const moved = await until(async () => { const b = await theBooking(); return b?.startMin === 840 ? b : null; });
  check("запис перенесено на 14:00", !!moved, JSON.stringify(await theBooking()));
  s = await until(async () => { const v = await slots(); return busy(v, "slot1400") && busy(v, "slot1430") && freeOrGone(v, "slot1000") && freeOrGone(v, "slot1030") ? v : null; });
  check("старі слоти звільнено, нові зайняті", !!s, JSON.stringify(await slots()));
  await shot("2-moved");

  // ── 3. скасування: тап по запису → «Скасувати запис» ───────────────
  await page.waitForTimeout(600);
  await card.click();
  await btn(/Скасувати запис/).first().click();
  const cancelled = await until(async () => { const b = await theBooking(); return b?.status === "cancelled" ? b : null; });
  check("запис скасовано", !!cancelled, JSON.stringify(await theBooking()));
  s = await until(async () => { const v = await slots(); return freeOrGone(v, "slot1400") && freeOrGone(v, "slot1430") ? v : null; });
  check("слоти після скасування вільні", !!s, JSON.stringify(await slots()));
  await shot("3-cancelled");
} catch (e) {
  fails++; console.log("FAIL сценарій перервано:", e.message.split("\n")[0]);
  await shot("error");
}
check("без помилок JS на сторінці", errors.length === 0, errors.join(" | "));
await browser.close();
console.log(fails ? `\n${fails} FAIL` : "\nE2E OK");
process.exit(fails ? 1 : 0);
