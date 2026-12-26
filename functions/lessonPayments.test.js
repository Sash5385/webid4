// Онлайн-оплата уроків: коли нагадувати, коли скасовувати, скільки платити.
const test = require("node:test");
const assert = require("node:assert");
const P = require("./lessonPayments");

const H = 3600 * 1000;
const LESSON = Date.UTC(2027, 0, 10, 8, 0); // будь-який абсолютний момент
const ON = { enabled: true, enabledAt: 1 };
const bk = (extra = {}) => ({
  date: "2027-01-10", time: "10:00", status: "pending", price: 600, durationHours: 1,
  createdAt: LESSON - 5 * 24 * H, ...extra,
});
const plan = (b, hoursBefore, s = ON, uid = "u1") => P.planPaymentAction(uid, b, LESSON, LESSON - hoursBefore * H, s).action;

test("вимкнено — нічого не робимо", () => {
  assert.strictEqual(plan(bk(), 23, { enabled: false }), null);
  assert.strictEqual(plan(bk(), 10, {}), null);
});

test("за 24 год — сповіщення, раніше — нічого", () => {
  assert.strictEqual(plan(bk(), 30), null);
  assert.strictEqual(plan(bk(), 24), "notify");
  assert.strictEqual(plan(bk(), 23.5), "notify");
});

test("за 22 год — нагадування, лише один раз", () => {
  const notified = bk({ payment: { status: "awaiting", notifiedAt: LESSON - 24 * H } });
  assert.strictEqual(plan(notified, 23), null);
  assert.strictEqual(plan(notified, 22), "remind");
  const reminded = bk({ payment: { status: "awaiting", notifiedAt: LESSON - 24 * H, remindedAt: LESSON - 22 * H } });
  assert.strictEqual(plan(reminded, 21), null);
});

test("за 20 год не оплачено — скасування", () => {
  const b = bk({ payment: { status: "awaiting", notifiedAt: LESSON - 24 * H, remindedAt: LESSON - 22 * H } });
  assert.strictEqual(plan(b, 20.01), null);
  assert.strictEqual(plan(b, 20), "cancel");
  assert.strictEqual(plan(b, 5), "cancel");
});

test("оплачено — ніколи не скасовуємо", () => {
  const b = bk({ payment: { status: "paid", notifiedAt: 1 } });
  assert.strictEqual(plan(b, 24), null);
  assert.strictEqual(plan(b, 10), null);
});

test("записи до увімкнення, адмінські, FindDrive, особисті, безкоштовні — без оплати", () => {
  const s = { enabled: true, enabledAt: LESSON - 2 * 24 * H };
  assert.strictEqual(plan(bk(), 10, s), null); // створено до enabledAt
  assert.strictEqual(plan(bk({ createdAt: undefined }), 10), null);
  assert.strictEqual(plan(bk({ createdBy: "admin" }), 10), null);
  assert.strictEqual(plan(bk({ createdBy: "admin" }), 10, { ...ON, requireForAdminBookings: true }), "cancel");
  assert.strictEqual(plan(bk({ source: "finddrive" }), 10), null);
  assert.strictEqual(plan(bk({ status: "personal" }), 10), null);
  assert.strictEqual(plan(bk(), 10, ON, "personal"), null);
  assert.strictEqual(plan(bk({ price: 0 }), 10), null);
  assert.strictEqual(plan(bk({ noPayment: true }), 10), null);
  assert.strictEqual(plan(bk({ status: "cancelled", cancelledBy: "student" }), 10), null);
});

test("пізній запис (менше ніж за 24 год): сповіщення одразу, година на оплату", () => {
  const created = LESSON - 21 * H;
  const b = bk({ createdAt: created });
  assert.strictEqual(P.paymentDeadlineMs(b, LESSON, P.normalizeSettings(ON)), created + H);
  assert.strictEqual(plan(b, 21), "notify");
  assert.strictEqual(plan(b, 20.5), "notify");
  assert.strictEqual(plan(b, 19.99), "cancel");
  // за 30 хв до уроку — не пізніше початку
  const lastMinute = bk({ createdAt: LESSON - 0.5 * H });
  assert.strictEqual(P.paymentDeadlineMs(lastMinute, LESSON, P.normalizeSettings(ON)), LESSON);
});

test("нагадування не приходить одразу після сповіщення (пізній запис)", () => {
  const created = LESSON - 21 * H;
  const b = bk({ createdAt: created, payment: { status: "awaiting", notifiedAt: created } });
  assert.strictEqual(plan(b, 20.9), null); // < 30 хв після сповіщення
  assert.strictEqual(plan(b, 20.5), "remind");
});

test("сума: manualPrice замінює все, інакше ціна + надбавка", () => {
  assert.strictEqual(P.bookingTotal({ price: 700, surcharge: 100 }), 700);
  assert.strictEqual(P.bookingTotal({ price: 600, surcharge: 100, manualPrice: 500 }), 500);
  assert.strictEqual(P.bookingTotal({}), 0);
});

test("кнопка оплати: лише у вікні від 24 год до дедлайну", () => {
  assert.strictEqual(P.canStartPayment("u1", bk(), LESSON, LESSON - 30 * H, ON).reason, "too-early");
  assert.strictEqual(P.canStartPayment("u1", bk(), LESSON, LESSON - 23 * H, ON).ok, true);
  assert.strictEqual(P.canStartPayment("u1", bk(), LESSON, LESSON - 19 * H, ON).reason, "deadline-passed");
  assert.strictEqual(P.canStartPayment("u1", bk({ payment: { status: "paid" } }), LESSON, LESSON - 23 * H, ON).reason, "already-paid");
});

test("повернення при скасуванні учнем — за межею refundCutoffHours", () => {
  assert.strictEqual(P.refundDueOnStudentCancel(LESSON, LESSON - 25 * H, {}), true);
  assert.strictEqual(P.refundDueOnStudentCancel(LESSON, LESSON - 23 * H, {}), false);
  assert.strictEqual(P.refundDueOnStudentCancel(LESSON, LESSON - 13 * H, { refundCutoffHours: 12 }), true);
});

test("некоректні години в налаштуваннях виправляються", () => {
  const s = P.normalizeSettings({ notifyHours: 24, remindHours: 30, deadlineHours: 40 });
  assert.ok(s.notifyHours > s.remindHours && s.remindHours > s.deadlineHours && s.deadlineHours >= 0);
});

test("reference рахунку", () => {
  assert.deepStrictEqual(P.parseLessonRef(P.buildLessonRef("abc", "-Nx1")), { uid: "abc", bookingId: "-Nx1" });
  assert.strictEqual(P.parseLessonRef("drivepad|x|month"), null);
});

test("пакети: продаються лише з ціною, крок 5 год, без верхньої межі", () => {
  const offers = P.packageOffers({ h45: { price: 20000 }, h5: { price: 3000 }, h10: { price: 0 }, h30: { price: 15000 }, h7: { price: 1 }, x: { price: 5 } });
  assert.deepStrictEqual(offers.map((o) => o.hours), [5, 30, 45]);
  assert.strictEqual(offers[0].id, "h5");
  assert.deepStrictEqual(P.packageOffers(null), []);
});

test("пакети: списуємо з найстарішого, де вистачає годин", () => {
  const bal = {
    a: { status: "active", hoursLeft: 1, paidAt: 1 },
    b: { status: "active", hoursLeft: 5, paidAt: 2 },
    c: { status: "active", hoursLeft: 5, paidAt: 3 },
    d: { status: "refunded", hoursLeft: 10, paidAt: 0 },
  };
  assert.strictEqual(P.pickPackage(bal, 1).id, "a");
  assert.strictEqual(P.pickPackage(bal, 2).id, "b");
  assert.strictEqual(P.pickPackage(bal, 6), null);
  assert.strictEqual(P.pickPackage({}, 1), null);
});

test("пакети: години назад при скасуванні", () => {
  const paid = { method: "package", status: "paid" };
  assert.strictEqual(P.packageHoursBack({ status: "cancelled", cancelledBy: "admin", payment: paid }, LESSON, {}), true);
  assert.strictEqual(P.packageHoursBack({ status: "cancelled", cancelledBy: "student", cancelledSrvAt: LESSON - 30 * H, payment: paid }, LESSON, {}), true);
  assert.strictEqual(P.packageHoursBack({ status: "cancelled", cancelledBy: "student", cancelledSrvAt: LESSON - 10 * H, payment: paid }, LESSON, {}), false);
  assert.strictEqual(P.packageHoursBack({ status: "cancelled", cancelledBy: "reschedule", payment: paid }, LESSON, {}), false);
  assert.strictEqual(P.packageHoursBack({ status: "cancelled", cancelledBy: "admin", payment: { method: "monobank", status: "paid" } }, LESSON, {}), false);
  // лише cancelledBy без самого скасування — урок живий, години не повертаємо
  assert.strictEqual(P.packageHoursBack({ status: "confirmed", cancelledBy: "admin", payment: paid }, LESSON, {}), false);
});

test("пакети: розкладання годин по кількох пакетах", () => {
  const p = (hoursLeft, paidAt) => ({ status: "active", hoursLeft, paidAt });
  assert.deepStrictEqual(P.splitPackages({ a: p(1, 1), b: p(2, 2) }, 2), [{ id: "b", hours: 2 }]);
  assert.deepStrictEqual(P.splitPackages({ a: p(1, 1), b: p(1.5, 2) }, 2), [{ id: "a", hours: 1 }, { id: "b", hours: 1 }]);
  assert.deepStrictEqual(P.splitPackages({ a: p(1, 1) }, 2), []);
});

test("пакети: повернення пропорційно залишку", () => {
  assert.strictEqual(P.packageRefundAmount({ hours: 10, hoursLeft: 10, amount: 5000 }), 5000);
  assert.strictEqual(P.packageRefundAmount({ hours: 10, hoursLeft: 3, amount: 5000 }), 1500);
  assert.strictEqual(P.packageRefundAmount({ hours: 10, hoursLeft: 0, amount: 5000 }), 0);
  assert.deepStrictEqual(P.parsePackageRef(P.buildPackageRef("u1", "h10")), { uid: "u1", packageId: "h10" });
  assert.strictEqual(P.parsePackageRef("id4|u1|x"), null);
});

test("автоповернення при скасуванні учнем увімкнене за замовчуванням, межа 24 год", () => {
  assert.strictEqual(P.normalizeSettings({}).autoRefundStudentCancel, true);
  assert.strictEqual(P.normalizeSettings({ autoRefundStudentCancel: false }).autoRefundStudentCancel, false);
  assert.strictEqual(P.normalizeSettings({}).refundCutoffHours, 24);
  assert.strictEqual(P.refundDueOnStudentCancel(LESSON, LESSON - 24 * H, {}), true);
  assert.strictEqual(P.refundDueOnStudentCancel(LESSON, LESSON - 23.9 * H, {}), false);
});

test("режими: старе enabled=true — обов'язково, за замовчуванням вимкнено", () => {
  assert.strictEqual(P.normalizeSettings({ enabled: true }).mode, "required");
  assert.strictEqual(P.normalizeSettings({}).mode, "off");
  assert.strictEqual(P.normalizeSettings({ mode: "optional", enabled: true }).mode, "optional");
});

test("за бажанням: одне сповіщення, без нагадування і без скасування", () => {
  const OPT = { mode: "optional", enabledAt: 1 };
  assert.strictEqual(plan(bk(), 24, OPT), "notify");
  const notified = bk({ payment: { status: "awaiting", notifiedAt: LESSON - 24 * H } });
  assert.strictEqual(plan(notified, 22, OPT), null);
  assert.strictEqual(plan(notified, 10, OPT), null);
  assert.strictEqual(plan(notified, 0.5, OPT), null);
  // платити можна до самого початку уроку
  assert.strictEqual(P.canStartPayment("u1", bk(), LESSON, LESSON - 1 * H, OPT).ok, true);
});

test("обов'язково для окремого учня — навіть коли загальний режим вимкнено", () => {
  const OFF = { mode: "off" };
  const user = { payRequired: true, payRequiredAt: LESSON - 6 * 24 * H };
  assert.strictEqual(P.planPaymentAction("u1", bk(), LESSON, LESSON - 24 * H, OFF, user).action, "notify");
  assert.strictEqual(P.planPaymentAction("u1", bk(), LESSON, LESSON - 10 * H, OFF, user).action, "cancel");
  assert.strictEqual(P.planPaymentAction("u1", bk(), LESSON, LESSON - 10 * H, OFF, null).action, null);
  // записи до того, як учня позначили — без оплати
  const later = { payRequired: true, payRequiredAt: LESSON - 2 * 24 * H };
  assert.strictEqual(P.planPaymentAction("u1", bk(), LESSON, LESSON - 10 * H, OFF, later).action, null);
  // за бажанням для всіх, але цьому учню — обов'язково
  assert.strictEqual(P.planPaymentAction("u1", bk(), LESSON, LESSON - 10 * H, { mode: "optional", enabledAt: 1 }, user).action, "cancel");
});

test("за бажанням: оплатити можна одразу при записі, за кілька днів до уроку", () => {
  const OPT = { mode: "optional", enabledAt: 1 };
  assert.strictEqual(P.canStartPayment("u1", bk(), LESSON, LESSON - 4 * 24 * H, OPT).ok, true);
  assert.strictEqual(P.canStartPayment("u1", bk(), LESSON, LESSON - 4 * 24 * H, ON).reason, "too-early");
});

test("повернення за пакет: використані уроки за звичайною ціною", () => {
  // 10 год за 9000, звичайна 1000/год, пройшло 3 уроки → 6000
  assert.strictEqual(P.packageRefundAmount({ hours: 10, hoursLeft: 7, amount: 9000, usedValue: 3000 }), 6000);
  assert.strictEqual(P.packageRefundAmount({ hours: 10, hoursLeft: 10, amount: 9000, usedValue: 0 }), 9000);
  // знижка вже «з'їдена» — не менше 0
  assert.strictEqual(P.packageRefundAmount({ hours: 10, hoursLeft: 1, amount: 9000, usedValue: 9500 }), 0);
});
