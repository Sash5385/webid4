// Розбір голосової команди запису: «запиши Іру на завтра о десятій» →
// { nameTokens:["іру"], dayOffset:1, startMin:600 }. Без React — щоб тестувати в node.
// Розпізнавання мови повертає то цифри («о 10:30»), то слова («о десятій») — підтримуємо обидва.

const norm = (s) => (s || "").toLowerCase()
  .replace(/[’ʼ`']/g, "'")
  .replace(/ё/g, "е");

const HOUR_WORDS = [
  // [корені, година] — «о десятій», «в десять», «на десяту», рос. «в десять»
  [["першій","першу","перша","одну","одна","один","час"], 1],
  [["другій","другу","друга","дві","два"], 2],
  [["третій","третю","третя","три"], 3],
  [["четвертій","четверту","четверта","чотири","четыре"], 4],
  [["п'ятій","п'яту","п'ята","п'ять","пять","пятій"], 5],
  [["шостій","шосту","шоста","шість","шесть"], 6],
  [["сьомій","сьому","сьома","сім","семь"], 7],
  [["восьмій","восьму","восьма","вісім","восемь"], 8],
  [["дев'ятій","дев'яту","дев'ята","дев'ять","девять","девятій"], 9],
  [["десятій","десяту","десята","десять"], 10],
  [["одинадцятій","одинадцяту","одинадцята","одинадцять","одиннадцать"], 11],
  [["дванадцятій","дванадцяту","дванадцята","дванадцять","двенадцать"], 12],
  [["тринадцятій","тринадцяту","тринадцята","тринадцять","тринадцать"], 13],
  [["чотирнадцятій","чотирнадцяту","чотирнадцята","чотирнадцять","четырнадцать"], 14],
  [["п'ятнадцятій","п'ятнадцяту","п'ятнадцята","п'ятнадцять","пятнадцать"], 15],
  [["шістнадцятій","шістнадцяту","шістнадцята","шістнадцять","шестнадцать"], 16],
  [["сімнадцятій","сімнадцяту","сімнадцята","сімнадцять","семнадцать"], 17],
  [["вісімнадцятій","вісімнадцяту","вісімнадцята","вісімнадцять","восемнадцать"], 18],
  [["дев'ятнадцятій","дев'ятнадцяту","дев'ятнадцята","дев'ятнадцять","девятнадцать"], 19],
  [["двадцятій","двадцяту","двадцята","двадцять","двадцать"], 20],
];
const MIN_WORDS = [[["тридцять","тридцать","пів"], 30], [["п'ятнадцять","пятнадцать","чверть"], 15], [["сорок"], 40], [["двадцять","двадцать"], 20], [["сорок п'ять"], 45]];

const WEEKDAYS = [
  // getDay(): 0 — неділя
  [["неділю","неділя","воскресенье","воскресение"], 0],
  [["понеділок","понедельник"], 1],
  [["вівторок","вторник"], 2],
  [["середу","середа","среду","среда"], 3],
  [["четвер","четверг"], 4],
  [["п'ятницю","п'ятниця","пятницу","пятница","пятницю"], 5],
  [["суботу","субота","субботу","суббота"], 6],
];
const MONTHS = ["січ","лют","берез","квіт","трав","черв","лип","серп","верес","жовт","листоп","груд"];
const MONTHS_RU = ["янв","февр","март","апр","ма","июн","июл","авг","сент","окт","нояб","дек"];

// Службові слова, які не є іменем
const STOP = new Set(["запиши","запишіть","запис","записати","запиши-но","записать","запиши,","будь","ласка","мені","на","о","об","в","у","до","і","та","й",
  "урок","заняття","годину","години","год","хвилин","хв","ранку","дня","вечора","вечері","сьогодні","завтра","післязавтра","сегодня","послезавтра",
  "утра","вечера","часов","часа","часу","наступний","наступну","наступного","цей","цю","этот","эту","следующий","следующую","число","числа","годині","о'"]);

function hourFromWord(w) {
  for (const [forms, h] of HOUR_WORDS) if (forms.includes(w)) return h;
  return null;
}

/**
 * @param {string} text  розпізнаний текст
 * @param {Date} now
 * @param {number} dayStartMin  початок робочого дня: «о другій» при роботі з 9:00 — це 14:00
 * @returns {{ nameTokens:string[], dayOffset:number|null, startMin:number|null }}
 */
export function parseVoiceBooking(text, now = new Date(), dayStartMin = 0) {
  const t = norm(text).replace(/[.,!?]/g, " ").replace(/\s+/g, " ").trim();
  let dayOffset = null, startMin = null;
  const used = new Set();

  const words = t.split(" ");
  const has = (...ws) => ws.some(w => words.includes(w));
  // Дата: сьогодні / завтра / післязавтра (\b у JS не працює з кирилицею — порівнюємо слова)
  if (has("післязавтра", "послезавтра")) dayOffset = 2;
  else if (has("завтра")) dayOffset = 1;
  else if (has("сьогодні", "сегодня")) dayOffset = 0;
  // Дата: день тижня — найближчий такий день (сьогоднішній не рахуємо)
  if (dayOffset == null) {
    words.forEach((w, i) => {
      if (dayOffset != null) return;
      for (const [forms, wd] of WEEKDAYS) if (forms.includes(w)) {
        let d = (wd - now.getDay() + 7) % 7; if (d === 0) d = 7;
        dayOffset = d; used.add(i);
      }
    });
  }
  // Дата: «22 грудня», «на 22-ге», «22-го»
  if (dayOffset == null) {
    for (let i = 0; i < words.length; i++) {
      const m = words[i].match(/^(\d{1,2})(-?(ге|го|е|те|тє|ше))?$/);
      if (!m) continue;
      const day = Number(m[1]);
      const nextW = words[i + 1] || "";
      let mon = MONTHS.findIndex(p => nextW.startsWith(p));
      if (mon < 0) mon = MONTHS_RU.findIndex(p => nextW.startsWith(p) && !(p === "ма" && !nextW.startsWith("ма")));
      const numWord = nextW === "числа" || nextW === "число";
      const isDateWord = mon >= 0 || m[2] || numWord || (words[i - 1] === "на" && !/^о|об|в$/.test(words[i - 2] || ""));
      if (!isDateWord || day < 1 || day > 31) continue;
      const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const target = new Date(base.getFullYear(), mon >= 0 ? mon : base.getMonth(), day);
      if (target < base) mon >= 0 ? target.setFullYear(target.getFullYear() + 1) : target.setMonth(target.getMonth() + 1);
      // Такого числа в місяці немає (31 квітня, 30-те в лютому) — перепитаємо, а не підставимо сусідню дату
      if (target.getDate() === day) dayOffset = Math.round((target - base) / 86400000);
      used.add(i); if (mon >= 0) used.add(i + 1);
      break;
    }
  }

  // Час цифрами: «о 10», «о 10:30», «в 10 30», «10.30», «на 10 годину»
  for (let i = 0; i < words.length && startMin == null; i++) {
    if (used.has(i)) continue;
    const w = words[i];
    let m = w.match(/^(\d{1,2})[:.](\d{2})$/);
    if (m) { startMin = Number(m[1]) * 60 + Number(m[2]); used.add(i); break; }
    m = w.match(/^(\d{1,2})$/);
    if (m && ["о", "об", "в", "у", "на"].includes(words[i - 1] || "") ) {
      const h = Number(m[1]);
      if (h > 23) continue;
      let min = 0;
      const nx = words[i + 1];
      if (nx && /^\d{2}$/.test(nx) && Number(nx) < 60) { min = Number(nx); used.add(i + 1); }
      startMin = h * 60 + min; used.add(i);
    }
  }
  // Час словами: «о десятій», «о пів на десяту» (= 9:30), «о десятій тридцять»
  if (startMin == null) {
    for (let i = 0; i < words.length && startMin == null; i++) {
      if (words[i] === "пів" && words[i + 1] === "на") {
        const h = hourFromWord(words[i + 2] || "");
        if (h != null) { startMin = (h - 1) * 60 + 30; [i, i + 1, i + 2].forEach(k => used.add(k)); }
        continue;
      }
      // «чверть на десяту» = 9:15
      if (words[i] === "чверть" && words[i + 1] === "на") {
        const h = hourFromWord(words[i + 2] || "");
        if (h != null) { startMin = (h - 1) * 60 + 15; [i, i + 1, i + 2].forEach(k => used.add(k)); }
        continue;
      }
      let h = hourFromWord(words[i]);
      if (h == null || !["о", "об", "в", "у", "на"].includes(words[i - 1] || "")) continue;
      // «о двадцять першій» = 21:00
      const unit = h === 20 && words[i + 1] !== "час" ? hourFromWord(words[i + 1] || "") : null;
      if (unit >= 1 && unit <= 3) { h += unit; used.add(i + 1); i++; used.add(i - 1); }
      let min = 0;
      for (const [forms, mm] of MIN_WORDS) if (forms.includes(words[i + 1] || "")) { min = mm; used.add(i + 1); break; }
      startMin = h * 60 + min; used.add(i);
    }
  }
  // «вечора/дня» — після обіду
  if (startMin != null && startMin < 12 * 60 && has("вечора", "дня", "вечері")) startMin += 12 * 60;

  else if (startMin != null && startMin < Math.min(dayStartMin, 12 * 60) && !has("ранку", "утра")) startMin += 12 * 60;

  // Ім'я: решта слів, крім службових, чисел і вже використаних
  const nameTokens = words.filter((w, i) => !used.has(i) && !STOP.has(w) && !/\d/.test(w)
    && hourFromWord(w) == null && !WEEKDAYS.some(([f]) => f.includes(w)) && w.length >= 2);

  return { nameTokens, dayOffset, startMin };
}

// Основа слова без відмінкового закінчення: «Іру»/«Іра» → «ір», «Олега» → «олег»
export function stem(w) {
  // и/ы → і, щоб «Иру» (рос.) і «Кирило» порівнювались однаково з обох боків
  const s = norm(w).replace(/[иы]/g, "і").replace(/э/g, "е").replace(/ъ/g, "").replace(/[^a-zа-яіїєґ']/g, "");
  return s.length > 3 ? s.replace(/(ові|еві|ою|ею|ом|ем|ій|ія|ію|ю|я|у|а|і|и|о|е|є|ї|ь|й)$/, "") : s.replace(/[аяуюіиоеєїьй]$/, "");
}

// Чи збіглось КОЖНЕ назване слово з якимось словом імені учня (без «схожих») — лише тоді можна записувати без питань
export function isFullMatch(nameTokens, student) {
  const want = (nameTokens || []).map(stem).filter(Boolean), parts = norm(student?.name).split(/\s+/).map(stem);
  return want.length > 0 && want.every(w => parts.includes(w));
}

// Учні, чиє ім'я (будь-яке слово імені) збігається з першим словом імені з команди.
// Якщо сказано два слова (ім'я й прізвище) — звужуємо за другим.
export function matchStudents(nameTokens, students) {
  if (!nameTokens?.length) return [];
  const want = nameTokens.map(stem).filter(x => x.length >= 2);
  if (!want.length) return [];
  const same = (a, b) => a === b || (a.length >= 3 && b.length >= 3 && (a.startsWith(b) || b.startsWith(a)));
  const byFirst = students.filter(s => norm(s.name).split(/\s+/).map(stem).some(p => same(p, want[0])));
  if (want.length < 2 || byFirst.length <= 1) return byFirst;
  const narrowed = byFirst.filter(s => norm(s.name).split(/\s+/).map(stem).some(p => same(p, want[1])));
  return narrowed.length ? narrowed : byFirst;
}
