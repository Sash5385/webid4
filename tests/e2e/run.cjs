// Запуск: npm run test:e2e
// 1) збірка адмінки проти емулятора RTDB (VITE_FIREBASE_* у src/firebase.js; Auth мокається в тесті)
// 2) firebase emulators:exec (firebase.e2e.json, справжні database.rules.json) → admin.e2e.cjs
// Потрібні Java (емулятор) і Chromium для Playwright (локально: CHROME_PATH=/шлях/до/chromium).
const { spawnSync } = require('child_process')
const path = require('path')
const root = path.join(__dirname, '../..')
const env = { ...process.env,
  VITE_FIREBASE_DATABASE_URL: 'http://127.0.0.1:9000/?ns=demo-e2e-default-rtdb',
  VITE_FIREBASE_PROJECT_ID: 'demo-e2e', VITE_FIREBASE_API_KEY: 'fake-api-key' }
const run = (cmd, args) => { const r = spawnSync(cmd, args, { cwd: root, env, stdio: 'inherit' }); if (r.status !== 0) process.exit(r.status || 1) }
run('npx', ['vite', 'build', '--outDir', 'dist-e2e', '--emptyOutDir'])
run('npx', ['--yes', 'firebase-tools@13', 'emulators:exec', '--config', 'firebase.e2e.json',
  '--only', 'database', '--project', 'demo-e2e', 'node tests/e2e/admin.e2e.cjs'])
