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
  assert.strictEqual(P.bookingTotal({ price: 600, surcharge: 100 }), 700);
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
