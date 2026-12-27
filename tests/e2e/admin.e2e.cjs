// E2E адмінки (Chromium iPhone + емулятор RTDB зі справжніми правилами, Auth мокається під UID адміна).
// Перевіряє розклад і винесені модалки: картка запису, майстер нового запису, меню довгого тапу,
// опції слота, особиста подія. Запускається з run.cjs всередині `firebase emulators:exec`.
const { spawn } = require('child_process')
const path = require('path')
const L = require('./lib.cjs')

const PORT = 4175
const URL = `http://localhost:${PORT}`
const fail = []
const check = (ok, msg) => { console.log((ok ? '  ✓ ' : '  ✗ ') + msg); if (!ok) fail.push(msg) }
const noise = /TUNNEL|reCAPTCHA|Failed to load resource|ServiceWorker|google|FCM|messaging/i

async function waitFor(url, ms = 20000) {
  const t0 = Date.now()
  while (Date.now() - t0 < ms) { try { if ((await fetch(url)).ok) return } catch { /* ще не піднявся */ } await new Promise(r => setTimeout(r, 300)) }
  throw new Error('preview не піднявся')
}
// withBanner=false — без банера встановлення і підказки «+» (як у користувача, що вже їх бачив)
async function newPage(browser, errs, { withBanner = false } = {}) {
  const p = await browser.newPage({ ...L.devices['iPhone 15 Pro Max'] })
  await L.mockAuth(p)
  await p.addInitScript(b => { localStorage.setItem('nav_add_hint_seen', '1'); if (!b) localStorage.setItem('pwa_install_offered', '1') }, withBanner)
  p.on('pageerror', e => { if (!noise.test(e.message)) errs.push('pageerror: ' + e.message) })
  p.on('console', m => { if (m.type() === 'error' && !noise.test(m.text())) errs.push('console: ' + m.text().slice(0, 200)) })
  return p
}
async function login(p) {
  await p.goto(URL + '/')
  await p.locator('input[type=email]').fill(L.EMAIL)
  await p.locator('input[type=password]').fill('secret1')
  await p.getByRole('button', { name: /Увійти/ }).first().click()
  await p.getByRole('button', { name: 'Новий запис' }).first().waitFor({ timeout: 15000 })
  await p.waitForTimeout(1500)
}
// Довгий тап по клітинці розкладу: колонка дати ds, рядок часу time
async function longTap(p, ds, time) {
  const head = await p.getByTestId(`col-${ds}`).first().boundingBox()
  const row = await p.getByText(time, { exact: true }).first().boundingBox()
  const x = head.x + head.width / 2, y = row.y + row.height / 2 + 14 // трохи нижче лінії години — всередині слота
  await p.mouse.move(x, y); await p.mouse.down(); await p.waitForTimeout(900); await p.mouse.up()
  await p.waitForTimeout(600)
}
const consoleClean = errs => check(errs.length === 0, 'немає помилок у консолі' + (errs.length ? ': ' + errs.join(' | ') : ''))
// Плюс автоперевірка дій (src/actionGuard.js): звичайні сценарії не дають ні «мертвих кліків», ні «Виникла помилка»
async function noErrors(errs, p) {
  consoleClean(errs)
  if (!p) return
  await p.waitForFunction(() => !window.__actionGuardPending, null, { timeout: 15000 }).catch(() => {})
  const log = await p.evaluate(() => window.__actionGuardLog || []).catch(() => [])
  check(log.length === 0, 'автоперевірка дій: без тривог' + (log.length ? ': ' + log.map(x => `${x.kind} ${x.text}`).join(' | ') : ''))
}

const scenarios = {
  async 'розклад: після опівночі урок лишається у своєму дні'(browser) {
    await L.seed(); const errors = [], d = L.dayPlus(1); await L.seedBooking(d, '10:00')
    const p = await newPage(browser, errors)
    const mid = new Date(); mid.setHours(24, 0, 0, 0)
    await p.addInitScript(o => { window.__off = o; const D = Date; window.Date = class extends D { constructor(...a) { a.length ? super(...a) : super(D.now() + window.__off) } static now() { return D.now() + window.__off } } }, mid - Date.now() - 60000)
    await login(p)
    const inDay = async () => {
      const c = await p.locator('.slot-base', { hasText: 'Петро' }).first().boundingBox(), h = await p.getByTestId(`col-${d}`).first().boundingBox()
      return !!c && !!h && c.x + c.width / 2 >= h.x && c.x + c.width / 2 <= h.x + h.width
    }
    check(await inDay(), 'до опівночі картка у своєму дні')
    await p.evaluate(() => { window.__off += 180000 }); await p.waitForTimeout(500)
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(1500)
    check(await inDay(), 'після опівночі картка у своєму дні')
    await noErrors(errors, p); await p.close()
  },
  async 'налаштування: зберігаються, стара вкладка не затирає чужі зміни'(browser) {
    await L.seed(); const errs = []; const p = await newPage(browser, errs)
    await login(p)
    await L.put('admin_settings/minChangeHours', 48); await L.put('admin_settings/surcharges', [150])
    await p.waitForTimeout(800)
    await p.evaluate(() => localStorage.setItem('admin_tab', 'settings'))
    await L.put('admin_settings/daysShown', 3)
    await p.reload(); await p.waitForTimeout(2500)
    await L.put('admin_settings/bookCutoffHours', 7); await p.waitForTimeout(500)
    await p.locator('button[aria-label="Оплата"]').first().click(); await p.waitForTimeout(700)
    await p.getByText('+ Додати надбавку').click({ timeout: 5000 }); await p.waitForTimeout(1800)
    const s = await L.read('admin_settings')
    check(JSON.stringify(s.surcharges) === '[150,100]', 'надбавку збережено: ' + JSON.stringify(s.surcharges))
    check(s.minChangeHours === 48 && s.bookCutoffHours === 7 && s.daysShown === 3, 'зміни з іншого пристрою цілі')
    await noErrors(errs, p); await p.close()
  },
  async 'учень: імʼя зберігається в анкеті, години автошколи рахуються'(browser) {
    await L.seed(); const errs = []
    await L.put(`users/${L.STUDENT}/profile/studentType`, 'school')
    const old = L.dayPlus(-3)
    await L.seedBooking(old, '10:00', 'old1'); await L.put(`bookings/${L.STUDENT}/old1/serviceType`, 'school'); await L.put(`bookings/${L.STUDENT}/old1/durationHours`, 2)
    await L.put(`chatMeta/${L.STUDENT}`, { unreadForAdmin: 2 })
    const p = await newPage(browser, errs)
    await login(p)
    await p.evaluate(() => localStorage.setItem('admin_tab', 'students')); await p.reload(); await p.waitForTimeout(2500)
    await p.getByText('Петро Учень').first().click(); await p.waitForTimeout(900)
    check(await p.getByText(/2\/40 год/).count() > 0, 'години автошколи: 2/40')
    await p.getByText('Редагувати').first().click(); await p.waitForTimeout(500)
    await p.locator('input[value="Петро Учень"]').first().fill('Петро Новий')
    await p.getByRole('button', { name: 'Зберегти' }).first().click(); await p.waitForTimeout(1200)
    check((await L.read(`users/${L.STUDENT}/profile/name`)) === 'Петро Новий', 'нове імʼя — в анкеті учня')
    check(await L.readAs(L.ADMIN_UID, 'chatMeta') === 200, 'адмін читає лічильники чатів')
    await noErrors(errs, p); await p.close()
  },
  async 'нотатки про учня: читаються зі старого й нового місця, пишуться лише в закриту частину'(browser) {
    await L.seed(); const errs = []
    await L.put(`users/${L.STUDENT}/notes`, 'стара нотатка')
    const p = await newPage(browser, errs); await login(p)
    await p.evaluate(() => localStorage.setItem('admin_tab', 'students')); await p.reload(); await p.waitForTimeout(2500)
    await p.getByText('Петро Учень').first().click(); await p.waitForTimeout(900)
    check(await p.getByText('стара нотатка').count() > 0, 'нотатку зі старого місця видно')
    await p.getByText('Редагувати', { exact: true }).first().click(); await p.waitForTimeout(400)
    await p.getByPlaceholder('Нотатки…').first().fill('боїться траси'); await p.getByRole('button', { name: /Зберегти/ }).first().click(); await p.waitForTimeout(900)
    check((await L.read(`admin_data/studentNotes/${L.STUDENT}`)) === 'боїться траси', 'записано в закриту частину')
    check((await L.read(`users/${L.STUDENT}/notes`)) == null, 'у вузлі учня нотатки немає')
    check(await p.getByText('боїться траси').count() > 0, 'нову нотатку видно в картці')
    await noErrors(errs, p); await p.close()
  },
  async 'журнал: «було → стало» для перенесення, ціни й переносу учнем'(browser) {
    await L.seed(); const errs = [], d = L.dayPlus(3), o = L.dayPlus(5), ts = Date.now()
    const ua = x => x.split('-').reverse().slice(0, 2).join('.')
    await L.seedBooking(d, '12:00', 'b1'); await L.put(`bookings/${L.STUDENT}/b1/rescheduledAt`, ts - 40000)
    await L.seedBooking(o, '15:00', 'b2'); await L.put(`bookings/${L.STUDENT}/b2/rescheduledFrom`, `${d} 09:00`)
    await L.put('admin_data/bookingLog/b1', {
      e1: { ts: ts - 60000, from: { when: `${d} 10:00`, hours: 1 }, to: { when: `${d} 12:00`, hours: 2 } },
      e2: { ts: ts - 30000, from: { price: 600 }, to: { price: 700 } }, e3: { ts: ts - 20000, ids: { x: true } } })
    const p = await newPage(browser, errs); await login(p)
    await p.evaluate(() => localStorage.setItem('admin_tab', 'journal')); await p.reload(); await p.waitForTimeout(2500)
    const rows = await p.locator('.jrow').allInnerTexts(), has = t => rows.filter(r => r.includes(t)).length
    check(has(`${ua(d)} 10:00 → ${ua(d)} 12:00, 1 год → 2 год`) === 1, 'перенесення: було → стало')
    check(has('Перенос') === 1, 'старий запис про перенос не дублюється')
    check(has('600 ₴ → 700 ₴') === 1 && has('Змінено') === 1, 'зміна ціни; порожня правка не показана')
    check(has(`${ua(d)} 09:00 → ${ua(o)} 15:00`) === 1, 'перенос учнем показує, звідки')
    await p.locator('.jrow', { hasText: 'Перенос' }).click(); await p.waitForTimeout(700)
    check(await p.getByText('БУЛО', { exact: true }).count() === 1 && await p.getByText(`${ua(d)} 10:00 · 1 год`, { exact: true }).count() === 1, 'у деталях — БУЛО і СТАЛО')
    await p.screenshot({ path: 'dist-e2e/journal-diff.png' })
    await noErrors(errs, p); await p.close()
  },
  async 'вхід: «Забули пароль?» надсилає лист на введений email'(browser) {
    const errs = [], p = await newPage(browser, errs), sent = []
    p.on('request', r => { if (r.url().includes('sendOobCode')) sent.push([r.postDataJSON(), r.headers()['x-firebase-locale']]) })
    await p.goto(URL + '/'); const btn = p.getByTestId('reset-password'); await btn.click()
    check(await p.getByText('Спочатку введіть email').count() === 1 && sent.length === 0, 'без email — підказка, лист не йде')
    await p.locator('input[type=email]').fill(' ' + L.EMAIL); await btn.click(); await p.getByText(/лист для скидання/).waitFor({ timeout: 5000 })
    check(sent.length === 1 && sent[0][0].requestType === 'PASSWORD_RESET' && sent[0][0].email === L.EMAIL && sent[0][1] === 'uk', 'один запит, українською')
    await p.setViewportSize({ width: 320, height: 640 })
    check(await p.evaluate(() => document.documentElement.scrollWidth) <= 320, 'на 320 px нічого не вилазить')
    await p.screenshot({ path: 'dist-e2e/reset.png' })
    await noErrors(errs, p); await p.close()
  },
  async 'журнал: «глазок» показує учнів, гостей і 3D-маршрути з датою й часом'(browser) {
    await L.seed(); const errs = [], now = Date.now()
    await L.put(`users/${L.STUDENT}/firstLoginAt`, now - 5 * 864e5)
    await L.put(`users/${L.STUDENT}/trainerRuns/r1`, { route: 4, mode: 'exam', passed: true, time: 300, at: now - 3600e3 })
    await L.put('visits', {
      vaaaaaaaaaaaa1: { first: now - 5 * 864e5, last: now - 7200e3, n: 3, dev: 'iPhone · Safari', uid: L.STUDENT },
      vaaaaaaaaaaaa2: { first: now - 864e5, last: now - 600e3, n: 2, dev: 'Android · Chrome', uid: L.STUDENT },
      vbbbbbbbbbbbb1: { first: now - 120e3, last: now - 60e3, n: 1, dev: 'Windows · Chrome', tr: { n: 3, ok: 0, last: now - 60e3, r: 7 } },
      vcccccccccccc1: { first: now - 2 * 864e5, last: now - 2 * 864e5, n: 1, dev: 'Mac · Safari' } })
    const p = await newPage(browser, errs); await login(p)
    await p.evaluate(() => localStorage.setItem('admin_tab', 'journal')); await p.reload(); await p.waitForTimeout(2500)
    await p.getByTestId('visits-open').click(); await p.waitForTimeout(700)
    const rows = await p.getByTestId('visit-row').allInnerTexts()
    check(rows.length === 3, `учень одним рядком, гості окремо: ${rows.length}`)
    check(/Гість/.test(rows[0]) && /Windows · Chrome/.test(rows[0]) && /3D: 3 спроби · складено 0 · М7/.test(rows[0]), 'гість із 3D — першим (найсвіжіший)')
    check(/Петро Учень/.test(rows[1]) && /iPhone · Safari, Android · Chrome|Android · Chrome, iPhone · Safari/.test(rows[1]) && /Заходів: 5/.test(rows[1]) && /3D: 1 спроба · складено 1 · М4/.test(rows[1]), 'учень: обидва пристрої, заходи й тренажер')
    check(/Mac · Safari/.test(rows[2]) && rows[2].includes(new Date(now - 2 * 864e5).toLocaleDateString('uk-UA', { day: '2-digit', month: '2-digit' })), 'старіший захід — з датою')
    await p.getByTestId('visits-guest').click(); check(await p.getByTestId('visit-row').count() === 2, 'фільтр «Гості»')
    await p.getByTestId('visits-3d').click(); check(await p.getByTestId('visit-row').count() === 2, 'фільтр «3D»')
    await p.getByTestId('visits-all').click(); await p.screenshot({ path: 'dist-e2e/visits.png' })
    await noErrors(errs, p); await p.close()
  },
  async 'вихід: питає, прибирає токен пушів і локальну копію, показує вхід'(browser) {
    await L.seed(); const errs = [], d = L.dayPlus(2); await L.seedBooking(d, '10:00', 'b1')
    const p = await newPage(browser, errs); await login(p)
    await p.evaluate(() => localStorage.setItem('admin_tab', 'settings')); await p.reload(); await p.waitForTimeout(4000)
    const id = await p.evaluate(() => { const k = 'id4_admin_device_id'; if (!localStorage.getItem(k)) localStorage.setItem(k, 'dev1'); return localStorage.getItem(k) })
    await L.put(`admin/fcmTokens/${id}`, 'tok'); await L.put('admin/fcmTokens/other', 'tok2')
    const cached = () => p.evaluate(() => new Promise(r => { const q = indexedDB.open('offline-cache', 1); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').count(); g.onsuccess = () => { q.result.close(); r(g.result) } } }))
    check(await cached() > 0, 'до виходу локальна копія є')
    await p.getByTestId('logout').click(); await p.getByTestId('logout-no').click()
    check(await p.getByTestId('logout').count() === 1, '«Скасувати» лишає в акаунті')
    await p.getByTestId('logout').click(); await p.screenshot({ path: 'dist-e2e/logout.png' }); await p.getByTestId('logout-yes').click(); await p.waitForTimeout(4000)
    check(await p.locator('input[type=password]').count() === 1, 'показано вхід')
    check((await L.read(`admin/fcmTokens/${id}`)) == null && (await L.read('admin/fcmTokens/other')) === 'tok2', 'токен прибрано лише цього пристрою')
    check(await cached() === 0, 'локальну копію стерто')
    await p.reload(); await p.waitForTimeout(2500)
    check(await p.locator('input[type=password]').count() === 1, 'після перезавантаження — знову вхід')
    await noErrors(errs, p); await p.close()
  },
  async 'учні: двійник, блокування з підтвердженням, видалення прибирає чергу і чат'(browser) {
    await L.seed(); const errs = [], d = L.dayPlus(3)
    // Гість із власною карткою і уроком; «Олена» — зайва картка з тим самим номером
    await L.put('users/guest_380501112233', { name: 'Гість Олена', phone: '+380501112233', type: 'private' })
    await L.put('bookings/guest_380501112233/g1', { id: 'g1', userId: 'guest_380501112233', date: d, time: '12:00', startMin: 720, durMin: 60, status: 'confirmed', studentName: 'Гість Олена' })
    await L.put('users/dbl', { name: 'Зайва Олена', phone: '+380501112233', type: 'private' })
    await L.put('users/empty1', { firstLoginAt: 1 })
    await L.seedBooking(d, '10:00', 'b1')
    await L.put(`queue/${d}_15:00/entries/${L.STUDENT}`, { uid: L.STUDENT, addedAt: 1 }); await L.put(`chatMeta/${L.STUDENT}`, { unreadForAdmin: 2 })
    const p = await newPage(browser, errs); await login(p)
    await p.evaluate(() => localStorage.setItem('admin_tab', 'students')); await p.reload(); await p.waitForTimeout(2500)
    check(await p.getByText('Учень', { exact: true }).count() <= 1, 'порожній вузол не показано як учня')
    const find = async q => { await p.getByPlaceholder(/телефон…/).fill(q); await p.waitForTimeout(400) }
    await find('+38 (050) 111-22-33'); check(await p.getByText('Зайва Олена').count() > 0, 'пошук за номером із дужками й пробілами')
    await L.put(`users/${L.STUDENT}/profile/phone`, '0671112233'); await L.put('users/late', { name: 'Пізня картка', phone: '+380671112233', type: 'private' })
    await find('Петро'); await p.getByText('Петро Учень').first().click(); await p.waitForTimeout(900)
    check(/Пізня картка/.test(await p.getByTestId('merge-row').innerText()), 'картку з тим самим номером пропонуємо обʼєднати')
    await p.getByTestId('merge-no').click(); await p.waitForTimeout(800)
    check(await p.getByTestId('merge-row').count() === 0 && (await L.read(`users/${L.STUDENT}/mergeDismissed/late`)) === true, '«Ні» запамʼятовується')
    await p.reload(); await p.waitForTimeout(2500); await find('+38 (050) 111-22-33')
    let asked = ''; let answer = false
    p.on('dialog', x => { asked = x.message(); answer ? x.accept() : x.dismiss() })
    await p.getByText('Зайва Олена').first().click(); await p.waitForTimeout(900)
    await p.getByText('Видалити учня').click(); await p.waitForTimeout(300)
    await p.getByRole('button', { name: 'Так, видалити' }).click(); await p.waitForTimeout(2000)
    check(!(await L.read('users/dbl')) && (await L.read('bookings/guest_380501112233/g1/status')) === 'confirmed', 'двійника видалено, урок гостя цілий')
    await find('Петро'); await p.getByText('Петро Учень').first().click(); await p.waitForTimeout(900)
    await p.getByText('Заблок.').click(); await p.waitForTimeout(700)
    check(/уроки \(1\)/.test(asked) && !(await L.read(`users/${L.STUDENT}/blocked`)) && (await L.read(`bookings/${L.STUDENT}/b1/status`)) === 'confirmed', `блокування питає: ${asked}`)
    await p.getByText('Видалити учня').click(); await p.waitForTimeout(300)
    await p.getByRole('button', { name: 'Так, видалити' }).click(); await p.waitForTimeout(2500)
    check((await L.read(`bookings/${L.STUDENT}/b1/status`)) === 'cancelled', 'майбутній урок скасовано')
    check(!(await L.read(`queue/${d}_15:00/entries/${L.STUDENT}`)) && !(await L.read(`chatMeta/${L.STUDENT}`)), 'із черги й лічильника чатів прибрано')
    check(!(await L.read(`users/${L.STUDENT}/profile`)), 'картку стерто')
    await noErrors(errs, p); await p.close()
  },

  async 'послуги: видалені всі не повертаються, ціна 0 з попередженням'(browser) {
    await L.seed(); const errs = []
    await L.put('admin_data/services', [{ id: 's1', name: 'Тестова послуга', price: 700, duration: 60, color: '#4ade80', active: true, order: 0 }])
    const p = await newPage(browser, errs); await login(p)
    await p.evaluate(() => localStorage.setItem('admin_tab', 'services')); await p.reload()
    await p.getByText('Тестова послуга').first().waitFor({ timeout: 8000 }); await p.waitForTimeout(1500)
    check((await L.read('admin_data/services')).length === 1, 'перегляд нічого не перезаписує')
    await L.put('admin_data/services', false); await p.reload(); await p.waitForTimeout(3000)
    check(await p.getByTestId('svc-loading').count() === 0 && (await L.read('admin_data/services')) === false, 'порожній список лишається порожнім, зразки не підставляються')
    await noErrors(errs, p); await p.close()
  },

  async 'тап по пушу у відкритому застосунку веде до уроку, учня, чату'(browser) {
    await L.seed(); const errs = [], d = L.dayPlus(2); await L.seedBooking(d, '10:00')
    await L.put(`chatMeta/${L.STUDENT}`, { unreadForAdmin: 2 }); await L.put(`chats/${L.STUDENT}/m1`, { from: 'student', text: 'Привіт з чату', time: '10:00', ts: 1 })
    const p = await newPage(browser, errs); await login(p)
    const tap = async q => { await p.evaluate(u => navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'push-nav', url: u } })), q); await p.waitForTimeout(2500) }
    await tap(`https://admin/?chat=${L.STUDENT}`)
    check(await p.getByText('Привіт з чату').count() > 0 && (await L.read(`chatMeta/${L.STUDENT}/unreadForAdmin`)) === 0, 'чат відкрито, прочитано')
    await L.put(`chatMeta/${L.STUDENT}/unreadForAdmin`, 1); await p.waitForTimeout(1200)
    check((await L.read(`chatMeta/${L.STUDENT}/unreadForAdmin`)) === 0, 'нове повідомлення у відкритому чаті одразу прочитане')
    await tap(`https://admin/?uid=${L.STUDENT}`)
    check(await p.getByText('Редагувати').count() > 0, 'картку учня відкрито')
    await tap(`https://admin/?date=${d}&time=10:00`)
    check(await p.getByTestId(`col-${d}`).count() > 0, 'розклад на потрібній даті')
    await noErrors(errs, p); await p.close()
  },

  async 'черга: на зайнятий час не запрошуємо, прострочене — ще раз, прибрати — разом із запрошенням'(browser) {
    await L.seed(); const errs = [], d = L.dayPlus(3), k1 = `${d}_10:00`, k2 = `${d}_12:00`
    await L.put('users/stu-2', { profile: { name: 'Інша Учениця', phone: '+380670000002', studentType: 'private' } })
    await L.put('bookings/stu-2/x1', { id: 'x1', userId: 'stu-2', date: d, time: '10:00', startMin: 600, durMin: 60, status: 'confirmed', studentName: 'Інша Учениця' })
    await L.put(`queue/${k1}/entries/${L.STUDENT}`, { uid: L.STUDENT, name: 'Петро Учень', addedAt: 1, status: 'waiting' })
    await L.put(`queue/${k2}/entries/${L.STUDENT}`, { uid: L.STUDENT, name: 'Петро Учень', addedAt: 1, status: 'offered', offeredAt: Date.now() - 3600000 })
    await L.put(`users/${L.STUDENT}/queueOffers/${k2}`, { date: d, time: '12:00' })
    const p = await newPage(browser, errs); await login(p)
    await p.evaluate(() => localStorage.setItem('admin_tab', 'bookings')); await p.reload(); await p.waitForTimeout(2500)
    // блок черги на вкладці «Записи» відкритий одразу
    check(await p.getByText('Час ще зайнятий').count() === 1, 'зайнятий час — без «Запросити»')
    check(await p.getByText('Запросити ще раз').count() === 1, 'прострочене запрошення можна повторити')
    await noErrors(errs, p); await p.close()
  },

  async 'правила БД діють для адміна'() {
    await L.seed()
    check(await L.readAs(L.ADMIN_UID, 'users') === 200, 'адмін читає список учнів')
    check(await L.readAs('random-student', 'users') === 401, 'учень — ні')
  },

  async 'розклад і картка запису'(browser) {
    await L.seed(); const d = L.dayPlus(1); const id = await L.seedBooking(d, '10:00'); const errs = []
    const p = await newPage(browser, errs)
    await login(p)
    check(await p.getByText('Петро').first().isVisible(), 'запис учня видно в розкладі')
    await p.getByText('Петро').first().click()
    await p.getByRole('button', { name: 'Скасувати запис' }).waitFor({ timeout: 5000 })
    check(true, 'картка запису (BookingModal) відкрилась')
    await p.getByRole('button', { name: 'Скасувати запис' }).click()
    await p.waitForTimeout(1500)
    const b = await L.read(`bookings/${L.STUDENT}/${id}`)
    check(b && b.status === 'cancelled', 'запис скасовано адміном')
    const slot = await L.read(`timeslots/${d}/slot1000`)
    check(!slot || slot.available !== false, 'слот 10:00 звільнено')
    await noErrors(errs, p); await p.close()
  },

  async 'автоскрол вбік при перетягуванні запису'(browser) {
    await L.seed(); const d = L.dayPlus(1); await L.seedBooking(d, '10:00'); const errs = []
    const p = await newPage(browser, errs)
    await login(p)
    // Горизонтальний скрол-контейнер сітки
    const sl = () => p.evaluate(() => { const g = [...document.querySelectorAll('div')].find(e => e.scrollWidth > e.clientWidth + 20 && getComputedStyle(e).overflowX !== 'hidden' && getComputedStyle(e).overflowX !== 'visible'); return g ? Math.round(g.scrollLeft) : -1 })
    const card = p.getByText('Петро').first(); const bb = await card.boundingBox()
    const vw = p.viewportSize().width
    const x = bb.x + bb.width / 2, y = bb.y + bb.height / 2
    const before = await sl()
    await p.mouse.move(x, y); await p.mouse.down(); await p.waitForTimeout(900)
    // спершу вниз (старт перетягування; рішучий горизонтальний рух одразу після утримання — це швидка дія), потім до правого краю
    for (let i = 1; i <= 5; i++) { await p.mouse.move(x, y + 8 * i); await p.waitForTimeout(30) }
    for (let i = 1; i <= 15; i++) { await p.mouse.move(x + (vw - 15 - x) * i / 15, y + 40); await p.waitForTimeout(30) }
    await p.waitForTimeout(1200)
    const after = await sl()
    console.log(`    scrollLeft ${before} → ${after}`)
    check(after > before + 30, 'біля правого краю сітка прокручується вправо')
    await p.mouse.up(); await p.waitForTimeout(800)
    await noErrors(errs, p); await p.close()
  },

  // Регрес: «привид» копії (значок 📋) біля краю не прокручував сітку — копію не можна було перенести на дальні дні
  async 'автоскрол вбік при перетягуванні копії'(browser) {
    await L.seed(); const d = L.dayPlus(1); await L.seedBooking(d, '10:00'); const errs = []
    const p = await newPage(browser, errs)
    await login(p)
    const sl = () => p.evaluate(() => { const g = [...document.querySelectorAll('div')].find(e => e.scrollWidth > e.clientWidth + 20 && getComputedStyle(e).overflowX !== 'hidden' && getComputedStyle(e).overflowX !== 'visible'); return g ? Math.round(g.scrollLeft) : -1 })
    const card = p.getByText('Петро').first(); const bb = await card.boundingBox()
    // утримання → з'являються кружки дій, серед них 📋
    await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await p.mouse.down(); await p.waitForTimeout(900); await p.mouse.up()
    await p.waitForTimeout(500)
    const btn = p.getByTestId('copy-btn').first()
    check(await btn.count() === 1, 'значок копіювання з\'явився')
    const cb = await btn.boundingBox()
    const vw = p.viewportSize().width
    const x = cb.x + cb.width / 2, y = cb.y + cb.height / 2
    const before = await sl()
    await p.mouse.move(x, y); await p.mouse.down()
    for (let i = 1; i <= 15; i++) { await p.mouse.move(x + (vw - 15 - x) * i / 15, y + 40); await p.waitForTimeout(30) }
    await p.waitForTimeout(1500)
    const after = await sl()
    console.log(`    scrollLeft ${before} → ${after}`)
    check(after > before + 30, 'з копією біля правого краю сітка прокручується вправо')
    // Назад до лівого краю: сітка повертається, але не далі за сьогодні (раніше відлітала в минуле)
    for (let i = 1; i <= 15; i++) { await p.mouse.move(vw - 15 - (vw - 15 - 70) * i / 15, y + 40); await p.waitForTimeout(30) }
    await p.waitForTimeout(3000)
    const back = await sl()
    console.log(`    назад: scrollLeft → ${back}`)
    check(back < after && back >= before - 2, 'назад автоскрол зупиняється на сьогодні, а не летить у минуле')
    // і знову вперед, щоб покласти копію на дальший день
    for (let i = 1; i <= 15; i++) { await p.mouse.move(70 + (vw - 15 - 70) * i / 15, y + 40); await p.waitForTimeout(30) }
    await p.waitForTimeout(1500)
    await p.mouse.up(); await p.waitForTimeout(1500)
    const list = Object.values((await L.read(`bookings/${L.STUDENT}`)) || {}).filter(b => b.status !== 'cancelled')
    const far = list.filter(b => b.date > d)
    check(list.length === 2 && far.length === 1, `копію вставлено на дальший день (${far.map(b => b.date + ' ' + b.time).join(', ') || 'немає'})`)
    await noErrors(errs, p); await p.close()
  },

  // «Блокувати минулі записи» вимкнено (за замовчуванням) — запис можна перетягнути на минулий день;
  // увімкнено — назад не далі за сьогодні. Регрес: урок з минулого дня «прилипав» до сьогодні
  async 'перенесення на минулий день залежить від «Блокувати минулі записи»'(browser) {
    for (const locked of [false, true]) {
      await L.seed(); const d = L.dayPlus(1); const errs = []
      if (locked) await L.put('admin_settings/lockPastBookings', true)
      const id = await L.seedBooking(d, '10:00')
      const p = await newPage(browser, errs)
      await login(p)
      const bb = await p.locator('.slot-base', { hasText: 'Петро' }).first().boundingBox()
      const x = bb.x + bb.width / 2, y = bb.y + bb.height / 2
      const head = await p.getByTestId(`col-${L.dayPlus(0)}`).first().boundingBox()
      await p.mouse.move(x, y); await p.mouse.down(); await p.waitForTimeout(900)
      for (let i = 1; i <= 5; i++) { await p.mouse.move(x, y + 8 * i); await p.waitForTimeout(30) }
      const tx = head.x + 8
      for (let i = 1; i <= 12; i++) { await p.mouse.move(x + (tx - x) * i / 12, y + 40); await p.waitForTimeout(30) }
      await p.waitForTimeout(2500)
      await p.mouse.up(); await p.waitForTimeout(1500)
      const b = await L.read(`bookings/${L.STUDENT}/${id}`)
      console.log(`    locked=${locked}: ${d} → ${b && b.date}`)
      if (locked) check(b && b.date >= L.dayPlus(0), 'з блокуванням — не раніше сьогодні')
      else check(b && b.date < L.dayPlus(0), 'без блокування — перенесено на минулий день')
      await noErrors(errs, p); await p.close()
    }
  },

  // Урок з минулого дня: перенести й скопіювати на майбутній день (блокування минулих вимкнено)
  async 'урок з минулого дня — перенос і копія на майбутнє'(browser) {
    for (const mode of ['move', 'copy']) {
      await L.seed(); const past = L.dayPlus(-1), fut = L.dayPlus(1); const errs = []
      const id = await L.seedBooking(past, '10:00')
      const p = await newPage(browser, errs)
      await login(p)
      const g = 'const g = [...document.querySelectorAll("div")].find(e => e.scrollWidth > e.clientWidth + 20 && getComputedStyle(e).overflowX !== "hidden" && getComputedStyle(e).overflowX !== "visible");'
      const w = (await p.getByTestId(`col-${L.dayPlus(0)}`).first().boundingBox()).width + 4
      await p.evaluate(`(() => { ${g} g.scrollLeft -= ${Math.round(w * 2)} })()`)
      await p.waitForTimeout(800)
      const card = p.locator('.slot-base', { hasText: 'Петро' }).first()
      check(await card.count() === 1, `${mode}: минулий урок видно`)
      const bb = await card.boundingBox()
      const tcol = await p.getByTestId(`col-${fut}`).first().boundingBox()
      const x = bb.x + bb.width / 2, y = bb.y + bb.height / 2
      await p.mouse.move(x, y); await p.mouse.down(); await p.waitForTimeout(900)
      let sx = x, sy = y
      if (mode === 'copy') {
        await p.mouse.up(); await p.waitForTimeout(500)
        const btn = p.getByTestId('copy-btn').first()
        check(await btn.count() === 1, 'copy: значок копіювання є')
        const cb = await btn.boundingBox(); sx = cb.x + cb.width / 2; sy = cb.y + cb.height / 2
        await p.mouse.move(sx, sy); await p.mouse.down()
      } else {
        for (let i = 1; i <= 5; i++) { await p.mouse.move(x, y + 8 * i); await p.waitForTimeout(30) }
      }
      const tx = tcol.x + tcol.width / 2
      for (let i = 1; i <= 12; i++) { await p.mouse.move(sx + (tx - sx) * i / 12, sy + 40); await p.waitForTimeout(30) }
      await p.waitForTimeout(400)
      await p.mouse.up(); await p.waitForTimeout(1800)
      const all = Object.values((await L.read(`bookings/${L.STUDENT}`)) || {}).filter(b => b.status !== 'cancelled')
      console.log(`    ${mode}: ` + all.map(b => b.date + ' ' + b.time).join(', '))
      if (mode === 'move') check(all.length === 1 && all[0].date === fut, 'move: минулий урок перенесено на завтра')
      else check(all.length === 2 && all.some(b => b.date === fut) && all.some(b => b.date === past), 'copy: копію минулого уроку поставлено на завтра')
      await noErrors(errs, p); await p.close()
    }
  },

  async 'кнопка «Сьогодні» повертає з першого натискання'(browser) {
    await L.seed(); const errs = []
    const p = await newPage(browser, errs)
    await login(p)
    const g = 'const g = [...document.querySelectorAll("div")].find(e => e.scrollWidth > e.clientWidth + 20 && getComputedStyle(e).overflowX !== "hidden" && getComputedStyle(e).overflowX !== "visible");'
    const sl = () => p.evaluate(`(() => { ${g} return g ? Math.round(g.scrollLeft) : -1 })()`)
    await p.waitForFunction(`(() => { ${g} return !!g })()`, null, { timeout: 10000 }) // календар ще міг не намалюватись
    const today = await sl()
    await p.evaluate(`(() => { ${g} g.scrollLeft += 4000 })()`)
    await p.waitForTimeout(500)
    await p.locator('button[title="Сьогодні"]').click()
    await p.waitForTimeout(900)
    const now = await sl()
    console.log(`    ${today} → +4000 → ${now}`)
    check(Math.abs(now - today) <= 2, 'одне натискання «Сьогодні» повертає на сьогодні')
    await noErrors(errs, p); await p.close()
  },

  async 'час на картці змінюється одразу при перетягуванні'(browser) {
    await L.seed(); const d = L.dayPlus(1); await L.seedBooking(d, '10:00'); const errs = []
    const p = await newPage(browser, errs)
    await login(p)
    const card = p.locator('.slot-base', { hasText: 'Петро' }).first(); const bb = await card.boundingBox()
    const x = bb.x + bb.width / 2, y = bb.y + bb.height / 2
    await p.mouse.move(x, y); await p.mouse.down(); await p.waitForTimeout(900)
    for (let i = 1; i <= 10; i++) { await p.mouse.move(x, y + 15 * i); await p.waitForTimeout(40) }
    await p.waitForTimeout(300)
    const txt = await card.innerText()
    console.log(`    під час перетягування: ${txt.replace(/\s+/g, ' ')}`)
    check(!/10:00/.test(txt) && /\d\d:\d\d/.test(txt), 'під пальцем на картці вже новий час')
    await p.mouse.up(); await p.waitForTimeout(1200)
    await noErrors(errs, p); await p.close()
  },

  async 'перенесення: підказка про чергу на старий час'(browser) {
    for (const queued of [true, false]) {
      await L.seed(); const d = L.dayPlus(1); await L.seedBooking(d, '10:00'); const errs = []
      if (queued) for (const u of ['q1', 'q2']) await L.put(`queue/${d}_10:00/entries/${u}`, { uid: u, status: 'waiting', addedAt: 1 })
      const p = await newPage(browser, errs)
      await login(p)
      const bb = await p.locator('.slot-base', { hasText: 'Петро' }).first().boundingBox()
      const x = bb.x + bb.width / 2, y = bb.y + bb.height / 2, hint = p.getByTestId('move-queue-hint')
      check(await hint.count() === 0, 'до перетягування підказки немає')
      await p.mouse.move(x, y); await p.mouse.down(); await p.waitForTimeout(900)
      for (let i = 1; i <= 10; i++) { await p.mouse.move(x, y + 15 * i); await p.waitForTimeout(40) }
      if (queued) {
        const txt = await hint.innerText({ timeout: 5000 })
        check(/Черга на 10:00: 2 · запишемо першого/.test(txt), `підказка: ${txt}`)
        if (process.env.HINT_SHOT) await p.screenshot({ path: process.env.HINT_SHOT })
      } else check(await hint.count() === 0, 'черги немає — підказки немає')
      await p.mouse.up()
      if (queued) await hint.waitFor({ state: 'detached', timeout: 8000 })
      else await p.waitForTimeout(1200)
      await noErrors(errs, p); await p.close()
    }
  },

  async 'підтвердження присутності: ✅ у розкладі і «Нагадати»'(browser) {
    await L.seed(); const d = L.dayPlus(1); const errs = []
    await L.seedBooking(d, '10:00', 'bk-ok'); await L.put(`bookings/${L.STUDENT}/bk-ok/studentConfirmed`, true)
    await L.seedBooking(d, '14:00', 'bk-wait')
    const p = await newPage(browser, errs)
    await login(p)
    check(await p.getByTestId('slot-confirmed').count() === 1, 'позначка ✅ лише на підтвердженому записі')
    await p.screenshot({ path: 'dist-e2e/confirm-schedule.png' })
    const wait = p.locator('.slot-base', { hasText: 'Петро' }).filter({ hasNot: p.getByTestId('slot-confirmed') }).first()
    const bb = await wait.boundingBox(); await p.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2)
    await p.getByTestId('attendance-wait').waitFor({ timeout: 5000 })
    check(true, 'у картці непідтвердженого — «Ще не підтвердив»')
    await p.screenshot({ path: 'dist-e2e/confirm-modal.png' })
    await p.getByTestId('attendance-remind').click()
    await p.waitForTimeout(1200)
    const tasks = Object.values((await L.read('push_tasks')) || {})
    const t = tasks.find(x => x.kind === 'confirmReminder')
    check(!!t && t.targets.length === 1 && t.targets[0].bookingId === 'bk-wait' && t.targets[0].uid === L.STUDENT, 'нагадування поставлено лише непідтвердженому')
    await noErrors(errs, p); await p.close()
  },

  async 'ціна: знижка учня враховується у майстрі й лишається після перетягування'(browser) {
    await L.seed(); const d = L.dayPlus(1), errs = []; await L.put(`users/${L.STUDENT}/discount`, 100)
    const p = await newPage(browser, errs)
    await login(p)
    await p.getByRole('button', { name: 'Новий запис' }).first().click()
    await p.getByTestId('nb-student-' + L.STUDENT).click()
    await p.locator('[data-testid^=nb-day-]').first().waitFor({ timeout: 5000 })
    if (!(await p.getByTestId('nb-day-' + d).count())) await p.getByRole('button', { name: 'Наступний місяць' }).click()
    await p.getByTestId('nb-day-' + d).click()
    await p.getByTestId('nb-time-10:00').click()
    await p.getByTestId('nb-svc-svc1').click()
    await p.getByTestId('nb-confirm').click({ timeout: 5000 })
    await p.waitForTimeout(1500)
    const one = async () => Object.values((await L.read(`bookings/${L.STUDENT}`)) || {})[0] || {}
    const b = await one()
    check(b.price === 500 && b.discountAmt === 100, `ціна зі знижкою: ${b.price}, знижка ${b.discountAmt}`)
    check(b.serviceName === 'Урок водіння', 'назва послуги збережена')
    await p.waitForTimeout(1500)
    const bb = await p.locator('.slot-base', { hasText: 'Петро' }).first().boundingBox()
    const x = bb.x + bb.width / 2, y = bb.y + bb.height / 2
    await p.mouse.move(x, y); await p.mouse.down(); await p.waitForTimeout(900)
    for (let i = 1; i <= 10; i++) { await p.mouse.move(x, y + 25 * i); await p.waitForTimeout(40) }
    await p.mouse.up(); await p.waitForTimeout(3500)
    const a = await one()
    check(a.time !== '10:00' && a.price === 500 && a.discountAmt === 100, `після перенесення на ${a.time}: ${a.price}`)
    await noErrors(errs, p); await p.close()
  },
  async 'свайп по картці не «заморожує» її: скасування видно одразу'(browser) {
    await L.seed(); const d = L.dayPlus(1), errs = []; const id = await L.seedBooking(d, '10:00')
    const p = await newPage(browser, errs)
    await login(p)
    const card = p.locator('.slot-base', { hasText: 'Петро' }), bb = await card.first().boundingBox()
    const x = bb.x + bb.width / 2, y = bb.y + bb.height / 2
    await p.mouse.move(x, y); await p.mouse.down()
    for (let i = 1; i <= 8; i++) { await p.mouse.move(x - 4 * i, y); await p.waitForTimeout(15) }
    await p.mouse.up()
    await L.put(`bookings/${L.STUDENT}/${id}/status`, 'cancelled')
    await card.first().waitFor({ state: 'detached', timeout: 6000 }).catch(() => {})
    check(await card.count() === 0, 'скасований урок зник з розкладу')
    await noErrors(errs, p); await p.close()
  },
  async 'майстер: недописаний номер нового учня далі не пускає'(browser) {
    await L.seed(); const errs = []
    const p = await newPage(browser, errs)
    await login(p)
    await p.getByRole('button', { name: 'Новий запис' }).first().click()
    await p.getByRole('button', { name: /Новий учень/ }).first().click()
    await p.getByPlaceholder(/імʼя|ім'я/i).first().fill('Нова Учениця')
    const next = p.getByRole('button', { name: /^Далі/ }), tel = p.locator('input[type=tel]').first()
    await tel.fill('67111'); check(await next.isDisabled(), 'номер з 5 цифр — «Далі» неактивна')
    await tel.fill('671112233'); check(await p.getByTestId('nb-dupe').count() === 1, 'номер наявного учня — попередження')
    await tel.fill('671112244'); check(await next.isEnabled() && await p.getByTestId('nb-dupe').count() === 0, 'повний новий номер — можна далі')
    await noErrors(errs, p); await p.close()
  },
  async 'відміна зміни тривалості'(browser) {
    await L.seed(); const d = L.dayPlus(1), errs = []; const id = await L.seedBooking(d, '10:00')
    const p = await newPage(browser, errs)
    await login(p)
    const h = await p.locator('.slot-base', { hasText: 'Петро' }).first().locator('.slot-handle.bottom').boundingBox()
    const x = h.x + h.width / 2, y = h.y + h.height / 2
    await p.mouse.move(x, y); await p.mouse.down(); await p.waitForTimeout(900)
    for (let i = 1; i <= 10; i++) { await p.mouse.move(x, y + 5 * i); await p.waitForTimeout(40) }
    await p.mouse.up(); await p.waitForTimeout(3000)
    const a = await L.read(`bookings/${L.STUDENT}/${id}`)
    check(a.durMin > 60 && a.price > 600, `подовжено: ${a.durMin} хв, ${a.price}`)
    await p.getByRole('button', { name: 'Відмінити' }).click(); await p.waitForTimeout(3500)
    const b = await L.read(`bookings/${L.STUDENT}/${id}`)
    check(b.durMin === 60 && b.price === 600 && b.time === '10:00', `повернуто: ${b.durMin} хв, ${b.price}`)
    await noErrors(errs, p); await p.close()
  },
  async 'картка запису: форма не закривається від чужих змін, ціна лишається авто; скасований урок видно'(browser) {
    await L.seed(); const d = L.dayPlus(1), errs = [], bk = `bookings/${L.STUDENT}/bk-1`; await L.seedBooking(d, '10:00')
    const other = { id: 'bk-9', date: d, time: '15:00', durationHours: 1, price: 600, serviceId: 'svc1', serviceType: 'private', status: 'confirmed', studentName: 'Олег Інший', createdAt: 1 }
    await L.put('bookings/stu-9/bk-9', other)
    const p = await newPage(browser, errs)
    await login(p)
    const card = p.locator('.slot-base', { hasText: 'Петро' }).first(), cancel = p.getByRole('button', { name: 'Скасувати запис' })
    await card.click(); await cancel.waitFor({ timeout: 5000 })
    await p.getByRole('button', { name: /Редагувати ціну/ }).click()
    await L.put('bookings/stu-9/bk-9/note', 'зміна в іншому записі'); await p.waitForTimeout(1200)
    const save = p.getByRole('button', { name: 'Зберегти', exact: true }).first()
    check(await save.isVisible(), 'змінився інший запис — форма лишилась відкритою')
    await p.getByRole('button', { name: '90', exact: false }).filter({ hasText: /^(90|1,5|1:30)/ }).first().click()
    await save.click(); await p.waitForTimeout(3000)
    let b = await L.read(bk)
    check(b.durMin === 90 && b.manualPrice == null && b.price === 900, `змінено лише тривалість — ціна авто (${b.durMin} хв, ${b.price}, ручна: ${b.manualPrice ?? 'ні'})`)
    await cancel.click(); await cancel.waitFor({ state: 'detached', timeout: 4000 }).catch(() => {})
    check(await cancel.count() === 0, 'після зміни й скасування вікно закрилось')
    // Скасування з іншого пристрою, поки картка відкрита
    await p.locator('.slot-base', { hasText: 'Олег' }).first().click(); await cancel.waitFor({ timeout: 5000 })
    await L.put('bookings/stu-9/bk-9/status', 'cancelled')
    await p.getByTestId('booking-gone').waitFor({ timeout: 4000 }).catch(() => {})
    check(await p.getByTestId('booking-gone').count() === 1, 'видно «Цей урок уже скасовано»')
    await cancel.waitFor({ state: 'detached', timeout: 7000 }).catch(() => {})
    check(await cancel.count() === 0, 'вікно закрилось саме')
    await noErrors(errs, p); await p.close()
  },
  async 'слоти дня: «Сітка» й тап по даті не чіпають закриті вручну, VIP і ціни'(browser) {
    await L.seed(); const errs = [], d = L.dayPlus(1), ts = `timeslots/${d}`; await L.put('admin_settings/slotGenDays', 2); await L.put('admin_settings/weekSchedule', Array.from({ length: 7 }, () => ({ enabled: true, start: 9, end: 18 }))); // не залежить від дня тижня
    await L.put('admin_settings/lunchEnabled', false)
    await L.put(ts, { slot0900: { time: '09:00', available: true }, slot1000: { time: '10:00', available: false, adminBlocked: true }, slot1100: { time: '11:00', available: true, vipOnly: true }, slot1400: { time: '14:00', available: true, fixedPrice: 900 } })
    const p = await newPage(browser, errs); p.on('dialog', x => x.accept())
    await login(p)
    const btn = p.getByTestId('slots-grid-btn')
    await btn.click(); await p.waitForTimeout(2500)
    let v = await L.read(ts)
    check(!v.slot0900 && v.slot1000?.adminBlocked === true && v.slot1100?.vipOnly === true && v.slot1400?.fixedPrice === 900, '«Сітка» прибрала лише звичайні вільні: ' + Object.keys(v))
    await btn.click(); await p.waitForTimeout(3000)
    v = await L.read(ts)
    check(v.slot0900?.available === true && v.slot1000?.available === false && v.slot1000.adminBlocked === true && v.slot1100?.vipOnly === true && v.slot1400?.fixedPrice === 900, '«Сітка» знову відкрила вільні, решту не зачепила' + JSON.stringify(v).slice(0, 700))
    const head = p.getByTestId(`col-${d}`).first()
    await head.click(); await p.waitForTimeout(1800); v = await L.read(ts)
    check(!v.slot0900 && v.slot1000?.adminBlocked === true, 'тап по даті прибрав вільні, закритий лишився')
    await head.click(); await p.waitForTimeout(1800); v = await L.read(ts)
    check(v.slot0900?.available === true && v.slot1000?.available === false, 'другий тап повернув вільні, закритий лишився закритим' + JSON.stringify(v).slice(0, 700))
    await noErrors(errs, p); await p.close()
  },
  async 'меню: ✕ на особистій події повертає час учням; «Вільний слот» не відкриває час уроку'(browser) {
    await L.seed(); const errs = [], d = L.dayPlus(1); await L.put('admin_settings/lunchEnabled', false)
    await L.seedBooking(d, '10:00')
    await L.put(`timeslots/${d}/slot1500`, { time: '15:00', available: false, personal: true, bookingStart: true })
    await L.put('bookings/personal/pe1', { id: 'pe1', type: 'personal', status: 'personal', date: d, time: '15:00', startMin: 900, durMin: 60, studentName: 'Лікар', name: 'Лікар' })
    const p = await newPage(browser, errs); await login(p)
    const c = await p.locator('.slot-base', { hasText: 'Лікар' }).first().boundingBox()
    await p.mouse.move(c.x + c.width / 2, c.y + c.height / 2); await p.mouse.down(); await p.waitForTimeout(900); await p.mouse.up(); await p.waitForTimeout(600)
    await p.locator('[data-qc]').first().click(); await p.waitForTimeout(2500)
    const s = await L.read(`timeslots/${d}/slot1500`)
    check(s?.available === true && s.personal == null, 'слот 15:00 вільний і без позначки «особисте»')
    await longTap(p, d, '11:00')
    await p.getByRole('button', { name: /Вільний слот/ }).waitFor({ timeout: 5000 })
    check(await p.getByRole('button', { name: '10:00', exact: true }).count() === 0 && await p.getByRole('button', { name: '12:00', exact: true }).count() === 1, 'час уроку серед варіантів не показано')
    await noErrors(errs, p); await p.close()
  },
  async 'майстер нового запису (з банером встановлення)'(browser) {
    await L.seed(); const d = L.dayPlus(2); const errs = []
    const p = await newPage(browser, errs, { withBanner: true }) // регрес: банер перекривав «Далі»/«Створити»
    await login(p)
    await p.getByRole('button', { name: 'Новий запис' }).first().click()
    await p.getByTestId('nb-student-' + L.STUDENT).click()
    await p.locator('[data-testid^=nb-day-]').first().waitFor({ timeout: 5000 }) // крок дати
    for (let i = 0; i < 2 && !(await p.getByTestId('nb-day-' + d).count()); i++) await p.getByRole('button', { name: 'Наступний місяць' }).click()
    await p.getByTestId('nb-day-' + d).click()
    await p.getByTestId('nb-time-10:00').click()
    await p.getByTestId('nb-svc-svc1').click()
    await p.getByTestId('nb-confirm').click({ timeout: 5000 })
    await p.waitForTimeout(1500)
    const list = Object.values((await L.read(`bookings/${L.STUDENT}`)) || {})
    check(list.length === 1, 'створено 1 запис учню')
    const b = list[0] || {}
    check(b.date === d && b.time === '10:00' && b.serviceId === 'svc1', `запис на ${d} 10:00, послуга svc1`)
    check(b.status === 'confirmed' && b.createdBy === 'admin', 'статус confirmed, createdBy=admin')
    const slot = await L.read(`timeslots/${d}/slot1000`)
    check(slot && slot.available === false, 'слот 10:00 зайнято')
    await noErrors(errs, p); await p.close()
  },

  async 'меню довгого тапу: вільний слот'(browser) {
    await L.seed(); const d = L.dayPlus(2); const errs = []
    const p = await newPage(browser, errs)
    await login(p)
    await longTap(p, d, '14:00')
    await p.getByRole('button', { name: /Вільний слот/ }).click()
    await p.waitForTimeout(1200)
    const slot = await L.read(`timeslots/${d}/slot1400`)
    check(slot && slot.available === true, 'створено вільний слот 14:00' + (slot ? '' : ' (є: ' + Object.keys((await L.read(`timeslots/${d}`)) || {}).join(',') + ')'))
    await noErrors(errs, p); await p.close()
  },

  async 'опції слота: блокування і видалення'(browser) {
    await L.seed(); const d = L.dayPlus(2); const errs = []
    await L.put(`timeslots/${d}/slot1400`, { time: '14:00', available: true })
    const p = await newPage(browser, errs)
    await login(p)
    await longTap(p, d, '14:00')
    await p.getByRole('button', { name: /Заблокувати слот/ }).click()
    await p.waitForTimeout(1200)
    let slot = await L.read(`timeslots/${d}/slot1400`)
    check(slot && slot.adminBlocked === true && slot.available === false, 'слот заблоковано (adminBlocked)')
    await longTap(p, d, '14:00')
    await p.getByRole('button', { name: /Видалити слот/ }).click()
    await p.waitForTimeout(1200)
    slot = await L.read(`timeslots/${d}/slot1400`)
    check(!slot, 'слот видалено')
    await noErrors(errs, p); await p.close()
  },

  async 'обід: перенос і зміна тривалості з підтвердженням'(browser) {
    await L.seed(); const d = L.dayPlus(1); const errs = []
    // Усі дні робочі з обідом 12–13 (інакше вихідний за шаблоном не має обіду)
    await L.put('admin_settings/weekSchedule', Array.from({ length: 7 }, () => ({ enabled: true, start: 9, end: 18, lunchEnabled: true, lunchStart: 12, lunchEnd: 13 })))
    const p = await newPage(browser, errs)
    await login(p)
    const block = p.getByTestId('lunch-' + d)
    await block.waitFor({ timeout: 5000 })
    // Довгий тап + рух униз на висоту обіду (1 год)
    const drag = async (loc, dy) => {
      const bb = await loc.boundingBox(); const x = bb.x + bb.width / 2, y = bb.y + bb.height / 2
      await p.mouse.move(x, y); await p.mouse.down(); await p.waitForTimeout(900)
      for (let i = 1; i <= 10; i++) { await p.mouse.move(x, y + dy * i / 10); await p.waitForTimeout(30) }
      await p.mouse.up(); await p.waitForTimeout(400)
    }
    const hourPx = (await block.boundingBox()).height
    await drag(block, hourPx)
    await p.getByTestId('lunch-confirm').waitFor({ timeout: 5000 })
    check(await p.getByTestId('lunch-confirm').getByText('13:00–14:00').count() === 1, 'підтвердження показує новий час 13:00–14:00')
    await p.getByTestId('lunch-cancel').click()
    await p.waitForTimeout(1500)
    const ov0 = ((await L.read('admin_settings/dateOverrides')) || []).find(o => o && o.date === d)
    check(!ov0, 'скасування нічого не зберегло')
    await drag(block, hourPx)
    await p.getByTestId('lunch-ok').click({ timeout: 5000 })
    await p.waitForTimeout(1500)
    let ov = ((await L.read('admin_settings/dateOverrides')) || []).find(o => o && o.date === d)
    check(ov && ov.lunchEnabled === true && ov.lunchStart === 13 && ov.lunchEnd === 14, 'обід цього дня перенесено на 13–14' + (ov ? ` (є ${ov.lunchStart}–${ov.lunchEnd})` : ''))
    const ws = await L.read('admin_settings/weekSchedule')
    check(Array.isArray(ws) && ws.every(w => w.lunchStart === 12 && w.lunchEnd === 13), 'тижневий графік не змінився' + (Array.isArray(ws) ? ` (${ws.map(w => `${w.lunchStart}–${w.lunchEnd}`).join(', ')})` : ` (${JSON.stringify(ws)})`))
    await drag(p.getByTestId('lunch-resize-' + d), hourPx)
    await p.getByTestId('lunch-ok').click({ timeout: 5000 })
    await p.waitForTimeout(1500)
    ov = ((await L.read('admin_settings/dateOverrides')) || []).find(o => o && o.date === d)
    check(ov && ov.lunchStart === 13 && ov.lunchEnd === 15, 'обід розтягнуто до 15:00' + (ov ? ` (є ${ov.lunchStart}–${ov.lunchEnd})` : ''))
    await noErrors(errs, p); await p.close()
  },

  async 'пакети: список годин, що не повернулись після перенесення'(browser) {
    await L.seed(); const errs = []; const d = L.dayPlus(-3)
    await L.put(`lessonPackages/${L.STUDENT}/p1`, { status: 'active', hours: 10, hoursLeft: 8, amount: 9000, uses: { o: 1, ok: 1 } })
    const B = (time, payment) => ({ date: d, time, durationHours: 1, status: 'cancelled', cancelledBy: 'student', payment: { method: 'package', packageId: 'p1', ...payment } })
    await L.put(`bookings/${L.STUDENT}`, { o: B('10:00', { status: 'transferred', transferredTo: 'n' }), n: B('14:00', { status: 'returned_to_package', transferredFrom: 'o' }), ok: B('16:00', { status: 'paid' }) })
    const p = await newPage(browser, errs); await login(p)
    await p.evaluate(() => localStorage.setItem('admin_tab', 'settings')); await p.reload(); await p.waitForTimeout(1500)
    await p.locator('button', { hasText: 'Оплата' }).first().click(); await p.waitForTimeout(600)
    if (!await p.getByTestId('lp-mode').count()) await p.getByText(/Онлайн-оплата/).first().click()
    await p.getByTestId('lost-hours').first().waitFor({ timeout: 8000 })
    check(await p.getByTestId('lost-hours').count() === 1 && /1 год/.test(await p.getByTestId('lost-hours').innerText()) && /14:00/.test(await p.getByTestId('lost-hours').innerText()), 'показано лише втрачену годину')
    check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'сторінка не ширша за екран')
    await noErrors(errs, p); await p.close()
  },

  async 'особиста подія о 14:15: після видалення слот 14:00 знову вільний'(browser) {
    await L.seed(); const d = L.dayPlus(1); const errs = []
    await L.put('admin_settings/lunchEnabled', false)
    for (const t of ['14:00', '15:00']) await L.put(`timeslots/${d}/slot${t.replace(':', '')}`, { time: t, available: true })
    await L.put('bookings/personal/pe1', { id: 'pe1', type: 'personal', status: 'personal', date: d, time: '14:15', startMin: 855, durMin: 60, studentName: 'Лікар', name: 'Лікар' })
    const p = await newPage(browser, errs)
    await login(p)
    const pe = p.locator('.slot-base', { hasText: 'Лікар' }).first(); await pe.waitFor({ timeout: 10000 })
    for (let i = 0; i < 20 && (await L.read(`timeslots/${d}/slot1400/available`)) !== false; i++) await p.waitForTimeout(300)
    check((await L.read(`timeslots/${d}/slot1400/available`)) === false, 'подія закрила слот 14:00')
    const bb = await pe.boundingBox()
    await p.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2); await p.waitForTimeout(800)
    await p.getByRole('button', { name: 'Видалити подію' }).click({ timeout: 5000 })
    await p.waitForTimeout(2500)
    check((await L.read(`timeslots/${d}/slot1400/available`)) === true, 'слот 14:00 знову вільний')
    check((await L.read(`timeslots/${d}/slot1500/available`)) === true, 'слот 15:00 знову вільний')
    await noErrors(errs, p); await p.close()
  },

  async 'статистика: ціль доходу переїжджає із загальнодоступних налаштувань'(browser) {
    await L.seed(); await L.put('admin_settings/incomeGoal', 50000); const errs = []
    const p = await newPage(browser, errs)
    await login(p)
    await p.getByRole('button', { name: 'Ще' }).first().click(); await p.getByRole('button', { name: /Статист/ }).first().click()
    for (let i = 0; i < 30 && (await L.read('admin_data/incomeGoal')) !== 50000; i++) await p.waitForTimeout(200)
    check((await L.read('admin_data/incomeGoal')) === 50000, 'ціль у закритому admin_data')
    check((await L.read('admin_settings/incomeGoal')) == null, 'із публічних налаштувань прибрано')
    await noErrors(errs, p); await p.close()
  },

  async 'особиста подія'(browser) {
    await L.seed(); const d = L.dayPlus(2); const errs = []
    const p = await newPage(browser, errs)
    await login(p)
    await longTap(p, d, '14:00')
    await p.getByRole('button', { name: /Особиста подія/ }).click()
    await p.getByPlaceholder(/Лікар/).fill('Лікар')
    await p.getByRole('button', { name: 'Зберегти' }).click({ timeout: 5000 })
    await p.waitForTimeout(1500)
    const list = Object.values((await L.read('bookings/personal')) || {})
    check(list.length === 1 && list[0].date === d && list[0].startMin === 840, 'особисту подію збережено на 14:00')
    // Перегляд події (PersonalEventSheet)
    const pe = p.locator('.slot-base', { hasText: 'Лікар' }).first()
    // блок анімований — клік за координатами, без очікування «стабільності»
    const bb = await pe.boundingBox()
    await p.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2)
    await p.waitForTimeout(800)
    await p.getByRole('button', { name: 'Видалити подію' }).click({ timeout: 5000 })
    await p.waitForTimeout(1200)
    check(!(await L.read('bookings/personal')), 'подію видалено з картки перегляду')
    await noErrors(errs, p); await p.close()
  },
}

;(async () => {
  // Порт уже зайнятий (лишився preview з попереднього прогону, навіть іншого репозиторію) — інакше тести мовчки йшли б у чужий застосунок
  try { await fetch(URL); console.error(`✗ порт ${PORT} зайнятий — зупиніть старий vite preview`); process.exit(1) } catch { /* вільний — добре */ }
  // detached + kill(-pid): npx запускає vite дочірнім процесом, і preview.kill() лишав його жити
  const preview = spawn('npx', ['vite', 'preview', '--outDir', 'dist-e2e', '--port', String(PORT), '--strictPort'], { cwd: path.join(__dirname, '../..'), stdio: 'ignore', detached: true })
  const browser = await L.launch()
  try {
    await waitFor(URL)
    const only = process.env.E2E_ONLY
    const [part, parts] = (process.env.E2E_SHARD || '1/1').split('/').map(Number) // «2/3» — кожен третій сценарій, починаючи з другого (паралельні запуски)
    for (const [name, fn] of Object.entries(scenarios).filter((_, i) => i % parts === part - 1)) {
      if (only && !name.includes(only)) continue
      console.log('Сценарій: ' + name)
      try { await fn(browser) } catch (e) { fail.push(name + ': ' + e.message.split('\n')[0]); console.error('  ✗ виняток:', e.message.split('\n').slice(0, 3).join(' | ')) }
    }
  } finally { await browser.close(); try { process.kill(-preview.pid) } catch { preview.kill() } }
  if (fail.length) { console.error(`\nПровалено: ${fail.length}`); process.exit(1) }
  console.log('\nE2E: усе ок')
})()
