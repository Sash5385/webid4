// Скріншоти тестової сторінки dev.html (усі сцени × теми × ширини) → shots/ (у .gitignore).
// Запуск: npm run dev (в іншому терміналі), потім  node scripts/shots.cjs [http://localhost:5173]
// Потрібен Playwright з Chromium (у хмарній сесії Claude вже встановлений).
const { chromium } = require("playwright");
const fs = require("fs");
const base = process.argv[2] || "http://localhost:5173";
const SCENES = ["booking", "student", "settings", "nav"];
const THEMES = ["fog", "dark", "light"];
const WIDTHS = [390, 320];
(async () => {
  fs.mkdirSync("shots", { recursive: true });
  const b = await chromium.launch();
  let errors = 0;
  for (const w of WIDTHS) {
    const p = await b.newPage({ viewport: { width: w, height: 844 } });
    p.on("pageerror", e => { errors++; console.log(`ERR ${p.url()}: ${e.message}`); });
    for (const s of SCENES) for (const t of THEMES) {
      await p.goto(`${base}/dev.html?scene=${s}&theme=${t}`);
      await p.waitForTimeout(1500);
      await p.screenshot({ path: `shots/${s}-${t}-${w}.png` });
    }
    await p.close();
  }
  await b.close();
  console.log(`готово: shots/ (${SCENES.length * THEMES.length * WIDTHS.length} файлів), помилок: ${errors}`);
  process.exit(errors ? 1 : 0);
})();
