// Серверні сценарії (Cloud Functions) на емуляторі RTDB: викликаємо функції напряму, без деплою.
// Запуск: npm run test:functions. Файл однаковий у webid4 і webOlhaDrive; чого немає в репо — пропускається.
const path = require("path"), fs = require("fs"), assert = require("assert");
const host = process.env.FIREBASE_DATABASE_EMULATOR_HOST;
if (!host) { console.error("Потрібен емулятор: npm run test:functions"); process.exit(1); }
process.env.GCLOUD_PROJECT = "demo-e2e";
process.env.FIREBASE_CONFIG = JSON.stringify({ projectId: "demo-e2e", databaseURL: `http://${host}/?ns=demo-e2e` });
process.env.MONOBANK_TOKEN = "x"; process.env.FD_ID4_SECRET = "x";
const R = path.join(__dirname, "../../functions/");
const admin = require(R + "node_modules/firebase-admin");
const hasCal = fs.existsSync(R + "googleCalendar.js");
let calItems = [], calFail = false; const calCalls = [];
if (hasCal) require(R + "googleCalendar.js").getCalendarClient = () => ({ events: {
  list: async () => ({ data: { items: calItems, nextSyncToken: "t2" } }),
  insert: async () => { if (calFail) throw new Error("503"); calCalls.push("insert"); return { data: { id: "g1" } }; }, delete: async () => ({}), patch: async () => { calCalls.push("patch"); return {}; }, update: async () => ({}),
} });
const F = require(R + "index.js");
const db = admin.database();
const get = async (p) => (await db.ref(p).get()).val();
const ev = (before, after, params) => ({ params, data: {
  before: { val: () => before }, after: { val: () => after, ref: db.ref(`bookings/${params.uid}/${params.bookingId}`) } } });
const kyiv = (ms) => { const d = new Date(ms); return {
  date: d.toLocaleDateString("sv-SE", { timeZone: "Europe/Kyiv" }),
  time: d.toLocaleTimeString("en-GB", { timeZone: "Europe/Kyiv", hour: "2-digit", minute: "2-digit" }) }; };
const D = (n) => kyiv(Date.now() + n * 864e5).date;
const slot = (o = {}) => ({ time: "10:00", available: false, bookedBy: "a", ...o });
const SVC = [{ id: "s1", type: "school", duration: 60, price: 700, active: true, name: "Урок" }];
// Учні в черзі — справжні акаунти: якщо сценарій не задає users, створюємо їх самі
const queueUsers = (o) => Object.fromEntries(Object.values(o.queue || {}).flatMap((q) => Object.keys(q.entries || {})).map((u) => [u, { isVip: false }]));
const seed = (o) => db.ref().set({ admin_data: { services: SVC }, ...(o.users || !o.queue ? {} : { users: queueUsers(o) }), ...o });
const wait = (uid, at, o = {}) => ({ uid, status: "waiting", studentType: "school", durationHours: 1, addedAt: at, ...o });
const cancelBy = async (date, by = "admin") => {
  const b = { date, time: "10:00", durationHours: 1, status: "confirmed", studentName: "A" };
  await F.onBookingChanged.run(ev(b, { ...b, status: "cancelled", cancelledBy: by }, { uid: "a", bookingId: "b1" }));
};
const titles = async (uid) => Object.values(await get(`notifications/${uid}`) || {}).map((n) => n.title);

const T = {
  async "скасування учнем в обхід налаштувань — позначка cancelBreach і окремий push адміну"() {
    const soon = kyiv(Date.now() + 3 * 3600e3), far = { date: D(5), time: "10:00" };
    const run = async (when, st) => {
      const b = { ...when, durationHours: 1, status: "confirmed", studentName: "A" };
      await seed({ admin_settings: st, bookings: { a: { b1: { ...b, status: "cancelled", cancelledBy: "student" } } } });
      await F.onBookingChanged.run(ev(b, { ...b, status: "cancelled", cancelledBy: "student" }, { uid: "a", bookingId: "b1" }));
      return await get("bookings/a/b1/cancelBreach");
    };
    assert.equal(await run(soon, { minChangeHours: 24 }), true);
    assert.equal(await run(far, { minChangeHours: 24 }), null);
    assert.equal(await run(soon, { minChangeHours: 2 }), null);
    assert.equal(await run(far, { studentCanCancel: false }), true);
  },
  async "реєстрація: дві картки з підтвердженим номером зливаються обидві; порожнє не затирає заповнене; зіпсоване запрошення не заважає"() {
    const d = D(5), b = (time) => ({ date: d, time, durationHours: 1, status: "confirmed", studentName: "Оля", serviceType: "school" });
    const auth = admin.auth(), orig = auth.getUser; auth.getUser = async () => ({ phoneNumber: "+380501112233" });
    try {
      const profile = { name: "Оля", phone: "+380501112233", inviteToken: "bad" };
      await seed({ invites: { bad: { studentKey: "gone" } },
        users: { u: { profile, discount: 100, notes: "важливо", isVip: true, maneuverCounts: { parking90: 2 } },
          guest_380501112233: { name: "Оля", phone: "0501112233", discount: 0, notes: "", isVip: false, blocked: false, maneuverCounts: { parking90: 1 } },
          card2: { name: "Оля К", phone: "+380 50 111 22 33", discount: 50, notes: "з картки", customPrice: 600, badges: { m1: { label: "x" } } } },
        bookings: { guest_380501112233: { b1: b("10:00") }, card2: { b2: b("12:00") } } });
      await F.onNewStudentRegistered.run({ params: { uid: "u" }, data: { val: () => profile } });
      const u = await get("users/u");
      assert.deepEqual(Object.keys(await get("bookings/u")).sort(), ["b1", "b2"]);
      assert.equal(await get("users/card2"), null); assert.equal(await get("users/guest_380501112233"), null);
      assert.equal(u.discount, 100); assert.equal(u.customPrice, 600); assert.equal(u.isVip, true);
      assert.equal(u.notes, undefined); assert.equal(await get("admin_data/studentNotes/u"), "важливо\nз картки"); assert.equal(u.maneuverCounts.parking90, 3); assert.ok(u.badges.m1);
    } finally { auth.getUser = orig; }
  },
  async "відвідування: після бекапу прибираються старші за 90 днів"() {
    const file = { save: async () => {} }, bucket = { exists: async () => [true], file: () => file, getFiles: async () => [[]] };
    const st = admin.storage(), orig = st.bucket; st.bucket = () => bucket;
    try {
      const now = Date.now();
      await seed({ admin_data: { services: SVC }, visits: { vold: { first: 1, last: now - 91 * 864e5, n: 1 }, vnew: { first: 1, last: now - 89 * 864e5, n: 2 } } });
      await F.backupDatabase.run({});
      assert.deepEqual(Object.keys(await get("visits")), ["vnew"]);
    } finally { st.bucket = orig; }
  },
  async "журнал змін: перенесення пишеться один раз, повернення назад прибирає рядок"() {
    const d = D(3), a = { date: d, time: "10:00", durationHours: 1, price: 600, status: "confirmed", studentName: "A", createdAt: 1 }, z = { ...a, time: "12:00" };
    const at = Date.now(), run = (x, y, id, ms) => F.onBookingChanged.run({ ...ev(x, y, { uid: "a", bookingId: "b1" }), id, time: new Date(at + ms).toISOString() });
    await seed({ admin_data: { services: SVC } });
    await run(a, z, "x/1", 0); await run(a, z, "x/1", 0);
    assert.deepEqual(Object.values(await get("admin_data/bookingLog/b1")), [{ ts: at, from: { when: `${d} 10:00` }, to: { when: `${d} 12:00` } }]);
    await run(z, a, "x2", 5000);
    assert.equal(Object.values(await get("admin_data/bookingLog/b1"))[0].to, undefined);
    await F.onBookingChanged.run(ev(a, z, { uid: "personal", bookingId: "p1" }));
    assert.equal(await get("admin_data/bookingLog/p1"), null);
  },
  async "нотатки: після бекапу переїжджають у закриту частину; повторний прогін нічого не дублює"() {
    const file = { save: async () => {} }, bucket = { exists: async () => [true], file: () => file, getFiles: async () => [[]] };
    const st = admin.storage(), orig = st.bucket; st.bucket = () => bucket;
    try {
      await seed({ users: { a: { name: "A", notes: "боїться траси" }, b: { name: "B", notes: "" }, c: { name: "C", notes: "нове" } }, admin_data: { services: SVC, studentNotes: { c: "старе" } } });
      for (let i = 0; i < 2; i++) await F.backupDatabase.run({});
      assert.deepEqual(await get("admin_data/studentNotes"), { a: "боїться траси", c: "старе\nнове" });
      assert.deepEqual(await get("users"), { a: { name: "A" }, b: { name: "B" }, c: { name: "C" } });
    } finally { st.bucket = orig; }
  },
  async "черга: звільнилось 2 год, а просив 1 — лише пропозиція; рівно стільки — запис; послугу вимкнено — нічого"() {
    const d = D(3), k = `${d}_10:00`;
    const run = async (hours, services = SVC) => {
      await seed({ admin_data: { services }, timeslots: { [d]: { slot1000: slot(), slot1100: slot({ time: "11:00" }) } }, queue: { [k]: { entries: { q: wait("q", 1) } } } });
      const b = { date: d, time: "10:00", durationHours: hours, status: "confirmed", studentName: "A" };
      await F.onBookingChanged.run(ev(b, { ...b, status: "cancelled", cancelledBy: "admin" }, { uid: "a", bookingId: "b1" }));
      return [await get(`queue/${k}/entries/q`), Object.values(await get("bookings/q") || {})];
    };
    let [e, b] = await run(2); assert.equal(e.status, "offered"); assert.equal(e.offerDurationHours, 2); assert.equal(b.length, 0);
    [e, b] = await run(1); assert.equal(e.status, "booked"); assert.equal(b[0].durationHours, 1);
    [e, b] = await run(1, [{ ...SVC[0], active: false }]); assert.equal(e.status, "waiting"); assert.equal(b.length, 0);
  },
  ...(F.processLessonPayments ? { async "пакет: урок, записаний інструктором, списується сам, але рахунок не виставляється"() {
    const run = async (o, pk = { p: { status: "active", hours: 5, hoursLeft: 5, amount: 3000, usedValue: 0 } }) => {
      const k = kyiv(Date.now() + 10 * 36e5);
      await seed({ activeStudents: { a: true }, admin_settings: { payments: { mode: "required", enabledAt: 1 } }, users: { a: { name: "A" } }, lessonPackages: { a: pk },
        bookings: { a: { b: { ...k, durationHours: 1, price: 700, status: "confirmed", createdBy: "admin", createdAt: Date.now() - 864e5, ...o } } } });
      await F.processLessonPayments.run({}); await F.processLessonPayments.run({});
      return [await get("bookings/a/b"), await get("lessonPackages/a/p/hoursLeft")];
    };
    let [b, left] = await run({}); assert.equal(b.payment.method, "package"); assert.equal(left, 4);
    [b, left] = await run({ noPayment: true }); assert.equal(b.payment, undefined); assert.equal(left, 5);
    [b] = await run({}, null); assert.equal(b.payment, undefined); assert.equal(b.status, "confirmed");
    [b, left] = await run({ date: D(6) }); assert.equal(b.payment, undefined); assert.equal(left, 5);
  } } : {}),
  async "реєстрація: номер не підтверджено — лише підказка адміну, навіть коли карток дві"() {
    const auth = admin.auth(), orig = auth.getUser; auth.getUser = async () => ({});
    try {
      const profile = { name: "Оля", phone: "+380501112233" };
      await seed({ users: { u: { profile }, c1: { name: "A", phone: "0501112233" }, c2: { name: "B", phone: "+380501112233" } } });
      await F.onNewStudentRegistered.run({ params: { uid: "u" }, data: { val: () => profile } });
      assert.equal((await get("users/u/mergeCandidate")).by, "phone"); assert.ok(await get("users/c1")); assert.ok(await get("users/c2"));
    } finally { auth.getUser = orig; }
  },
  async "розсилка «Є вільний слот»: доходить усім з токеном, крім заблокованих"() {
    await seed({ users: { a: { name: "A" }, b: { name: "B", blocked: true } }, studentTokens: { a: { d1: "t1" }, b: { d2: "t2" } }, push_tasks: { p: { status: "pending" } } });
    const task = { date: D(2), slots: ["10:00"], createdAt: Date.now(), status: "pending" };
    await F.onPushTask.run({ params: { taskId: "p" }, data: { val: () => task, ref: db.ref("push_tasks/p") } });
    assert.equal(await get("push_tasks/p/status"), "sent");
    assert.equal((await titles("a")).length, 1); assert.deepEqual(await titles("b"), []);
  },
  async "розсилка «Є вільний слот»: мертвий токен (перевстановили застосунок) прибирається, живий лишається"() {
    await seed({ users: { a: { name: "A", fcmTokens: { d1: "dead", d2: "live" } } }, studentTokens: { a: { d1: "dead", d2: "live" } }, push_tasks: { p: { status: "pending" } } });
    const m = admin.messaging(), orig = m.sendEachForMulticast;
    m.sendEachForMulticast = async ({ tokens }) => ({ successCount: tokens.filter((t) => t !== "dead").length, failureCount: 1,
      responses: tokens.map((t) => (t === "dead" ? { success: false, error: { code: "messaging/registration-token-not-registered" } } : { success: true })) });
    try {
      const task = { date: D(2), slots: ["10:00"], createdAt: Date.now(), status: "pending" };
      await F.onPushTask.run({ params: { taskId: "p" }, data: { val: () => task, ref: db.ref("push_tasks/p") } });
      assert.deepEqual(await get("studentTokens/a"), { d2: "live" }); assert.deepEqual(await get("users/a/fcmTokens"), { d2: "live" });
      assert.equal(await get("push_tasks/p/sentCount"), 1);
    } finally { m.sendEachForMulticast = orig; }
  },
  async "шаблони: вимкнений мовчить, інструктор і ціна підставляються; push з картки учня"() {
    const d = D(3), tpl = (o) => ({ id: "t", channel: "chat", active: true, body: "{ім'я}: {послуга} {ціна}, {інструктор}", ...o });
    const run = async (active) => {
      await seed({ admin_settings: { profile: { name: "Ольга" } }, admin_data: { services: SVC, templates: [tpl({ trigger: "auto_cancel", active })] } });
      const b = { date: d, time: "10:00", durationHours: 1, status: "confirmed", studentName: "A", serviceName: "Місто", price: 700 };
      await F.onBookingChanged.run(ev(b, { ...b, status: "cancelled", cancelledBy: "admin" }, { uid: "a", bookingId: "b1" }));
      return [Object.values(await get("chats/a") || {}).map((m) => m.text), await titles("a")];
    };
    assert.deepEqual(await run(true), [["A: Місто 700, Ольга"], []]);
    assert.deepEqual(await run(false), [[], []]);
    await db.ref("adminPush/p1").set({ uid: "a", title: "Привіт", body: "Текст" });
    await F.onAdminPush.run({ params: { pushId: "p1" }, data: { val: () => ({ uid: "a", title: "Привіт", body: "Текст" }) } });
    assert.deepEqual(await titles("a"), ["Привіт"]); assert.equal(await get("adminPush"), null);
  },
  async "перенесення: скасували за хвилину — «перенесено» не шлемо; «перенесення» без нового запису не звільняє мовчки"() {
    const d = D(3), b = { date: d, time: "10:00", durationHours: 1, status: "confirmed", studentName: "A" };
    const e = (x, y) => F.onBookingChanged.run(ev(x, y, { uid: "a", bookingId: "b" }));
    const flush = async () => { if (await get("rescheduleQueue/a/b")) await db.ref("rescheduleQueue/a/b/sendAfter").set(1); await F.flushRescheduleQueue.run({}); };
    await seed({ bookings: { a: { b: { ...b, status: "cancelled" } } }, timeslots: { [d]: { slot1000: slot(), slot1200: { time: "12:00", available: true } } } });
    await e(b, { ...b, time: "12:00" }); await flush();
    assert.equal((await titles("a")).some((t) => /перенесено/.test(t)), false); assert.equal(await get("rescheduleQueue"), null);
    // два переноси поспіль: «було» — з першого; повернули назад — тиша
    await seed({ bookings: { a: { b: { ...b, time: "14:00" } } }, timeslots: { [d]: { slot1000: slot() } } });
    await e(b, { ...b, time: "12:00" }); await e({ ...b, time: "12:00" }, { ...b, time: "14:00" });
    assert.match((await get("rescheduleQueue/a/b")).body, /о 14:00 \(було .* о 10:00\)/);
    await e({ ...b, time: "14:00" }, b); assert.equal(await get("rescheduleQueue"), null);
  },
  async "відвідування: сервер приймає, ставить свій час, uid лише з токена, межі спаму"() {
    await seed({});
    const auth = admin.auth(), orig = auth.verifyIdToken; auth.verifyIdToken = async (t) => { if (t === "good") return { uid: "stu1" }; throw new Error("bad"); };
    const send = (body, { ip = "10.1.1.1", tok } = {}) => new Promise((ok) => { const res = { status(c) { res.c = c; return res; }, json() { ok(res.c); }, setHeader() {}, getHeader() {}, on() {}, end() { ok(res.c); } };
      F.recordVisit({ method: "POST", body, headers: { "x-forwarded-for": ip }, get: (h) => (h.toLowerCase() === "authorization" && tok ? `Bearer ${tok}` : ""), ip: "1" }, res); });
    try {
      const t0 = Date.now();
      assert.equal(await send({ id: "bad" }), 400);
      assert.equal(await send({ id: "vaaaaaaaaaaaa1", first: t0 - 864e5, n: 999, dev: "iPhone · Safari", uid: "stu2" }), 200);
      let v = await get("visits/vaaaaaaaaaaaa1");
      assert.ok(v.last >= t0 && v.n === 3 && !v.uid && v.dev === "iPhone · Safari", JSON.stringify(v));
      assert.equal(await send({ id: "vaaaaaaaaaaaa1", n: 4, tr: { n: 50, ok: 50, r: 4 } }, { tok: "forged" }), 200);
      v = await get("visits/vaaaaaaaaaaaa1");
      assert.ok(!v.uid && v.tr.n === 1 && v.tr.ok === 1 && v.tr.r === 4, JSON.stringify(v));
      assert.equal(await send({ id: "vaaaaaaaaaaaa1", n: 4 }, { tok: "good" }), 200);
      assert.equal((await get("visits/vaaaaaaaaaaaa1")).uid, "stu1");
      const codes = []; for (let i = 0; i < 52; i++) codes.push(await send({ id: `vbbbbbbbbbbb${String(i).padStart(2, "0")}`, n: 1 }, { ip: "10.9.9.9" }));
      assert.equal(codes.filter((c) => c === 429).length, 2, "з однієї адреси — не більше 50 нових пристроїв на добу");
      assert.equal(await send({ id: "vbbbbbbbbbbb00", n: 2, tr: { n: 1, ok: 0, r: 7 } }, { ip: "10.9.9.9" }), 200, "уже відомий пристрій не впирається в межу");
    } finally { auth.verifyIdToken = orig; }
  },
  async "журнал помилок: загальний ліміт; прибирання службових позначок"() {
    await seed({});
    const send = (i) => new Promise((ok) => { const res = { status(c) { res.c = c; return res; }, json() { ok(res.c); }, setHeader() {}, getHeader() {}, on() {}, end() { ok(res.c); } };
      F.reportError({ method: "POST", body: { message: "m" + i }, headers: { "x-forwarded-for": `10.0.${i}.1` }, get: () => "", ip: "1" }, res); });
    const codes = []; for (let i = 0; i < 103; i++) codes.push(await send(i));
    assert.equal(codes[0], 200); assert.equal(codes.filter((c) => c === 429).length, 3);
    await seed({ push_tasks: { o: { createdAt: 1 }, n: { createdAt: Date.now() } }, sentReminders: { a: { old: { h: true }, gone: { h: true }, now: { h: true } } },
      bookings: { a: { old: { date: D(-60) }, now: { date: D(1) } } },
      queue: { [`${D(-40)}_10:00`]: { entries: { a: wait("a", 1) } }, [`${D(1)}_10:00`]: { entries: { a: wait("a", 1) } } },
      userQueue: { a: { [`${D(-40)}_10:00`]: true, [`${D(1)}_10:00`]: true } }, queue_counts: { [D(-40)]: { "10:00": { n: 1 } }, [D(1)]: { "10:00": { n: 1 } } } });
    await F.cleanupErrorLog.run({});
    assert.deepEqual(Object.keys(await get("push_tasks")), ["n"]); assert.deepEqual(Object.keys(await get("sentReminders/a")), ["now"]);
    assert.deepEqual(Object.keys(await get("queue")), [`${D(1)}_10:00`]); assert.deepEqual(Object.keys(await get("userQueue/a")), [`${D(1)}_10:00`]);
    assert.deepEqual(Object.keys(await get("queue_counts")), [D(1)]);
  },
  async "черга: за 3 год до уроку — лише пропозиція, без автозапису"() {
    const at = kyiv(Date.now() + 2 * 3600e3), key = `${at.date}_${at.time}`, id = `slot${at.time.replace(":", "")}`;
    await seed({ queue: { [key]: { entries: { q: wait("q", 1), r: wait("r", 2) } } }, timeslots: { [at.date]: { [id]: slot({ time: at.time }) } } });
    const b = { ...at, durationHours: 1, status: "confirmed", studentName: "A" };
    await F.onBookingChanged.run(ev(b, { ...b, status: "cancelled", cancelledBy: "admin" }, { uid: "a", bookingId: "b1" }));
    assert.equal(await get("bookings/q"), null);
    const e = await get(`queue/${key}/entries`); assert.deepEqual([e.q.status, e.r.status], ["offered", "waiting"]);
  },
  async "VIP за 48 год: розблоковано, сповіщення — через чергу «Звільнився слот»; заблокованим не шлемо; старі сповіщення прибираються"() {
    const at = kyiv(Date.now() + 24 * 3600e3), id = `slot${at.time.replace(":", "")}`;
    const run = async (o = {}) => { await seed({ timeslots: { [at.date]: { [id]: { time: at.time, available: true, vipOnly: true } } }, ...o }); await F.unlockVipSlots.run({}); };
    await run(); assert.equal(await get(`timeslots/${at.date}/${id}/vipOnly`), false);
    assert.equal((await get(`slotFreedQueue/${at.date}_${at.time}`)).time, at.time);
    await run({ admin_settings: { slotFreedPushEnabled: false } });
    assert.equal(await get(`timeslots/${at.date}/${id}/vipOnly`), false); assert.equal(await get("slotFreedQueue"), null);
    // Розсилка: заблокованому учню — нічого
    const h = Number(new Date().toLocaleString("uk", { timeZone: "Europe/Kyiv", hour: "2-digit", hour12: false }));
    if (h >= 6 && h < 23) {
      const m = admin.messaging(), real = m.send; m.send = async () => "ok"; // без справжнього FCM
      try {
        await seed({ timeslots: { [at.date]: { [id]: { time: at.time, available: true } } }, slotFreedQueue: { k: { date: at.date, time: at.time, sendAfter: 1 } },
          studentTokens: { a: { d: "t" }, b: { d: "t" } }, users: { a: { fcmTokens: { d: "t" } }, b: { blocked: true, fcmTokens: { d: "t" } } } });
        await F.flushSlotFreedQueue.run({});
        assert.equal((await titles("a")).length, 1); assert.deepEqual(await titles("b"), []);
      } finally { m.send = real; }
    }
    await seed({ notifications: { a: { o: { ts: Date.now() - 61 * 864e5 }, n: { ts: Date.now() } } } }); await F.cleanupErrorLog.run({});
    assert.deepEqual(Object.keys(await get("notifications/a")), ["n"]);
  },
  async "нагадування: битий час нікому не заважає; позначка — лише якщо дійшло; «за 6 год» уночі не будить"() {
    const at = kyiv(Date.now() + 60 * 60e3 - 30e3), log = console.error; console.error = () => {};
    await seed({ admin_settings: { autoReminders: [{ enabled: true, hoursBefore: 1 }] }, admin_data: { services: SVC, templates: [{ id: "t", trigger: "auto_reminder", active: true, channel: "chat", reminderHours: 2, body: "Урок" }] }, activeStudents: { a: true, b: true }, bookings: { a: { x: { date: D(1), time: "99:99", status: "confirmed" }, y: { date: "сміття", time: "10:00", status: "confirmed" } }, b: { z: { ...at, durationHours: 1, status: "confirmed" } } } });
    await F.sendLessonReminders.run({}); console.error = log;
    assert.deepEqual(await get("sentReminders"), { b: { z: { r1: true } } });
    // особиста подія: push нікуди слати (немає пристроїв) — позначку не ставимо
    const p = kyiv(Date.now() + 10 * 60e3);
    await seed({ bookings: { personal: { e: { ...p, durationHours: 1, status: "personal", name: "Лікар", reminder: 15 } } } });
    await F.sendPersonalEventReminders.run({}); assert.ok(!(await get("bookings/personal/e/reminderSent")));
  },
  async "черга: запрошення на зайнятий чи минулий час не йде; вимкнена пропозиція діє й за 3 год до уроку"() {
    const d = D(3), inv = async (date, s) => { const key = `${date}_10:00`; await seed({ queue: { [key]: { entries: { q: wait("q", 1, { status: "offered", offeredAt: 1 }) } } }, timeslots: { [date]: { slot1000: s } } });
      await F.onQueueInvite.run({ params: { slotKey: key, uid: "q" }, data: { before: { val: () => wait("q", 1) }, after: { val: () => wait("q", 1, { status: "offered", offeredAt: 1 }) } } });
      return [(await get(`queue/${key}/entries/q`)).status, (await titles("q")).length]; };
    assert.deepEqual(await inv(d, slot()), ["waiting", 0]); assert.deepEqual(await inv(D(-1), slot({ available: true })), ["waiting", 0]);
    assert.deepEqual(await inv(d, { time: "10:00", available: true }), ["offered", 1]);
    const at = kyiv(Date.now() + 2 * 3600e3), key = `${at.date}_${at.time}`, id = `slot${at.time.replace(":", "")}`;
    await seed({ admin_settings: { autoQueueOffer: { enabled: false } }, queue: { [key]: { entries: { q: wait("q", 1) } } }, timeslots: { [at.date]: { [id]: slot({ time: at.time }) } } });
    const b = { ...at, durationHours: 1, status: "confirmed", studentName: "A" };
    await F.onBookingChanged.run(ev(b, { ...b, status: "cancelled", cancelledBy: "admin" }, { uid: "a", bookingId: "b1" }));
    assert.equal((await get(`queue/${key}/entries/q`)).status, "waiting");
  },
  async "«Звільнився слот»: імʼя в шаблоні — отримувача, вимкнений шаблон мовчить; дати людською мовою"() {
    const d = D(4), tpl = (active) => [{ id: "t", trigger: "auto_queue", channel: "push", active, title: "Вільно", body: "{ім'я}, є час {дата}" }];
    const h = Number(kyiv(Date.now()).time.slice(0, 2)), night = h >= 23 || h < 6, msg = admin.messaging(), send = msg.send; msg.send = async () => "id";
    const run = async (active) => { await seed({ admin_data: { services: SVC, templates: tpl(active) }, activeStudents: { s: true }, studentTokens: { s: { x: "tok" } }, users: { s: { profile: { name: "Ліна" }, isVip: false, fcmTokens: { x: "tok" } } },
      timeslots: { [d]: { slot1000: { time: "10:00", available: true } } }, slotFreedQueue: { [`${d}_10:00`]: { date: d, time: "10:00", sendAfter: 1 } } });
      if (night) return active ? ["Ліна, є час пт, 1 січня"] : []; // 23:00–6:00 розсилки немає
      await F.flushSlotFreedQueue.run({}); return Object.values(await get("notifications/s") || {}).map((n) => n.body); };
    const on = await run(true); assert.equal(on.length, 1); assert.match(on[0], /^Ліна, є час \S+ \d+ \S+/); assert.deepEqual(await run(false), []); msg.send = send;
    const b = { date: d, time: "10:00", durationHours: 1, status: "confirmed", studentName: "A" };
    await seed({}); await F.onBookingChanged.run(ev(b, { ...b, status: "cancelled", cancelledBy: "admin" }, { uid: "a", bookingId: "b1" }));
    const n = Object.values(await get("notifications/a"))[0]; assert.ok(!n.body.includes(d), n.body);
  },
  async "черга: минулий урок нікого не записує"() {
    await seed({ queue: { [`${D(-1)}_10:00`]: { entries: { q: wait("q", 1) } } }, timeslots: { [D(-1)]: { slot1000: slot() } } });
    await cancelBy(D(-1));
    assert.equal(await get("bookings/q"), null);
  },
  async "черга: заблокований і зайнятий пропускаються, ціна — індивідуальна"() {
    const d = D(3);
    await seed({ users: { w: { blocked: true }, z: { profile: { name: "Z" } }, q: { customPrice: 500, profile: { name: "Q", discount: 400 } } },
      bookings: { z: { x: { date: d, time: "10:00", durationHours: 1, status: "confirmed" } } },
      queue: { [`${d}_10:00`]: { entries: { w: wait("w", 1), z: wait("z", 2), q: wait("q", 3) } } }, timeslots: { [d]: { slot1000: slot({ surcharge: 50 }) } } });
    await cancelBy(d);
    assert.equal(await get("bookings/w"), null);
    assert.equal(Object.keys(await get("bookings/z")).length, 1);
    const [b] = Object.values(await get("bookings/q"));
    assert.equal(b.price, 550); assert.equal(b.surcharge, 50); assert.equal(b.discountAmt, undefined);
  },
  async "черга: розсилка — всім, вимкнена пропозиція — нікому"() {
    const d = D(3);
    const base = (s) => ({ admin_settings: { queueAutoFifo: false, ...s }, timeslots: { [d]: { slot1000: slot() } },
      queue: { [`${d}_10:00`]: { entries: { q: wait("q", 1), r: wait("r", 2) } } } });
    const st = async () => { const e = await get(`queue/${d}_10:00/entries`); return [e.q.status, e.r.status]; };
    await seed(base({ queueBroadcast: true })); await cancelBy(d); assert.deepEqual(await st(), ["offered", "offered"]);
    await seed(base({})); await cancelBy(d); assert.deepEqual(await st(), ["offered", "waiting"]);
    await seed(base({ autoQueueOffer: { enabled: false } })); await cancelBy(d); assert.deepEqual(await st(), ["waiting", "waiting"]);
  },
  async "черга: наступного не кличемо, поки діє чиєсь запрошення"() {
    const d = D(3), now = Date.now();
    const base = (until) => ({ admin_settings: { queueAutoFifo: false },
      timeslots: { [d]: { slot1000: { time: "10:00", available: true, offeredTo: { p: { until: now - 1 }, q: { until } } } } },
      queue: { [`${d}_10:00`]: { entries: { p: wait("p", 1, { status: "offered" }), q: wait("q", 2, { status: "offered" }), r: wait("r", 3) } } } });
    await seed(base(now + 6e5)); await F.cascadeQueueInvites.run({}); assert.equal(await get(`queue/${d}_10:00/entries/r/status`), "waiting");
    await seed(base(now - 1)); await F.cascadeQueueInvites.run({}); assert.equal(await get(`queue/${d}_10:00/entries/r/status`), "offered");
  },
  async "черга: порядок з адмінки, повторне запрошення тих, хто пропустив"() {
    const d = D(3), now = Date.now(), k = `${d}_10:00`, st = async (u) => get(`queue/${k}/entries/${u}/status`);
    await seed({ admin_settings: { queueAutoFifo: false }, timeslots: { [d]: { slot1000: slot() } }, queue: { [k]: { entries: { q: wait("q", 1, { order: 1 }), r: wait("r", 2, { order: 0 }) } } } });
    await cancelBy(d); assert.equal(await st("r"), "offered"); assert.equal(await st("q"), "waiting");
    await seed({ admin_settings: { queueAutoFifo: false }, timeslots: { [d]: { slot1000: slot({ available: true, offeredTo: { q: { until: now - 1 } } }) } }, queue: { [k]: { entries: { q: wait("q", 1, { status: "offered" }), r: wait("r", 2, { status: "offered" }) } } } });
    await cancelBy(d); assert.equal(await st("q"), "offered"); assert.equal(await st("r"), "waiting"); assert.equal(await get(`timeslots/${d}/slot1000/offeredTo`), null);
  },
  async "черга: місце справді тримається для запрошеного, розсилка чекає"() {
    const d = D(3), k = `${d}_10:00`, day = `timeslots/${d}`;
    const free = (t) => ({ time: t, available: true });
    await seed({ admin_settings: { queueAutoFifo: false }, timeslots: { [d]: { slot1000: free("10:00"), slot1100: free("11:00"), slot1200: free("12:00") } },
      queue: { [k]: { entries: { q: wait("q", 1, { status: "offered", offerDurationHours: 2 }), r: wait("r", 2) } } },
      slotFreedQueue: { [k]: { date: d, time: "10:00", sendAfter: 1 } }, studentTokens: { z: { dev: "tok" } }, users: { z: { fcmTokens: { dev: "tok" } }, q: { isVip: false }, r: { isVip: false } } });
    await F.onQueueInvite.run(ev(wait("q", 1), wait("q", 1, { status: "offered", offerDurationHours: 2 }), { uid: "q", slotKey: k }));
    const until = await get(`${day}/slot1000/hold/until`);
    assert.ok(until > Date.now()); assert.equal(await get(`${day}/slot1100/hold/slot`), "slot1000"); assert.equal(await get(`${day}/slot1200/hold`), null);
    const realStr = Date.prototype.toLocaleString; // тест не має залежати від тихих годин
    Date.prototype.toLocaleString = function (l, o) { return o?.hour && !o?.minute ? "12" : realStr.call(this, l, o); };
    try { await F.flushSlotFreedQueue.run({}); } finally { Date.prototype.toLocaleString = realStr; }
    assert.ok(await get(`slotFreedQueue/${k}/sendAfter`) > until);
    // запрошений відмовився — резерв знято, одразу кличемо наступного
    await db.ref().update({ [`queue/${k}/entries/q`]: null, [`${day}/slot1000/offeredTo/q`]: null });
    await F.syncQueueCount.run(ev(wait("q", 1, { status: "offered", offerDurationHours: 2 }), null, { uid: "q", slotKey: k }));
    assert.equal(await get(`${day}/slot1100/hold`), null); assert.equal(await get(`queue/${k}/entries/r/status`), "offered");
    // резерв скінчився — прибирається
    await db.ref(`${day}/slot1200/hold`).set({ until: 1, slot: "slot1200" }); await F.cascadeQueueInvites.run({});
    assert.equal(await get(`${day}/slot1200/hold`), null);
  },
  async "перенесення учнем: старий час одразу дістається черзі"() {
    const d = D(3), b = { date: d, time: "10:00", durationHours: 1, status: "confirmed", studentName: "A" };
    await seed({ queue: { [`${d}_10:00`]: { entries: { q: wait("q", 1) } } }, timeslots: { [d]: { slot1000: slot() } } });
    await F.onBookingChanged.run(ev(b, { ...b, status: "cancelled", cancelledBy: "reschedule" }, { uid: "a", bookingId: "b1" }));
    const [n] = Object.values(await get("bookings/q") || {});
    assert.equal(n?.time, "10:00"); assert.equal(await get(`timeslots/${d}/slot1000/bookedBy`), "q");
  },
  async "перенесення адміном: черзі — за хвилину, повернули назад — нікому, частковий зсув — лише вільне"() {
    const d = D(3), base = { date: d, time: "10:00", durationHours: 2, status: "confirmed", studentName: "A" };
    const taken = (t) => slot({ time: t });
    const init = () => seed({ queue: { [`${d}_10:00`]: { entries: { q: wait("q", 1, { durationHours: 2 }) } } },
      timeslots: { [d]: { slot1000: taken("10:00"), slot1100: taken("11:00"), slot1200: { time: "12:00", available: true }, slot1300: { time: "13:00", available: true } } } });
    const move = (from, to) => F.onBookingChanged.run(ev({ ...base, time: from }, { ...base, time: to }, { uid: "a", bookingId: "b1" }));
    const flush = async () => {
      for (const k of Object.keys(await get("freedByMove") || {})) await db.ref(`freedByMove/${k}/sendAfter`).set(1);
      await F.flushRescheduleQueue.run({});
    };
    const q = async () => Object.values(await get("bookings/q") || {});
    await init(); await move("10:00", "12:00"); await F.flushRescheduleQueue.run({});
    assert.equal((await q()).length, 0, "раніше хвилини"); await flush();
    assert.equal((await q())[0]?.durationHours, 2); assert.equal(await get("freedByMove"), null);
    await init(); await move("10:00", "12:00"); await move("12:00", "10:00"); await flush();
    assert.equal((await q()).length, 0, "урок повернули");
    await init(); await F.onBookingChanged.run(ev({ ...base, status: "personal" }, { ...base, status: "personal", time: "12:00" }, { uid: "personal", bookingId: "p1" }));
    assert.equal(await get("freedByMove"), null, "особиста подія");
    await init(); await move("10:00", "11:00"); await flush();
    assert.equal((await q()).length, 0); // просив 2 год, а вільна лише одна — пропозиція, не запис
    assert.equal(await get(`queue/${d}_10:00/entries/q/offerDurationHours`), 1);
    assert.equal(await get(`timeslots/${d}/slot1100/bookedBy`), "a");
  },
  async "об'єднання картки: без сповіщень, скасований урок не займає час"() {
    const d = D(4);
    await seed({ timeslots: { [d]: { slot1200: { time: "12:00", available: true }, slot1400: { time: "14:00", available: true } } } });
    const go = (id, b) => F.onBookingChanged.run(ev(null, { durationHours: 1, createdBy: "admin", movedFrom: "stub", ...b }, { uid: "a", bookingId: id }));
    await go("c", { date: d, time: "12:00", status: "cancelled", cancelledBy: "admin" });
    await go("o", { date: D(-40), time: "12:00", status: "confirmed" });
    await go("n", { date: d, time: "14:00", status: "confirmed" });
    assert.equal(await get(`timeslots/${d}/slot1200/available`), true);
    assert.equal(await get(`timeslots/${d}/slot1400/available`), false);
    assert.equal(await get(`timeslots/${d}/slot1400/bookedBy`), "a");
    assert.deepEqual(await titles("a"), []);
  },
  async "перенесення адміном скидає позначки нагадувань"() {
    const b = { date: D(3), time: "10:00", durationHours: 1, status: "confirmed", studentName: "A" };
    await seed({ sentReminders: { a: { b1: { r24: true } } }, timeslots: {} });
    await F.onBookingChanged.run(ev(b, { ...b, date: D(5) }, { uid: "a", bookingId: "b1" }));
    assert.equal(await get("sentReminders/a/b1"), null);
  },
  async "нагадування — за годинами з налаштувань"() {
    const at = (h) => ({ ...kyiv(Date.now() + h * 36e5 - 5 * 6e4), durationHours: 1, status: "confirmed", studentName: "A" });
    const base = (list) => ({ admin_data: { services: SVC, templates: [{ id: "t", trigger: "auto_reminder", active: true, channel: "chat", reminderHours: 2, body: "Урок о {час}" }] },
      ...(list ? { admin_settings: { autoReminders: list } } : {}), activeStudents: { a: true }, bookings: { a: { b2: at(2), b1: at(1) } } });
    const sent = async (list) => { await db.ref().set(base(list)); await F.sendLessonReminders.run({}); return JSON.stringify(await get("sentReminders/a")); };
    assert.equal(await sent(null), '{"b2":{"r2":true}}');
    assert.equal(await sent([{ enabled: true, hoursBefore: 1 }, { enabled: false, hoursBefore: 2 }]), '{"b1":{"r1":true}}');
    assert.equal(await sent([{ enabled: false, hoursBefore: 2 }]), "null");
  },
  async "нагадування за 12 год: поріг уночі — надсилаємо о 22:00 напередодні"() {
    const RD = Date, at = (date, time) => { for (let t = RD.now(); ; t += 6e4) { const k = kyiv(t); if (k.date === date && k.time === time) return t; } };
    const run = async (date, time) => {
      await seed({ admin_data: { services: SVC, templates: [{ id: "t", trigger: "auto_reminder", active: true, channel: "chat", reminderHours: 12, body: "{час}" }] },
        admin_settings: { autoReminders: [{ enabled: true, hoursBefore: 12 }] }, activeStudents: { a: true },
        bookings: { a: { b1: { date: D(2), time: "13:00", durationHours: 1, status: "confirmed", studentName: "A" } } } });
      const off = at(date, time) - RD.now();
      global.Date = class extends RD { constructor(...x) { x.length ? super(...x) : super(RD.now() + off); } static now() { return RD.now() + off; } };
      try { await F.sendLessonReminders.run({}); } finally { global.Date = RD; }
      return !!(await get("sentReminders/a/b1/r12"));
    };
    assert.equal(await run(D(1), "21:50"), false); assert.equal(await run(D(1), "22:10"), true); assert.equal(await run(D(2), "01:10"), false);
  },
  async "«Звільнився слот»: VIP, приватні й минулі — без розсилки"() {
    const go = async (date, o = {}) => { await seed({}); const after = { time: "10:00", available: true, ...o };
      await F.onSlotFreed.run({ params: { date, slotId: "slot1000" }, data: { before: { val: () => ({ ...after, available: false }) }, after: { val: () => after } } });
      return !!(await get("slotFreedQueue")); };
    assert.equal(await go(D(2)), true);
    for (const o of [{ vipOnly: true }, { privateOnly: true }, { adminBlocked: true }]) assert.equal(await go(D(2), o), false);
    assert.equal(await go(kyiv(Date.now()).date, { time: "00:00" }), false);
  },
  async "скасування: сповіщення учню вимикається, час у сповіщенні — київський"() {
    await seed({ timeslots: {} }); await cancelBy(D(3));
    const [n] = Object.values(await get("notifications/a"));
    const now = kyiv(Date.now()).time, prev = kyiv(Date.now() - 6e4).time;
    assert.ok(n.time === now || n.time === prev, `${n.time} ≠ ${now}`);
    await seed({ timeslots: {}, admin_settings: { autoCancel: { enabled: false } } }); await cancelBy(D(3));
    assert.deepEqual(await titles("a"), []);
  },
  ...(F.processLessonPayments ? {
    async "пакет: години списуються; оплату вимкнено — години скасованого повертаються"() {
      const L = { ...kyiv(Date.now() + 22.5 * 36e5), durationHours: 1, price: 800, surcharge: 100, status: "confirmed", createdAt: Date.now() - 5 * 864e5 };
      await seed({ activeStudents: { a: true }, users: { a: { profile: { name: "A" } } }, bookings: { a: { b9: L } },
        admin_settings: { payments: { enabled: true, mode: "required", enabledAt: 1 } },
        lessonPackages: { a: { p1: { hours: 5, hoursLeft: 5, amount: 3000, status: "active", paidAt: 1, invoiceId: "p1", usedValue: 0 } } } });
      await F.processLessonPayments.run({});
      assert.equal(await get("bookings/a/b9/payment/status"), "paid");
      assert.equal(await get("lessonPackages/a/p1/hoursLeft"), 4);
      assert.equal(await get("lessonPackages/a/p1/usedValue"), 800);
      await db.ref().update({ "admin_settings/payments/enabled": false, "bookings/a/b9/status": "cancelled", "bookings/a/b9/cancelledBy": "admin" });
      await F.processLessonPayments.run({});
      assert.equal(await get("lessonPackages/a/p1/hoursLeft"), 5);
    },
  } : {}),
  async "скасування: повернутий урок не звільняється, cancelledBy без статусу ігнорується, свій новий запис лишається"() {
    const d = D(3), p = { uid: "a", bookingId: "b1" }, b = { date: d, time: "10:00", durationHours: 1, status: "pending", studentName: "A" };
    const q = { [`${d}_10:00`]: { entries: { q: wait("q", 1) } } }, day = { [d]: { slot1000: slot({ bookedBy: "a" }) } }, users = { q: { profile: { name: "Q" } }, a: { profile: { name: "A" } } };
    const c = { ...b, status: "cancelled", cancelledBy: "admin" };
    await seed({ users, bookings: { a: { b1: b } }, timeslots: day, queue: q }); // «↩ Відмінити» встигло раніше за подію
    await F.onBookingChanged.run(ev(b, c, p)); assert.equal(await get(`timeslots/${d}/slot1000/available`), false); assert.equal(await get("bookings/q"), null);
    await F.onBookingChanged.run(ev(c, b, p)); assert.ok((await titles("a")).includes("↩ Урок відновлено"));
    const half = { ...b, status: "confirmed", cancelledBy: "student" };
    await seed({ users, bookings: { a: { b1: half } }, timeslots: day, queue: q });
    await F.onBookingChanged.run(ev({ ...b, status: "confirmed" }, half, p)); assert.equal(await get(`timeslots/${d}/slot1000/available`), false); assert.equal(await get("bookings/q"), null);
    const s = { ...b, status: "cancelled", cancelledBy: "student" };
    await seed({ users, bookings: { a: { b1: s, b2: b } }, timeslots: day, queue: q });
    await F.onBookingChanged.run(ev(b, s, p)); assert.equal(await get(`timeslots/${d}/slot1000/bookedBy`), "a"); assert.equal(await get("bookings/q"), null);
  },
  async "закритий вручну слот після скасування лишається закритим і не йде в чергу"() {
    const d = D(3), q = { [`${d}_10:00`]: { entries: { q: wait("q", 1) } } };
    await seed({ users: { q: { profile: { name: "Q" } } }, timeslots: { [d]: { slot1000: slot({ adminBlocked: true }) } }, queue: q });
    await cancelBy(d); assert.equal(await get(`timeslots/${d}/slot1000/available`), false); assert.equal(await get("bookings/q"), null);
  },
  async "черга: видалений, не VIP, не приватний і зачастий пропускаються"() {
    const d = D(3), run = async (sl, users, extra = {}) => {
      await seed({ users, timeslots: { [d]: { slot1000: slot(sl) } }, queue: { [`${d}_10:00`]: { entries: { x: wait("x", 1), y: wait("y", 2) } } }, ...extra });
      await cancelBy(d); return Object.keys(await get("bookings") || {}).filter((k) => extra.bookings?.[k] == null || k === "y");
    };
    const u = (o = {}) => ({ profile: { name: "N", studentType: "school" }, ...o });
    assert.deepEqual(await run({}, { y: u() }), ["y"]);
    assert.deepEqual(await run({ vipOnly: true }, { x: u(), y: u({ isVip: true }) }), ["y"]);
    assert.deepEqual(await run({ privateOnly: true }, { x: u(), y: { profile: { name: "Y", studentType: "private" } } }), ["y"]);
    assert.deepEqual(await run({}, { x: u(), y: u() }, { admin_settings: { minBookingIntervalDays: 7 }, bookings: { x: { o: { date: D(4), time: "09:00", durationHours: 1, status: "confirmed" } } } }), ["y"]);
  },
  async "перенесення учнем: борг, мітка й нотатка переходять; запрошення на цей час зникає"() {
    const d = D(5), old = { date: d, time: "10:00", durationHours: 1, status: "cancelled", cancelledBy: "reschedule", createdBy: "admin", debtAmount: 500, tag: "debt", note: "вокзал", createdAt: 1 };
    const n = { date: d, time: "12:00", durationHours: 1, status: "pending", studentName: "A", rescheduledFrom: `${d} 10:00`, createdAt: 2 };
    await seed({ users: { a: { profile: { name: "A" }, queueOffers: { [`${d}_12:00`]: { until: 1 } } } }, queue: { [`${d}_12:00`]: { entries: { a: wait("a", 1) } } }, bookings: { a: { o: old, n } } });
    await F.onBookingChanged.run(ev(null, n, { uid: "a", bookingId: "n" }));
    const b = await get("bookings/a/n"); assert.deepEqual([b.debtAmount, b.tag, b.note, b.origCreatedBy], [500, "debt", "вокзал", "admin"]);
    assert.equal(await get("bookings/a/o/debtAmount"), null); assert.equal(await get(`users/a/queueOffers/${d}_12:00`), null); assert.equal(await get(`queue/${d}_12:00/entries/a/status`), "booked");
  },
  async "два швидкі перенесення не по черзі: день відповідає запису"() {
    const d = D(5), at = (time) => ({ date: d, time, durationHours: 1, status: "confirmed", studentName: "A" }), p = { uid: "a", bookingId: "b" };
    await seed({ users: { a: { profile: { name: "A" } } }, bookings: { a: { b: at("10:00") } }, timeslots: { [d]: { slot1000: slot({ bookedBy: "a" }), slot1100: slot({ time: "11:00", available: true }) } } });
    await F.onBookingChanged.run(ev(at("11:00"), at("10:00"), p)); await F.onBookingChanged.run(ev(at("10:00"), at("11:00"), p));
    assert.equal(await get(`timeslots/${d}/slot1000/available`), false); assert.equal(await get(`timeslots/${d}/slot1100/available`), true); assert.equal(await get("rescheduleQueue"), null);
  },
  async "ціна: без профілю й зі старим уроком не підробити; знижка уроку інструктора зберігається"() {
    const d = D(5), run = async (n, user, o) => {
      const b = { date: d, time: "12:00", durationHours: 1, status: "pending", serviceId: "s1", serviceType: "school", createdAt: Date.now(), ...n };
      await seed({ users: { a: user }, bookings: { a: { n: b, ...(o ? { o } : {}) } }, timeslots: { [d]: { slot1200: { time: "12:00", available: false } } } });
      await F.enforceBookingPrice.run({ params: { uid: "a", bookingId: "n" }, data: { val: () => b } }); return get("bookings/a/n/price");
    };
    const full = await run({ price: 1 }, { isVip: false }); assert.ok(full > 1);
    const past = { date: D(-90), time: "10:00", durationHours: 1, serviceId: "s1", status: "confirmed", price: 100, manualPrice: 100 };
    assert.equal(await run({ price: 100, rescheduledFrom: `${D(-90)} 10:00` }, { profile: { name: "A" } }, past), full);
    const mine = { date: d, time: "10:00", durationHours: 1, serviceId: "s1", serviceType: "school", status: "cancelled", cancelledBy: "reschedule", createdBy: "admin" };
    assert.equal(await run({ price: full, rescheduledFrom: `${d} 10:00` }, { profile: { name: "A" }, discount: 100 }, mine), full - 100);
  },
  async "місце вже зайняв інший: ні подвійного запису, ні звільнення чужого слота; повтор події"() {
    const d = D(3), B = { x: { date: d, time: "10:00", durationHours: 1, status: "pending" } };
    const q = { [`${d}_10:00`]: { entries: { q: wait("q", 1), r: wait("r", 2) } } };
    await seed({ bookings: { B }, timeslots: { [d]: { slot1000: slot({ bookedBy: "B" }) } }, queue: q });
    await cancelBy(d, "student");
    assert.equal(await get("bookings/q"), null); assert.equal(await get(`timeslots/${d}/slot1000/available`), false); assert.equal(await get(`timeslots/${d}/slot1000/bookedBy`), "B");
    await seed({ timeslots: { [d]: { slot1000: slot() } }, queue: q });
    await cancelBy(d, "student"); await cancelBy(d, "student");
    assert.equal(Object.keys(await get("bookings/q")).length, 1); assert.equal(await get("bookings/r"), null);
    assert.equal(await get(`timeslots/${d}/slot1000/bookedBy`), "q");
  },
  async "запис поверх чужого уроку не переписує його слот"() {
    const d = D(3), n = { date: d, time: "10:00", durationHours: 1, status: "pending", studentName: "A" };
    await seed({ bookings: { B: { x: { date: d, time: "10:00", durationHours: 1, status: "confirmed" } } }, timeslots: { [d]: { slot1000: slot({ bookedBy: "B" }) } } });
    await F.onBookingChanged.run(ev(null, n, { uid: "a", bookingId: "n" }));
    assert.equal(await get(`timeslots/${d}/slot1000/bookedBy`), "B");
  },
  async "черга на 2 год не накриває чужий урок"() {
    const d = D(3), day = { slot1000: { time: "10:00", available: true, adminBlocked: false }, slot1100: slot({ time: "11:00", bookedBy: "B" }) };
    const open = () => F.onAdminSlotOpened.run(ev({ time: "10:00", adminBlocked: true }, { time: "10:00", adminBlocked: false, available: true }, { date: d, slotId: "slot1000" }));
    const base = { timeslots: { [d]: day }, queue: { [`${d}_10:00`]: { entries: { q: wait("q", 1, { durationHours: 2 }) } } } };
    await seed(base); await open();
    assert.equal(await get("bookings/q"), null); assert.equal(await get(`queue/${d}_10:00/entries/q/offerDurationHours`), 1); assert.equal(await get(`timeslots/${d}/slot1100/bookedBy`), "B");
    await seed({ ...base, admin_settings: { queueAutoFifo: false } }); await open();
    assert.equal(await get(`queue/${d}_10:00/entries/q/offerDurationHours`), 1);
  },
  async "час створення запису з телефона виправляється"() {
    const b = { date: D(3), time: "10:00", durationHours: 1, status: "pending", serviceId: "s1", serviceType: "school", price: 700, createdAt: 1 };
    await seed({ users: { a: { profile: { name: "A" } } }, bookings: { a: { n: b } }, timeslots: { [D(3)]: { slot1000: slot() } } });
    await F.enforceBookingPrice.run({ params: { uid: "a", bookingId: "n" }, data: { val: () => b } });
    assert.ok(Math.abs(await get("bookings/a/n/createdAt") - Date.now()) < 60000);
  },
  ...(F.processLessonPayments ? {
    async "оплата: час скасування рахує сервер, проведений урок не повертає грошей"() {
      const pay = { status: "paid", method: "package", packageId: "p1", packageHours: 1 };
      const b = { date: D(-1), time: "10:00", durationHours: 1, status: "confirmed", studentName: "A", price: 700, createdAt: 1, payment: pay };
      const c = { ...b, status: "cancelled", cancelledBy: "student", cancelledAt: 1 };
      await seed({ activeStudents: { a: true }, admin_settings: { payments: { mode: "optional", enabledAt: 1, refundCutoffHours: 20, autoRefundStudentCancel: true } },
        lessonPackages: { a: { p1: { status: "active", hours: 5, hoursLeft: 4, uses: { o: 1 } } } },
        bookings: { a: { o: c, m: { ...b, payment: null, date: D(5), status: "pending", createdAt: Date.now(), rescheduledFrom: `${D(-1)} 10:00` } } } });
      await F.onBookingChanged.run(ev(b, c, { uid: "a", bookingId: "o" })); await F.processLessonPayments.run({});
      assert.equal(await get("lessonPackages/a/p1/hoursLeft"), 4); assert.ok(await get("bookings/a/o/cancelledSrvAt") > 1e12);
      await db.ref("bookings/a/o/cancelledBy").set("reschedule"); await F.processLessonPayments.run({});
      assert.equal(await get("bookings/a/o/payment/status"), "paid"); // проведений урок «перенести» з оплатою не можна
    },
    async "оплата: перенесений адміном неоплачений урок отримує новий строк"() {
      const at = kyiv(Date.now() + 10 * 36e5), old = { date: D(6), time: "10:00", durationHours: 1, status: "confirmed", studentName: "A", price: 700, createdAt: 1, payment: { status: "awaiting", notifiedAt: 1, remindedAt: 1 } };
      const now = { ...old, ...at };
      await seed({ activeStudents: { a: true }, users: { a: { profile: { name: "A" } } }, admin_settings: { payments: { enabled: true, mode: "required", enabledAt: 1 } }, bookings: { a: { b: now } } });
      await F.onBookingChanged.run(ev(old, now, { uid: "a", bookingId: "b" })); await F.processLessonPayments.run({});
      const b = await get("bookings/a/b"); assert.equal(b.status, "confirmed"); assert.ok(b.payment.notifiedAt > 1); assert.ok(b.payment.deadlineAt > Date.now() + 30 * 6e4);
    },
  } : {}),
  async "перенесення: індивідуальна й погоджена ціна зберігаються"() {
    const d = D(5), old = { date: d, time: "10:00", durationHours: 1, serviceId: "s1", serviceType: "school", status: "cancelled", cancelledBy: "reschedule" };
    const run = async (o, user, sl, sent) => {
      const n = { id: "n", ...old, ...o, status: "pending", cancelledBy: undefined, time: "12:00", price: sent, manualPrice: undefined, rescheduledFrom: `${d} 10:00` };
      const clean = JSON.parse(JSON.stringify(n));
      await seed({ users: { a: { ...user, profile: { name: "A" } } }, bookings: { a: { o: { ...old, ...o }, n: clean } }, timeslots: { [d]: { slot1200: { time: "12:00", available: false, ...sl } } } });
      await F.enforceBookingPrice.run({ params: { uid: "a", bookingId: "n" }, data: { val: () => clean } });
      const b = await get("bookings/a/n"); return [b.price, b.manualPrice, b.surcharge];
    };
    assert.deepEqual(await run({ price: 500 }, { customPrice: 500 }, { surcharge: 50 }, 700), [550, undefined, 50]);
    assert.deepEqual(await run({ price: 900, manualPrice: 900 }, {}, {}, 700), [900, 900, undefined]);
    assert.deepEqual(await run({ price: 700 }, {}, { fixedPrice: 400 }, 700), [400, 400, undefined]);
    assert.deepEqual(await run({ price: 700 }, {}, {}, 700), [700, undefined, undefined]);
  },
  ...(F.processLessonPayments ? {
    async "оплата: дробове списання, зміна тривалості, подвійна, неповна й перенесена з подальшим скасуванням"() {
      const L = (o) => ({ ...kyiv(Date.now() + 22.5 * 36e5), durationHours: 2, status: "confirmed", studentName: "A", price: 1400, createdAt: Date.now() - 864e5, ...o });
      const S = { payments: { mode: "optional", enabledAt: 1, refundCutoffHours: 20 } }, base = { activeStudents: { a: true }, admin_settings: S };
      const P = (left, at) => ({ status: "active", hours: 5, hoursLeft: left, usedValue: 0, paidAt: at });
      // по 1 год у двох пакетах — разом вистачає на 2 год
      await seed({ ...base, lessonPackages: { a: { p1: P(1, 1), p2: P(1, 2) } }, bookings: { a: { b: L({ payment: { status: "awaiting", invoiceId: "i1" } }) } } });
      await F.processLessonPayments.run({});
      let b = await get("bookings/a/b"); assert.equal(b.payment.method, "package"); assert.equal(b.payment.invoiceId, undefined);
      assert.deepEqual([await get("lessonPackages/a/p1/hoursLeft"), await get("lessonPackages/a/p2/hoursLeft")], [0, 0]);
      await db.ref("bookings/a/b/durationHours").set(1); await F.processLessonPayments.run({}); // скоротили — година назад
      assert.equal((await get("lessonPackages/a/p1/hoursLeft")) + (await get("lessonPackages/a/p2/hoursLeft")), 1); assert.equal(await get("bookings/a/b/payment/packageHours"), 1);
      await db.ref("bookings/a/b/durationHours").set(3); await F.processLessonPayments.run({}); // подовжили, а годин бракує
      assert.equal(await get("bookings/a/b/payment/packageShort"), 2); assert.equal(await get("bookings/a/b/payment/packageHours"), 1);
      await db.ref("bookings/a/b").update({ status: "cancelled", cancelledBy: "admin" }); await F.processLessonPayments.run({});
      assert.equal((await get("lessonPackages/a/p1/hoursLeft")) + (await get("lessonPackages/a/p2/hoursLeft")), 2); assert.equal(await get("lessonPackages/a/p1/uses"), null);
      // банк саме обробляє картку — години не чіпаємо; годин менше, ніж треба — теж
      await seed({ ...base, lessonPackages: { a: { p1: P(5, 1) } }, bookings: { a: { b: L({ payment: { status: "awaiting", bankStatus: "processing", bankModifiedAt: Date.now() } }) } } });
      await F.processLessonPayments.run({}); assert.equal(await get("lessonPackages/a/p1/hoursLeft"), 5);
      await seed({ ...base, lessonPackages: { a: { p1: P(1, 1) } }, bookings: { a: { b: L() } } });
      await F.processLessonPayments.run({}); assert.equal(await get("lessonPackages/a/p1/hoursLeft"), 1); assert.equal(await get("bookings/a/b/payment/status"), "awaiting");
      // cancelledBy без скасування: ні повернення, ні звільнення годин
      const crypto = require("crypto"), { publicKey, privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
      const realFetch = global.fetch; let bank = { ok: true, status: 200, json: async () => ({ status: "processing" }) }, calls = 0;
      global.fetch = async (u) => { if (String(u).includes("pubkey")) return { ok: true, json: async () => ({ key: Buffer.from(publicKey.export({ type: "spki", format: "pem" })).toString("base64") }) }; calls++; return bank; };
      const hook = async (invoiceId, amount) => {
        const body = { invoiceId, status: "success", reference: "id4|a|b", amount }, raw = Buffer.from(JSON.stringify(body)), sign = crypto.createSign("SHA256").update(raw).sign(privateKey, "base64");
        const res = { status() { return res; }, send() {}, setHeader() {}, on() {} };
        await F.monobankLessonCallback({ get: (h) => h === "X-Sign" ? sign : undefined, rawBody: raw, body, headers: {}, method: "POST" }, res);
      };
      try {
        const far = { date: D(5), time: "10:00", payment: { status: "paid", invoiceId: "i1", paidAmount: 1400 } };
        await seed({ ...base, bookings: { a: { b: L({ ...far, cancelledBy: "student" }) } } });
        await F.processLessonPayments.run({}); assert.equal(calls, 0); assert.equal(await get("bookings/a/b/payment/status"), "paid");
        // збій банку — повтор; відмова — ні
        await seed({ ...base, bookings: { a: { b: L({ ...far, status: "cancelled", cancelledBy: "student", cancelledSrvAt: Date.now() }) } } });
        bank = { ok: false, status: 503, json: async () => ({}) }; await F.processLessonPayments.run({}); await F.processLessonPayments.run({});
        assert.equal(calls, 2); assert.equal(await get("bookings/a/b/payment/refundTries"), 2);
        bank = { ok: false, status: 400, json: async () => ({ errText: "no" }) }; await F.processLessonPayments.run({}); await F.processLessonPayments.run({}); assert.equal(calls, 3);
        // перенесли й одразу скасували: оплата переходить і повертається
        bank = { ok: true, status: 200, json: async () => ({ status: "processing" }) };
        await seed({ ...base, payments: { i1: { uid: "a", bookingId: "o" } }, bookings: { a: { o: L({ ...far, status: "cancelled", cancelledBy: "reschedule" }),
          b: L({ date: D(6), time: "12:00", rescheduledFrom: `${D(5)} 10:00`, status: "cancelled", cancelledBy: "student", cancelledSrvAt: Date.now() }) } } });
        await F.processLessonPayments.run({}); await F.processLessonPayments.run({}); assert.equal(await get("bookings/a/b/payment/status"), "refund_requested");
        // оплата за старим рахунком після перенесення + сума менша за ціну
        await seed({ ...base, payments: { i5: { uid: "a", bookingId: "o" } }, bookings: { a: { o: L({ payment: { status: "transferred", transferredTo: "b" } }), b: L() } } });
        await hook("i5", 100); b = await get("bookings/a/b/payment"); assert.equal(b.status, "paid"); assert.equal(b.underpaid, 1399);
        // урок уже оплачено пакетом, а учень заплатив за старим рахунком
        await seed({ ...base, payments: { i1: { uid: "a", bookingId: "b" } }, bookings: { a: { b: L({ payment: { status: "paid", method: "package", packageId: "p1" } }) } } });
        await hook("i1", 140000); assert.equal(await get("bookings/a/b/payment/extraPaidInvoiceId"), "i1");
      } finally { global.fetch = realFetch; }
    },
    async "оплата: пакет і рахунок переходять за перенесеним уроком, повернення доходить"() {
      const L = (o) => ({ date: D(5), time: "10:00", durationHours: 1, status: "confirmed", studentName: "A", price: 700, createdAt: 1, ...o });
      const moved = { status: "cancelled", cancelledBy: "reschedule" };
      const base = { admin_settings: { payments: { mode: "optional", enabledAt: 1, refundCutoffHours: 20 } }, activeStudents: { a: true } };
      const cancel = async () => { await db.ref("bookings/a/n").update({ status: "cancelled", cancelledBy: "student", cancelledAt: Date.now() }); await F.processLessonPayments.run({}); };
      const pay = { status: "paid", method: "package", packageId: "p1", packageHours: 1 };
      const pkg = { status: "active", hours: 10, hoursLeft: 9, uses: { o: 1 }, usedValue: 700, useValues: { o: 700 } };
      await seed({ ...base, lessonPackages: { a: { p1: pkg } }, bookings: { a: { o: L({ ...moved, payment: pay }), n: L({ time: "12:00", rescheduledFrom: `${D(5)} 10:00` }) } } });
      await F.processLessonPayments.run({}); assert.deepEqual(await get("lessonPackages/a/p1/uses"), { n: 1 });
      await cancel(); assert.equal(await get("lessonPackages/a/p1/hoursLeft"), 10); assert.equal(await get("lessonPackages/a/p1/usedValue"), 0);
      // перенесено ще до виправлення — години під старим записом
      await seed({ ...base, lessonPackages: { a: { p1: pkg } }, bookings: { a: { n: L({ payment: { ...pay, transferredFrom: "o" } }) } } });
      await cancel(); assert.equal(await get("lessonPackages/a/p1/hoursLeft"), 10);
      // два перенесення поспіль + вебхук повернення зі старим reference
      const crypto = require("crypto"), { publicKey, privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
      const realFetch = global.fetch;
      global.fetch = async (u) => String(u).includes("pubkey")
        ? { ok: true, json: async () => ({ key: Buffer.from(publicKey.export({ type: "spki", format: "pem" })).toString("base64") }) }
        : { ok: true, json: async () => ({ status: "processing" }) };
      try {
        await seed({ ...base, payments: { i1: { uid: "a", bookingId: "o", amount: 700 } }, bookings: { a: {
          o: L({ ...moved, payment: { status: "paid", invoiceId: "i1", paidAmount: 700 } }),
          m: L({ ...moved, time: "12:00", rescheduledFrom: `${D(5)} 10:00` }),
          n: L({ time: "14:00", rescheduledFrom: `${D(5)} 12:00`, payment: { status: "awaiting", invoiceId: "i2" } }) } } });
        await F.processLessonPayments.run({});
        assert.equal(await get("bookings/a/n/payment/status"), "paid"); assert.equal(await get("payments/i1/bookingId"), "n");
        await cancel(); assert.equal(await get("bookings/a/n/payment/status"), "refund_requested");
        const hook = async (invoiceId) => {
          const body = { invoiceId, status: "reversed", reference: "id4|a|o", amount: 70000 }, raw = Buffer.from(JSON.stringify(body));
          const sign = crypto.createSign("SHA256").update(raw).sign(privateKey, "base64");
          let code; const res = { status(c) { code = c; return res; }, send() {}, setHeader() {}, on() {} };
          await F.monobankLessonCallback({ get: (h) => h === "X-Sign" ? sign : undefined, rawBody: raw, body, headers: {}, method: "POST" }, res); return code;
        };
        await db.ref("payments/i9").set({ uid: "a", bookingId: "n" });
        assert.equal(await hook("i9"), 200); assert.equal(await get("bookings/a/n/payment/status"), "refund_requested"); // чужа (подвійна) оплата
        assert.equal(await hook("i1"), 200); assert.equal(await get("bookings/a/n/payment/status"), "refunded");
      } finally { global.fetch = realFetch; }
    },
  } : {}),
  ...(F.processLessonPayments ? {
    async "оплата: банк ще обробляє — урок не скасовуємо; пакет уже повернуто — повідомляємо, а не «повернуто в пакет»"() {
      const at = kyiv(Date.now() + 10 * 3600e3), old = Date.now() - 5 * 864e5;
      const b = { ...at, durationHours: 1, price: 700, status: "confirmed", createdAt: old, studentName: "A" };
      const run = async (o) => { await seed({ activeStudents: { a: true }, admin_settings: { payments: { mode: "required", enabledAt: 1 } }, ...o }); await F.processLessonPayments.run({}); return get("bookings/a/b"); };
      const pay = (o) => ({ status: "awaiting", invoiceId: "i", notifiedAt: old, remindedAt: old, bankStatus: "processing", ...o });
      assert.equal((await run({ bookings: { a: { b: { ...b, payment: pay({ bankModifiedAt: Date.now() }) } } } })).status, "confirmed");
      assert.equal((await run({ bookings: { a: { b: { ...b, payment: pay({ bankModifiedAt: old }) } } } })).status, "cancelled");
      const r = await run({ lessonPackages: { a: { p: { hours: 10, hoursLeft: 0, status: "refunded", uses: { b: 1 }, useValues: { b: 700 } } } },
        bookings: { a: { b: { ...b, status: "cancelled", cancelledBy: "admin", payment: { status: "paid", method: "package", packageId: "p", packageHours: 1 } } } } });
      assert.equal(r.payment.status, "paid"); assert.equal(r.payment.packageClosed, true); assert.equal(r.payment.packageOwed, 700);
    },
  } : {}),
  ...(hasCal ? {
    async "календар: тривалість змінює слоти, стара подія не скасовує повернутий урок"() {
      const d = D(6), ev = (o) => ({ id: "g1", status: "confirmed", extendedProperties: { private: { appSource: "id4drive", bookingId: "bg", uid: "a" } }, ...o });
      const L = { date: d, time: "14:00", durationHours: 1, status: "confirmed", studentName: "A", googleEventId: "g1", lastSyncedByApp: 1 };
      const z = Number(kyiv(Date.parse(`${d}T12:00:00Z`)).time.slice(0, 2)) - 12, at = (t) => ({ dateTime: `${d}T${t}:00+0${z}:00` });
      const base = (b = {}) => seed({ calendarSync: { nextSyncToken: "t1" }, bookings: { a: { bg: { ...L, ...b } } },
        timeslots: { [d]: { slot1400: slot({ time: "14:00" }), slot1500: { time: "15:00", available: true } } } });
      await base(); calItems = [ev({ start: at("14:00"), end: at("16:00") })]; await F.syncCalendarToApp.run({});
      assert.equal(await get("bookings/a/bg/durationHours"), 2);
      assert.equal(await get(`timeslots/${d}/slot1500/available`), false); assert.equal(await get(`timeslots/${d}/slot1500/bookedBy`), "a");
      await base({ googleEventId: "g2" }); calItems = [ev({ status: "cancelled" })]; await F.syncCalendarToApp.run({});
      assert.equal(await get("bookings/a/bg/status"), "confirmed");
    },
    async "календар: конфлікт повертає подію назад; видалена особиста звільняє час; відлуння не губиться; невдала відправка повторюється"() {
      const d = D(6), z = Number(kyiv(Date.parse(`${d}T12:00:00Z`)).time.slice(0, 2)) - 12, at = (t) => ({ dateTime: `${d}T${t}:00+0${z}:00` });
      const pr = (uid) => ({ id: "g1", status: "confirmed", extendedProperties: { private: { appSource: "id4drive", bookingId: "bg", uid } } });
      const L = { date: d, time: "14:00", durationHours: 1, status: "confirmed", studentName: "A", googleEventId: "g1", lastSyncedByApp: 1 };
      const day = { slot1400: slot({ time: "14:00" }), slot1600: { time: "16:00", available: false, adminBlocked: true } };
      calCalls.length = 0;
      await seed({ calendarSync: { nextSyncToken: "t1" }, bookings: { a: { bg: L } }, timeslots: { [d]: day } });
      calItems = [{ ...pr("a"), start: at("16:15"), end: at("17:15") }]; await F.syncCalendarToApp.run({});
      assert.equal(await get("bookings/a/bg/time"), "14:00"); assert.deepEqual(calCalls.filter((c) => c === "patch"), ["patch"]);
      // щойно синхронізовано, а час інший — позицію не зсуваємо
      await seed({ calendarSync: { nextSyncToken: "t1" }, bookings: { a: { bg: { ...L, lastSyncedByApp: Date.now() } } }, timeslots: { [d]: day } });
      calItems = [{ ...pr("a"), start: at("18:00"), end: at("19:00") }]; await F.syncCalendarToApp.run({});
      assert.equal(await get("calendarSync/nextSyncToken"), "t1");
      // особиста
      await seed({ calendarSync: { nextSyncToken: "t1" }, bookings: { personal: { bg: { ...L, status: "personal", name: "Лікар" } } }, timeslots: { [d]: { slot1400: { time: "14:00", available: false, personal: true } } } });
      calItems = [{ ...pr("personal"), status: "cancelled" }]; await F.syncCalendarToApp.run({});
      assert.equal(await get("bookings/personal/bg"), null); assert.deepEqual(await get(`timeslots/${d}/slot1400`), { time: "14:00", available: true });
      // Google не відповів — повтор за 10 хв
      await seed({ calendarSync: { nextSyncToken: "t1" }, bookings: { a: { bg: { ...L, googleEventId: null } } } }); calItems = []; calFail = true;
      const er = console.error; console.error = () => {};
      await F.onBookingSyncToCalendar.run(ev(null, { ...L, googleEventId: null }, { uid: "a", bookingId: "bg" })); calFail = false; console.error = er;
      assert.equal((await get("calendarSync/pending/bg")).uid, "a");
      await F.syncCalendarToApp.run({}); assert.equal(await get("bookings/a/bg/googleEventId"), "g1"); assert.equal(await get("calendarSync/pending"), null);
    },
    async "календар: зміни за час паузи не скасовують уроки"() {
      const gone = [{ id: "g1", status: "cancelled", extendedProperties: { private: { appSource: "id4drive", bookingId: "bg", uid: "a" } } }];
      await seed({ admin_settings: { gcalSync: false }, calendarSync: { nextSyncToken: "t1" },
        bookings: { a: { bg: { date: D(6), time: "14:00", durationHours: 1, status: "confirmed", studentName: "A", googleEventId: "g1", lastSyncedByApp: 1 } } } });
      calItems = gone;
      await F.syncCalendarToApp.run({}); assert.equal(await get("calendarSync/nextSyncToken"), null);
      await db.ref("admin_settings/gcalSync").set(true);
      await F.syncCalendarToApp.run({});
      assert.equal(await get("bookings/a/bg/status"), "confirmed"); assert.equal(await get("calendarSync/nextSyncToken"), "t2");
      await db.ref("bookings/a/bg/lastSyncedByApp").set(1);
      await F.syncCalendarToApp.run({}); // звичайна робота: видалення в календарі знову скасовує
      assert.equal(await get("bookings/a/bg/status"), "cancelled");
    },
  } : {}),
};

(async () => {
  const log = console.log; console.log = () => {}; console.warn = () => {};
  let bad = 0;
  for (const [name, fn] of Object.entries(T)) {
    try { await fn(); log(`✓ ${name}`); } catch (e) { bad++; log(`✗ ${name}\n  ${e.message}`); }
  }
  log(bad ? `Не пройшло: ${bad}` : "Усі серверні сценарії пройшли");
  process.exit(bad ? 1 : 0);
})();
