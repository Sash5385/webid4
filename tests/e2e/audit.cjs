// Аудит верстки адмінки: усі вкладки й основні вікна × теми × ширини → shots/audit/ (скріншоти, index.html, report.json).
// Запуск: npm run audit:ui  (збірка проти емулятора + firebase emulators:exec, як e2e).
// Параметри: AUDIT_THEMES=fog,dark,light  AUDIT_WIDTHS=320,375,768  AUDIT_ONLY=<частина назви екрана>  AUDIT_CONTRAST=1
// Дані — тестові (довгі імена/послуги/примітки), щоб ловити обрізання й переповнення.
const { spawn } = require('child_process')
const path = require('path'), fs = require('fs')
const L = require('./lib.cjs')
const DETECT = require('./audit-detect.cjs')
const writeReport = require('./audit-report.cjs')

const ROOT = path.join(__dirname, '../..'), OUT = path.join(ROOT, 'shots/audit')
const PORT = 4185, URL = `http://localhost:${PORT}`
const THEMES = (process.env.AUDIT_THEMES || 'fog,dark,light').split(',')
const WIDTHS = (process.env.AUDIT_WIDTHS || '320,375,768').split(',').map(Number)
const ONLY = process.env.AUDIT_ONLY || '', CONTRAST = process.env.AUDIT_CONTRAST === '1'
const LONG = 'Олександра Костянтинівна Вишневецька-Довгоруківська'
const LONG_SVC = 'Підготовка до іспиту в сервісному центрі МВС (автомат)'
const report = []

async function seedRich(theme) {
  await L.seed()
  const st = { workStart: 8, workEnd: 20, lunchEnabled: true, lunchStart: 12, lunchEnd: 13, weekends: [], interval: 60, timeStep: 60,
    theme: theme === 'light' ? 'light' : 'dark', uiFog: theme === 'fog' }
  await L.put('admin_settings', st)
  await L.put('admin_data/services', [
    { id: 'svc1', name: 'Урок водіння', type: 'private', price: 600, duration: 60, active: true },
    { id: 'svc2', name: LONG_SVC, type: 'private', price: 1250, duration: 90, active: true },
  ])
  const users = {
    'stu-1': { profile: { name: 'Петро Учень', phone: '+380671112233', studentType: 'private', createdAt: Date.now() } },
    'stu-2': { profile: { name: LONG, phone: '+380991234567', studentType: 'private', createdAt: Date.now() } },
    'stu-3': { profile: { name: 'Іван', phone: '+380501112233', studentType: 'school', createdAt: Date.now() } },
  }
  for (const [uid, u] of Object.entries(users)) await L.put(`users/${uid}`, u)
  const d0 = L.dayPlus(0), d1 = L.dayPlus(1), dm = L.dayPlus(-2)
  const bk = (uid, id, date, time, x = {}) => L.put(`bookings/${uid}/${id}`, { id, date, time, durationHours: 1, price: 600, serviceId: 'svc1', serviceName: 'Урок водіння', serviceType: 'private', status: 'confirmed', studentName: users[uid].profile.name, phone: users[uid].profile.phone, createdAt: Date.now() - 3600e3, ...x })
  await bk('stu-1', 'b1', d0, '09:00', { studentConfirmed: true })
  await bk('stu-2', 'b2', d0, '10:00', { serviceId: 'svc2', serviceName: LONG_SVC, durationHours: 1.5, price: 1250, studentNote: 'Заберіть мене біля метро Лівобережна, вихід до ТРЦ, будь ласка' })
  await bk('stu-3', 'b3', d0, '14:00', { status: 'pending' })
  await bk('stu-1', 'b4', d1, '11:00')
  await bk('stu-2', 'b5', d1, '15:00', { status: 'cancelled', cancelledBy: 'student', cancelledAt: Date.now() - 1000 })
  await bk('stu-3', 'b6', dm, '09:00', { status: 'completed' })
  await L.put('bookings/personal/p1', { id: 'p1', date: d1, time: '17:00', durationHours: 1, userId: 'personal', status: 'personal', studentName: 'Техогляд автомобіля і заміна масла в сервісі' })
  for (const [date, time, uid] of [[d0, '09:00', 'stu-1'], [d0, '10:00', 'stu-2'], [d0, '14:00', 'stu-3'], [d1, '11:00', 'stu-1']])
    await L.put(`timeslots/${date}/slot${time.replace(':', '')}`, { time, available: false, bookedBy: uid, bookingStart: true })
  await L.put('chats/stu-2', { m1: { from: 'student', text: 'Добрий день! Чи можна перенести завтрашній урок на пізніший час, бо я затримуюсь на роботі до сьомої?', ts: Date.now() - 6e5 }, m2: { from: 'admin', text: 'Так, давайте о 18:00', ts: Date.now() - 3e5 } })
}

async function waitFor(url, ms = 20000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if ((await fetch(url)).ok) return } catch { /* ще не піднявся */ } await new Promise(r => setTimeout(r, 300)) } throw new Error('preview не піднявся') }
const want = tag => !ONLY || tag.includes(ONLY)
async function shot(p, tag) {
  await p.waitForTimeout(700)
  report.push({ tag, issues: await p.evaluate(DETECT, CONTRAST) })
  await p.screenshot({ path: `${OUT}/${tag}.png` })
}
// Крок аудиту: виконати дію і зняти екран; помилка дії — теж у звіт, аудит іде далі
async function step(tag, fn) {
  if (!want(tag)) return
  try { await fn() } catch (e) { report.push({ tag, issues: [['ПОМИЛКА СЦЕНАРІЮ', e.message.split('\n')[0]]] }) }
}
const newBtn = p => p.getByRole('button', { name: 'Новий запис' }).first()
async function openTab(p, t) { await p.evaluate(t => localStorage.setItem('admin_tab', t), t); await p.reload(); await p.waitForTimeout(2200) }

;(async () => {
  fs.mkdirSync(OUT, { recursive: true })
  for (const f of fs.readdirSync(OUT)) fs.unlinkSync(path.join(OUT, f))
  const preview = spawn(path.join(ROOT, 'node_modules/.bin/vite'), ['preview', '--outDir', 'dist-e2e', '--port', String(PORT), '--strictPort'], { cwd: ROOT, stdio: 'ignore', detached: true })
  const browser = await L.launch()
  try {
    await waitFor(URL)
    for (const theme of THEMES) {
      await seedRich(theme)
      for (const w of WIDTHS) {
        const ctx = await browser.newContext({ viewport: { width: w, height: w >= 700 ? 1024 : 700 }, isMobile: w < 700, hasTouch: true })
        const p = await ctx.newPage()
        await L.mockAuth(p)
        // initScript спрацьовує на кожен reload — стартову вкладку ставимо лише раз
        await p.addInitScript(() => { localStorage.setItem('nav_add_hint_seen', '1'); localStorage.setItem('pwa_install_offered', '1'); if (!sessionStorage.getItem('audit')) { sessionStorage.setItem('audit', '1'); localStorage.setItem('admin_tab', 'schedule') } })
        const pre = `${theme}-${w}`
        console.log('· ' + pre)
        await p.goto(URL + '/')
        await p.locator('input[type=email]').fill(L.EMAIL)
        await p.locator('input[type=password]').fill('secret1')
        await p.getByRole('button', { name: /Увійти/ }).first().click()
        await newBtn(p).waitFor({ timeout: 15000 }); await p.waitForTimeout(1500)
        await step(`${pre}-schedule`, () => shot(p, `${pre}-schedule`))
        await step(`${pre}-booking-card`, async () => {
          const bb = await p.locator('.slot-base', { hasText: 'Олександра' }).first().boundingBox()
          await p.mouse.click(bb.x + bb.width / 2, bb.y + bb.height / 2); await p.waitForTimeout(900)
          await shot(p, `${pre}-booking-card`)
          await p.evaluate(() => { const c = [...document.querySelectorAll('div')].reverse().find(d => d.scrollHeight > d.clientHeight + 50 && getComputedStyle(d).overflowY === 'auto'); if (c) c.scrollTop = c.scrollHeight })
          await shot(p, `${pre}-booking-card-bottom`)
          await p.reload(); await newBtn(p).waitFor({ timeout: 15000 }); await p.waitForTimeout(1200)
        })
        await step(`${pre}-wizard`, async () => {
          await newBtn(p).click({ timeout: 5000 }); await p.waitForTimeout(900)
          await shot(p, `${pre}-wizard`)
          await p.reload(); await p.waitForTimeout(1500)
        })
        await step(`${pre}-more`, async () => { await p.getByText('Ще', { exact: true }).last().click({ timeout: 3000 }); await shot(p, `${pre}-more`) })
        for (const t of ['journal', 'bookings', 'students', 'queue', 'services', 'chats', 'templates', 'stats', 'settings']) {
          if (!want(`${pre}-tab-${t}`) && !(t === 'students' && want(`${pre}-student-card`)) && !(t === 'chats' && want(`${pre}-chat-open`)) && !(t === 'settings' && want(`${pre}-settings`))) continue
          await openTab(p, t)
          await step(`${pre}-tab-${t}`, () => shot(p, `${pre}-tab-${t}`))
          if (t === 'students') await step(`${pre}-student-card`, async () => { await p.getByText('Олександра').first().click({ timeout: 3000 }); await p.waitForTimeout(1000); await shot(p, `${pre}-student-card`) })
          if (t === 'chats') await step(`${pre}-chat-open`, async () => { await p.getByText('Олександра').first().click({ timeout: 3000 }); await p.waitForTimeout(1000); await shot(p, `${pre}-chat-open`) })
          if (t === 'settings') for (const [g, id] of [['Учні', 'students'], ['Оплата', 'pay'], ['Сповіщ', 'notify'], ['Сервіс', 'service']])
            await step(`${pre}-settings-${id}`, async () => { await p.locator('button', { hasText: g }).first().click({ timeout: 3000 }); await p.waitForTimeout(900); await shot(p, `${pre}-settings-${id}`) })
        }
        await ctx.close()
      }
    }
  } finally { await browser.close(); try { process.kill(-preview.pid) } catch { /* вже зупинено */ } }
  writeReport(OUT, report)
})()
