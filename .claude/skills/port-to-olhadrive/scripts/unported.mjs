#!/usr/bin/env node
// Показує коміти ID4Drive, яких, схоже, ще немає в OlhaDrive.
// Зіставлення: 1) мітка «[з webid4 <sha>]» в описі коміту цілі — точно;
//              2) інакше схожість слів опису (Jaccard) ≥ порогу — приблизно.
// Використання: node unported.mjs [--days 14] [--min 0.5] [--root /home/user] [--pair admin|client]
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const days = Number(arg("--days", 14));
const min = Number(arg("--min", 0.5));
const root = arg("--root", "/home/user");
const only = arg("--pair", null);

const PAIRS = [
  { name: "admin", src: "webid4", srcRef: "origin/master", dst: "webOlhaDrive", dstRef: "origin/main" },
  { name: "client", src: "webID4client", srcRef: "origin/main", dst: "webOlhaDriveClient", dstRef: "origin/main" },
];
// Коміти, які портувати не треба (лише ID4Drive)
const REVERSE = /як в(у)? olhadrive|з olhadrive/i; // зворотний порт — вже є в цілі
const SKIP = /autoslot|автослот|finddrive|google ?calendar|android|ios|capacitor|apk|metal|мультитенант|\.claude|скіл/i;

const git = (repo, args) => execFileSync("git", ["-C", repo, ...args], { encoding: "utf8" });
const log = (repo, ref) => {
  try { git(repo, ["fetch", "-q", "origin", ref.replace("origin/", "")]); } catch { /* офлайн — беремо що є */ }
  return git(repo, ["log", ref, "--no-merges", `--since=${days} days ago`, "--format=%h\t%ad\t%s%n%b%x1e", "--date=short"])
    .split("\x1e").map(s => s.trim()).filter(Boolean)
    .map(s => { const [head, ...body] = s.split("\n"); const [sha, date, subj] = head.split("\t"); return { sha, date, subj: subj || "", body: body.join("\n") }; });
};
const words = s => new Set(s.toLowerCase()
  .replace(/^v\d+\.\d+\.\d+\s*[—-]\s*/, "")
  .replace(/id4drive|olhadrive/g, "")
  .split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 2));
const jac = (a, b) => { let n = 0; for (const w of a) if (b.has(w)) n++; return n / (a.size + b.size - n || 1); };

for (const p of PAIRS) {
  if (only && only !== p.name) continue;
  const src = join(root, p.src), dst = join(root, p.dst);
  if (!existsSync(src) || !existsSync(dst)) { console.log(`\n## ${p.name}: немає ${!existsSync(src) ? src : dst}`); continue; }
  const S = log(src, p.srcRef), D = log(dst, p.dstRef);
  // Діапазон цілі ширший: порт міг з'явитися пізніше, але не раніше
  const marks = new Set(); const dWords = D.map(c => words(c.subj));
  for (const c of D) for (const m of (c.subj + "\n" + c.body).matchAll(/з (?:webid4|webID4client) ([0-9a-f]{7,})/gi)) marks.add(m[1].slice(0, 7));
  const rows = [];
  for (const c of S) {
    if (marks.has(c.sha.slice(0, 7))) continue;
    if (REVERSE.test(c.subj)) continue;
    if (SKIP.test(c.subj)) { rows.push({ ...c, st: "skip" }); continue; }
    const w = words(c.subj); let best = 0, bi = -1;
    dWords.forEach((dw, i) => { const j = jac(w, dw); if (j > best) { best = j; bi = i; } });
    if (best >= min) continue;
    rows.push({ ...c, st: best >= min * 0.6 ? `?? ${D[bi].sha} (${best.toFixed(2)})` : "НІ" });
  }
  console.log(`\n## ${p.src} → ${p.dst} (за ${days} дн.: ${S.length} комітів, не портовано/під питанням: ${rows.filter(r => r.st !== "skip").length})`);
  for (const r of rows) console.log(`${r.st === "skip" ? "–" : r.st.startsWith("??") ? "?" : "✗"} ${r.sha} ${r.date} ${r.subj.slice(0, 110)}${r.st !== "НІ" && r.st !== "skip" ? `  ~ схожий ${r.st}` : r.st === "skip" ? "  (лише ID4Drive)" : ""}`);
}
console.log("\n✗ — немає в цілі; ? — можливо портовано (перевір схожий коміт); – — специфіка ID4Drive, пропущено.");
