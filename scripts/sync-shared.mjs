// Генерує ESM-копії спільних модулів для адмінки з CommonJS-оригіналів у functions/.
// Джерело правди — functions/*.js. Запускається автоматично перед build/dev (prebuild/predev).
// --check: лише перевірити, що копії актуальні (для CI), без запису.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const FILES = ["slotRules.js", "autoSlots.js"];
const CLIENT_FILES = ["slotRules.js"];
const check = process.argv.includes("--check");
let stale = 0;

for (const f of FILES) {
  const src = readFileSync(join(root, "functions", f), "utf8");
  const m = src.match(/\nmodule\.exports\s*=\s*\{([^}]*)\};?\s*$/);
  if (!m) throw new Error(`${f}: очікується "module.exports = { ... }" наприкінці файлу`);
  if (/\brequire\(/.test(src)) throw new Error(`${f}: require() у спільному модулі не підтримується`);
  const out = `// АВТОГЕНЕРОВАНО з functions/${f} (scripts/sync-shared.mjs) — НЕ РЕДАГУВАТИ ВРУЧНУ.\n`
    + src.slice(0, m.index) + `\nexport {${m[1]}};\n`;
  const dests = [join(root, "src", "shared", f)];
  // Клієнтський застосунок (сусідній репо webID4client, якщо він поруч) — та сама копія правил слотів
  const client = join(root, "..", "webID4client");
  if (CLIENT_FILES.includes(f) && existsSync(join(client, "src"))) dests.push(join(client, "src", "shared", f));
  for (const dest of dests) {
    const cur = existsSync(dest) ? readFileSync(dest, "utf8") : null;
    if (cur === out) continue;
    if (check) { console.error(`застаріла копія: ${dest}`); stale++; continue; }
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, out);
    console.log(`оновлено ${dest}`);
  }
}
if (stale) process.exit(1);
