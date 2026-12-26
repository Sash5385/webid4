// Онлайн-оплата уроків через інтернет-еквайринг Monobank (plata by mono).
//
// Схема (налаштування — admin_settings/payments, усе вимкнено за замовчуванням):
//  - учень платить повну ціну уроку, кожен урок окремо;
//  - за notifyHours (24) до уроку — push з кнопкою «Оплатити»;
//  - за remindHours (22) — повторне нагадування, якщо ще не оплачено;
//  - за deadlineHours (20) не оплачено — урок скасовується (cancelledBy "payment_timeout"),
//    слот звільняється (onBookingChanged) і йде в чергу очікування;
//  - запис, зроблений пізніше ніж за notifyHours: push одразу, на оплату lateBookingPayMinutes (60),
//    але не пізніше початку уроку;
//  - учень скасував не пізніше ніж за refundCutoffHours (24) — гроші повертаються автоматично
//    (autoRefundStudentCancel, за замовчуванням увімкнено); пізніше — лише після підтвердження
//    інструктором кнопкою в адмінці;
//    скасування адміном — повернення кнопкою в адмінці (Monobank invoice/cancel).
//
// Файл чисто функціональний (без firebase) — його тестує lessonPayments.test.js.
// Стан оплати лежить у bookings/{uid}/{id}/payment і пишеться ЛИШЕ сервером
// (правила БД не дозволяють учню писати поле payment).

const HOUR = 3600 * 1000;
const MIN = 60 * 1000;

// Режими: "off" — вимкнено; "optional" — за бажанням (кнопка «Оплатити» і одне сповіщення, без нагадувань
// і без автоскасування); "required" — обов'язково для всіх (сповіщення, нагадування, автоскасування).
// Окремого учня можна зробити «обов'язково» незалежно від режиму: users/{uid}/payRequired = true
// (payRequiredAt — з цього моменту його нові записи вимагають оплати).
const MODES = ["off", "optional", "required"];

const DEFAULT_SETTINGS = Object.freeze({
  mode: "off",
  enabled: false,
  notifyHours: 24,
  remindHours: 22,
  deadlineHours: 20,
  lateBookingPayMinutes: 60,
  refundCutoffHours: 24,
  autoRefundStudentCancel: true, // учень скасував не пізніше ніж за refundCutoffHours — гроші назад автоматично
  requireForAdminBookings: false,
  testAmount: false, // true — рахунок на 1 ₴ замість ціни (перевірка зв'язки з банком)
  enabledAt: 0,      // мс — записи, створені ДО увімкнення, оплати не вимагають
});

const numOr = (v, d) => (typeof v === "number" && Number.isFinite(v) ? v : d);

function normalizeSettings(raw) {
  const s = raw && typeof raw === "object" ? raw : {};
  // Старі налаштування мали лише enabled (true = обов'язково для всіх)
  const mode = MODES.includes(s.mode) ? s.mode : (s.enabled === true ? "required" : "off");
  const out = {
    mode,
    enabled: mode !== "off",
    notifyHours: numOr(s.notifyHours, DEFAULT_SETTINGS.notifyHours),
    remindHours: numOr(s.remindHours, DEFAULT_SETTINGS.remindHours),
    deadlineHours: numOr(s.deadlineHours, DEFAULT_SETTINGS.deadlineHours),
    lateBookingPayMinutes: numOr(s.lateBookingPayMinutes, DEFAULT_SETTINGS.lateBookingPayMinutes),
    refundCutoffHours: numOr(s.refundCutoffHours, DEFAULT_SETTINGS.refundCutoffHours),
    autoRefundStudentCancel: s.autoRefundStudentCancel !== false,
    requireForAdminBookings: s.requireForAdminBookings === true,
    testAmount: s.testAmount === true,
    enabledAt: numOr(s.enabledAt, 0),
  };
  // Порядок має бути notify > remind > deadline > 0, інакше логіка не має сенсу
  if (!(out.notifyHours > 0)) out.notifyHours = DEFAULT_SETTINGS.notifyHours;
  if (!(out.deadlineHours >= 0) || out.deadlineHours >= out.notifyHours) out.deadlineHours = Math.max(0, out.notifyHours - 4);
  if (!(out.remindHours < out.notifyHours && out.remindHours > out.deadlineHours)) {
    out.remindHours = (out.notifyHours + out.deadlineHours) / 2;
  }
  return out;
}

// Повна сума до оплати, ₴ — як показує клієнт (BookingsTab): manualPrice замінює все.
// Надбавка вже входить у price (див. pricing.js) — поле surcharge лише довідкове, вдруге не додаємо.
function bookingTotal(b) {
  if (!b) return 0;
  if (typeof b.manualPrice === "number") return Math.max(0, Math.round(b.manualPrice));
  return Math.max(0, Math.round(Number(b.price) || 0));
}

// Режим для конкретного учня: персональне «обов'язково» сильніше за загальний режим.
function effectiveMode(s, user) {
  if (user && user.payRequired === true) return "required";
  return s.mode;
}
// З якого моменту записи цього учня підпадають під оплату
function enabledAtFor(s, user) {
  if (user && user.payRequired === true && s.mode !== "required") return numOr(user.payRequiredAt, 0);
  return s.enabledAt;
}

// Чи стосується оплата цього запису взагалі. user — users/{uid} (payRequired, payRequiredAt) або null.
function requiresPayment(uid, b, s, user = null) {
  if (!b) return false;
  const mode = effectiveMode(s, user);
  if (mode === "off") return false;
  if (!uid || uid === "admin" || uid === "personal") return false;
  if (b.status !== "pending" && b.status !== "confirmed") return false;
  if (b.source === "finddrive" || b.createdBy === "finddrive") return false;
  // origCreatedBy — урок інструктора, який учень переніс (новий запис створив уже учень)
  if ((b.createdBy === "admin" || b.origCreatedBy === "admin") && !s.requireForAdminBookings) return false;
  if (b.noPayment === true) return false; // адмін вручну звільнив запис від онлайн-оплати
  if (!b.date || !b.time) return false;
  if (bookingTotal(b) <= 0) return false;
  // Записи до увімкнення — без змін (не скасовуємо раніше зроблені уроки)
  const created = numOr(b.createdAt, 0);
  if (!created || created < enabledAtFor(s, user)) return false;
  return true;
}

// Урок, який записав сам інструктор: рахунок не виставляємо, але куплений пакет списуємо (за notifyHours до уроку)
function packageOnlyDue(uid, b, lessonMs, now, rawSettings, user = null) {
  const s = normalizeSettings(rawSettings);
  if (requiresPayment(uid, b, s, user) || !requiresPayment(uid, b, { ...s, requireForAdminBookings: true }, user)) return false;
  return !b.payment?.status && lessonMs > now && now >= lessonMs - s.notifyHours * HOUR;
}

const isPaid = (b) => b?.payment?.status === "paid";

// Час, до якого треба оплатити (мс).
function paymentDeadlineMs(b, lessonMs, s, mode = "required") {
  if (mode === "optional") return lessonMs;
  const normal = lessonMs - s.deadlineHours * HOUR;
  const created = numOr(b.createdAt, 0);
  const late = Math.max(created, numOr(b.movedAt, 0)) + s.lateBookingPayMinutes * MIN; // movedAt — адмін переніс урок
  return Math.min(lessonMs, Math.max(normal, late));
}

// Що зробити з записом зараз. lessonMs — початок уроку в абсолютних мс.
//  { action: "notify" | "remind" | "cancel" | null, deadlineMs, mode }
// За бажанням (optional): лише одне сповіщення, без нагадувань і без скасування.
function planPaymentAction(uid, b, lessonMs, now, rawSettings, user = null) {
  const s = normalizeSettings(rawSettings);
  if (!requiresPayment(uid, b, s, user) || isPaid(b)) return { action: null };
  const mode = effectiveMode(s, user);
  const st = b.payment?.status;
  if (st === "refunded" || st === "refund_requested") return { action: null };
  if (!Number.isFinite(lessonMs) || lessonMs <= now) return { action: null };
  const deadlineMs = paymentDeadlineMs(b, lessonMs, s, mode);
  if (mode === "required" && now >= deadlineMs) return { action: "cancel", deadlineMs, mode };
  const notifyAt = lessonMs - s.notifyHours * HOUR;
  if (now < notifyAt) return { action: null, deadlineMs, mode };
  const notifiedAt = numOr(b.payment?.notifiedAt, 0);
  if (!notifiedAt) return { action: "notify", deadlineMs, mode };
  if (mode === "required" && !b.payment?.remindedAt) {
    const remindAt = Math.max(lessonMs - s.remindHours * HOUR, notifiedAt + 30 * MIN);
    if (now >= remindAt && remindAt < deadlineMs) return { action: "remind", deadlineMs, mode };
  }
  return { action: null, deadlineMs, mode };
}

// Чи можна учню зараз створити рахунок (кнопка «Оплатити»).
function canStartPayment(uid, b, lessonMs, now, rawSettings, user = null) {
  const s = normalizeSettings(rawSettings);
  if (!requiresPayment(uid, b, s, user)) return { ok: false, reason: "not-required" };
  if (isPaid(b)) return { ok: false, reason: "already-paid" };
  if (!Number.isFinite(lessonMs) || lessonMs <= now) return { ok: false, reason: "past" };
  const mode = effectiveMode(s, user);
  const deadlineMs = paymentDeadlineMs(b, lessonMs, s, mode);
  if (now >= deadlineMs) return { ok: false, reason: "deadline-passed" };
  // За бажанням — оплатити можна одразу після запису; обов'язково — лише з вікна оплати (notifyHours)
  if (mode !== "optional" && now < lessonMs - s.notifyHours * HOUR) return { ok: false, reason: "too-early" };
  return { ok: true, deadlineMs, mode };
}

// Чи належить повернення, коли учень сам скасував оплачений урок.
function refundDueOnStudentCancel(lessonMs, cancelledAtMs, rawSettings) {
  const s = normalizeSettings(rawSettings);
  if (!Number.isFinite(lessonMs) || !Number.isFinite(cancelledAtMs)) return false;
  return lessonMs - cancelledAtMs >= s.refundCutoffHours * HOUR;
}

// reference рахунку Monobank: "id4|<uid>|<bookingId>" (uid і bookingId без "|")
function buildLessonRef(uid, bookingId) {
  return `id4|${uid}|${bookingId}`;
}
function parseLessonRef(ref) {
  const m = /^id4\|([^|]+)\|([^|]+)$/.exec(String(ref || ""));
  return m ? { uid: m[1], bookingId: m[2] } : null;
}

// ─── Пакети уроків ───────────────────────────────────────────────
// Розміри — кратні 5 год (5, 10, 15, … без верхньої межі), ціну кожного пакета інструктор вписує сам:
// admin_settings/payments/packages = { h5: { price }, h10: { price }, h40: { price }, ... }.
// Ціна 0 / порожньо — не продається.
// Куплений пакет: lessonPackages/{uid}/{invoiceId} = { hours, hoursLeft, amount, paidAt, status, uses:{bookingId:hours} }.
// Пакет іде на будь-який урок; списується, коли настає час оплати (за notifyHours до уроку).
const PACKAGE_STEP = 5;

function packageOffers(rawPackages) {
  const p = rawPackages && typeof rawPackages === "object" ? rawPackages : {};
  return Object.keys(p)
    .map((id) => {
      const m = /^h(\d+)$/.exec(id);
      const hours = m ? Number(m[1]) : 0;
      return { id, hours, price: Math.round(Number(p[id]?.price) || 0) };
    })
    .filter((o) => o.hours > 0 && o.hours % PACKAGE_STEP === 0 && o.hours <= 10000 && o.price > 0)
    .sort((a, b) => a.hours - b.hours);
}

// Пакет, з якого списати урок: найстаріший активний, де вистачає годин.
function pickPackage(balances, hoursNeeded) {
  const need = Number(hoursNeeded) || 1;
  return Object.entries(balances || {})
    .map(([id, b]) => ({ id, ...(b || {}) }))
    .filter((b) => b.status === "active" && (Number(b.hoursLeft) || 0) + 1e-9 >= need)
    .sort((a, b) => (a.paidAt || 0) - (b.paidAt || 0))[0] || null;
}

// Перенесення: сплачений старий запис, від якого пішов цей (може бути кілька перенесень поспіль, доки
// сервер не встиг перенести оплату). Повертає id запису або null.
function findPaidAncestor(all, bookingId) {
  const seen = new Set([bookingId]);
  const walk = (b) => {
    if (!b?.rescheduledFrom) return null;
    const [date, time] = String(b.rescheduledFrom).split(" ");
    const prev = Object.entries(all || {}).filter(([id, x]) => !seen.has(id) && x && x.date === date && x.time === time && x.cancelledBy === "reschedule");
    const paid = prev.find(([, x]) => x.payment?.status === "paid" && !x.payment.transferredTo);
    if (paid) return paid[0];
    for (const [id, x] of prev) {
      if (x.payment?.transferredTo) continue; // цю оплату вже передано далі
      seen.add(id);
      const found = walk(x);
      if (found) return found;
    }
    return null;
  };
  return walk(all?.[bookingId]);
}

// Розкласти години уроку по пакетах: спершу один пакет, де вистачає; інакше — частинами, від найстарішого.
// [] — годин у всіх пакетах разом не вистачає.
function splitPackages(balances, hoursNeeded) {
  const need = Number(hoursNeeded) || 1;
  const one = pickPackage(balances, need);
  if (one) return [{ id: one.id, hours: need }];
  const parts = [];
  let rest = need;
  const active = Object.entries(balances || {})
    .filter(([, b]) => b && b.status === "active" && Number(b.hoursLeft) > 0)
    .sort((a, b) => (a[1].paidAt || 0) - (b[1].paidAt || 0));
  for (const [id, b] of active) {
    const h = Math.min(rest, Number(b.hoursLeft));
    parts.push({ id, hours: h });
    rest = Math.round((rest - h) * 100) / 100;
    if (rest <= 0) return parts;
  }
  return [];
}

const bookingHours = (b) => Number(b?.durationHours) || (b?.durMin ? b.durMin / 60 : 1);

// Чи повертати години в пакет, коли урок, оплачений пакетом, скасовано.
function packageHoursBack(b, lessonMs, rawSettings) {
  if (!b || b.status !== "cancelled" || b.payment?.method !== "package" || b.payment?.status !== "paid") return false;
  if (b.cancelledBy === "admin") return true;
  if (b.cancelledBy === "student") return refundDueOnStudentCancel(lessonMs, Number(b.cancelledSrvAt) || Date.now(), rawSettings);
  return false;
}

// Сума до повернення за пакет, ₴. Використані уроки перераховуються за звичайною ціною
// (usedValue — сума звичайних цін уроків, списаних з пакета), решта повертається, не менше 0.
// Старі пакети без usedValue — пропорційно невикористаним годинам.
function packageRefundAmount(pkg) {
  const hours = Number(pkg?.hours) || 0, left = Number(pkg?.hoursLeft) || 0, amount = Number(pkg?.amount) || 0;
  if (!hours || left <= 0 || amount <= 0) return 0;
  if (typeof pkg.usedValue === "number") return Math.max(0, Math.floor(amount - pkg.usedValue));
  return Math.floor((amount * Math.min(left, hours)) / hours);
}

// reference рахунку на пакет: "id4pkg|<uid>|<h10>"
function buildPackageRef(uid, packageId) { return `id4pkg|${uid}|${packageId}`; }
function parsePackageRef(ref) {
  const m = /^id4pkg\|([^|]+)\|(h\d+)$/.exec(String(ref || ""));
  return m ? { uid: m[1], packageId: m[2] } : null;
}

module.exports = {
  MODES,
  effectiveMode,
  PACKAGE_STEP,
  packageOffers,
  pickPackage,
  splitPackages,
  bookingHours,
  findPaidAncestor,
  packageHoursBack,
  packageRefundAmount,
  buildPackageRef,
  parsePackageRef,
  DEFAULT_SETTINGS,
  normalizeSettings,
  bookingTotal,
  requiresPayment, packageOnlyDue,
  paymentDeadlineMs,
  planPaymentAction,
  canStartPayment,
  refundDueOnStudentCancel,
  buildLessonRef,
  parseLessonRef,
};
