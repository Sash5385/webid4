// Спільні хелпери e2e адмінки: сід бази (емулятор RTDB, справжні правила) і мок Firebase Auth.
const { chromium, devices } = require('playwright')
const NS = 'demo-e2e-default-rtdb', DB = 'http://127.0.0.1:9000'
const ADMIN_UID = 'IjyqouYBDUg5KGzs3U27PUcs8Uj1', EMAIL = 'admin@test.local'
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const dayPlus = n => { const t = new Date(); t.setDate(t.getDate() + n); return ymd(t) }
// Сід/читання — від імені «owner» (емулятор пропускає повз правила)
const OWNER = { headers: { Authorization: 'Bearer owner' } }
async function put(path, val) { const r = await fetch(`${DB}/${path}.json?ns=${NS}`, { method: 'PUT', body: JSON.stringify(val), ...OWNER }); if (!r.ok) throw new Error('seed ' + path + ' ' + r.status) }
const read = async p => (await fetch(`${DB}/${p}.json?ns=${NS}`, OWNER)).json()
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url')
const now = () => Math.floor(Date.now() / 1e3)
const idToken = () => `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ iss: 'https://securetoken.google.com/demo-e2e', aud: 'demo-e2e', auth_time: now(), user_id: ADMIN_UID, sub: ADMIN_UID, iat: now(), exp: now() + 172800, email: EMAIL, email_verified: true, firebase: { identities: { email: [EMAIL] }, sign_in_provider: 'password' } })}.`
async function mockAuth(page) {
  const user = { localId: ADMIN_UID, email: EMAIL, emailVerified: true, providerUserInfo: [{ providerId: 'password', email: EMAIL, federatedId: EMAIL, rawId: EMAIL }], lastLoginAt: String(Date.now()), createdAt: String(Date.now() - 1e6) }
  await page.route(/identitytoolkit\.googleapis\.com/, r => {
    const u = r.request().url(); const j = o => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o) })
    if (u.includes('signInWithPassword')) return j({ kind: 'x', localId: ADMIN_UID, email: EMAIL, idToken: idToken(), registered: true, refreshToken: 'rt', expiresIn: '3600' })
    if (u.includes('accounts:lookup')) return j({ kind: 'x', users: [user] })
    return j({})
  })
  await page.route(/securetoken\.googleapis\.com/, r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ access_token: idToken(), expires_in: '3600', token_type: 'Bearer', refresh_token: 'rt', id_token: idToken(), user_id: ADMIN_UID, project_id: 'demo-e2e' }) }))
}
const STUDENT = 'stu-1'
async function seed() {
  await fetch(`${DB}/.json?ns=${NS}`, { method: 'DELETE', ...OWNER })
  await put('admin_settings', { workStart: 9, workEnd: 18, lunchEnabled: true, lunchStart: 12, lunchEnd: 13, weekends: [], interval: 60, timeStep: 60 })
  await put('admin_data/services', [{ id: 'svc1', name: 'Урок водіння', type: 'private', price: 600, duration: 60, active: true }])
  await put(`users/${STUDENT}`, { profile: { name: 'Петро Учень', phone: '+380671112233', studentType: 'private', createdAt: Date.now() } })
}
async function seedBooking(date, time, id = 'bk-1') {
  await put(`bookings/${STUDENT}/${id}`, { id, date, time, durationHours: 1, price: 600, serviceId: 'svc1', serviceName: 'Урок водіння', serviceType: 'private', status: 'confirmed', studentName: 'Петро Учень', phone: '+380671112233', createdAt: Date.now() })
  await put(`timeslots/${date}/slot${time.replace(':', '')}`, { time, available: false, bookedBy: STUDENT, bookingStart: true })
  return id
}
// Запит від імені довільного uid (непідписаний JWT через ?auth=) — для перевірки правил
const tokenFor = uid => `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ iss: 'https://securetoken.google.com/demo-e2e', aud: 'demo-e2e', user_id: uid, sub: uid, iat: now(), exp: now() + 172800, auth_time: now() })}.`
const readAs = async (uid, p) => (await fetch(`${DB}/${p}.json?ns=${NS}&auth=${tokenFor(uid)}`)).status
const launch = () => chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {})
module.exports = { readAs, launch, devices, DB, NS, ADMIN_UID, EMAIL, STUDENT, ymd, dayPlus, put, read, seed, seedBooking, mockAuth }
