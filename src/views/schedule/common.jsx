import { RAD } from "../../radius.js";
// Винесено з id4drive-admin-v5.jsx без змін логіки.
import { useContext } from "react";
import { ref, update, get } from "firebase/database";
import { db } from "../../firebase";
import { blockRangeUpdates, restoreRangeUpdates } from "../../shared/slotRules";
import { ThemeContext, GREEN, BLUE, PURPLE, GOLD, RED, TEAL, ACCENT, ACC_HI, SURFACE, SURF_HI, TEXT } from "../../theme.js";

// Єдині правила timeslots під запис (див. slotRules.js): блокування ставить
// phantom на позиції без власного документа, звільнення видаляє phantom і
// повертає справжні слоти такими, якими вони були ДО запису.
const restoreSlotRange = async (dateStr, startMin, durMin, extra, keepRanges = []) => {
  const snap = await get(ref(db, `timeslots/${dateStr}`));
  const prefix = `timeslots/${dateStr}/`;
  const upd = restoreRangeUpdates(snap.val() || {}, prefix, startMin, durMin, { extra });
  // keepRanges — час інших уроків (і новий час цього): його слоти не чіпаємо
  for (const k of Object.keys(upd)) {
    const id = k.slice(prefix.length), min = Number(id.slice(4, 6)) * 60 + Number(id.slice(6, 8));
    if (keepRanges.some(([a, b]) => min >= a && min < b)) delete upd[k];
  }
  if (Object.keys(upd).length) await update(ref(db, "/"), upd);
};
const blockSlotRange = async (dateStr, startMin, durMin, opts) => {
  const snap = await get(ref(db, `timeslots/${dateStr}`));
  const upd = blockRangeUpdates(snap.val() || {}, `timeslots/${dateStr}/`, startMin, durMin, opts);
  if (Object.keys(upd).length) await update(ref(db, "/"), upd);
};
// Зміна лише тривалості (час початку той самий) — бекенд onBookingChanged реагує тільки
// на зміну date/time, тож timeslots синхронізуємо тут: звільняємо старий діапазон
// (крім нового та зайнятого іншими записами) і блокуємо новий.
const resyncDurSlots = async (dateStr, startMin, oldDur, newDur, keepRanges = []) => {
  if (!dateStr || startMin == null || !oldDur || !newDur || oldDur === newDur) return;
  await restoreSlotRange(dateStr, startMin, oldDur, undefined, [...keepRanges, [startMin, startMin + newDur]]);
  await blockSlotRange(dateStr, startMin, newDur, { bookingStart: true });
};

// module-level aliases for vars used in ICONS (arrow fns, cannot use hooks)
const ACCENT_HI  = ACC_HI;
const SURFACE_HI = SURF_HI;

// Palette for service colors
const PALETTE = [
  { id:"green",  name:"Зелений",   color:GREEN },
  { id:"yellow", name:"Жовтий",    color:GOLD },
  { id:"blue",   name:"Синій",     color:BLUE },
  { id:"purple", name:"Фіолетовий",color:PURPLE },
  { id:"red",    name:"Червоний",  color:ACCENT },
  { id:"teal",   name:"Бірюзовий", color:"#2dd4bf" },
  { id:"pink",   name:"Рожевий",   color:"#f472b6" },
  { id:"orange", name:"Оранжевий", color:"#fb923c" },
  { id:"indigo", name:"Індиго",    color:"#818cf8" },
  { id:"lime",   name:"Лайм",      color:"#a3e635" },
];

// 50 рівномірно розподілених відтінків для кольорів учнів (по колу відтінків,
// фіксовані насиченість/яскравість під темну тему) — з таким запасом кольори
// НЕ повторюються, поки одночасно активних учнів менше 50.
const STUDENT_PALETTE = Array.from({ length: 50 }, (_, i) => `hsl(${Math.round(i * 360 / 50)},68%,56%)`);

// Мітки на записі — фіксований список, обираються в модалці бронювання.
// "exam"/"first"/"debt" також можуть виставлятись автоматично (див. getAutoTag) —
// але лише поки інструктор жодного разу не чіпав мітку цього запису вручну.
const TAG_PRESETS = [
  { id:"exam",   icon:"🚨", label:"Іспит",     color: RED },
  { id:"check",  icon:"🔍", label:"Перевірка", color: TEAL },
  { id:"first",  icon:"⭐", label:"1-й урок",  color: BLUE },
  { id:"debt",   icon:"💸", label:"Борг",      color: GOLD },
  { id:"repeat", icon:"🔁", label:"Повтор",    color: GREEN },
];
// Автотег за порядковим номером запису учня (серед усіх нескасованих, включно з майбутніми)
const AUTO_TAG_BY_ORDER = { 1: "first", 20: "check", 40: "exam" };

// Медалі за урок — присвоюються прямо в модалці бронювання (прив'язані до booking.id)
const BADGE_PRESETS = [
  { icon:"🏅", label:"Молодець" },
  { icon:"🥇", label:"Найкращий учень" },
  { icon:"⭐", label:"Відмінна їзда" },
  { icon:"🎯", label:"Точне паркування" },
  { icon:"🚦", label:"Знавець ПДР" },
  { icon:"🏆", label:"Готовий до іспиту" },
];

// ═══════════════════════════════════════════════════════════════
// GLOBAL CSS (slots from v4, rest v3)
// ═══════════════════════════════════════════════════════════════
const makeGlobalCSS = (SURFACE_LO, ACCENT, GLOW, SHADE, INK, FOG) => `
* { box-sizing: border-box; -webkit-tap-highlight-color: transparent; -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; }
body, html, #root { margin:0; padding:0; }

/* ─── 3D PILLOW SLOTS (from v4, color via CSS var) ─── */
.slot-base {
  position: relative; overflow: hidden;
  border-radius: var(--r-sm);
  transition: box-shadow .2s, transform .15s;
  cursor: grab; user-select: none;
  touch-action: none;
  -webkit-touch-callout: none;
  -webkit-user-select: none;
  -webkit-user-drag: none;
}
.slot-base::before {
  content:''; position:absolute; pointer-events:none;
  top: 2px; right: 8%;
  width: 50%; height: 35%;
  background: radial-gradient(ellipse at top right, rgba(${GLOW},0.22) 0%, transparent 65%);
  border-radius: 50%;
  filter: blur(1px);
}
.slot-base::after {
  content:''; position:absolute; pointer-events:none;
  bottom: 0; left: 0; right: 0; height: 35%;
  background: linear-gradient(to bottom, transparent, rgba(${SHADE},0.18));
  border-radius: 0 0 var(--r-sm) var(--r-sm);
}
.slot-base:active { cursor: grabbing; }
.slot-colored {
  background: linear-gradient(155deg, var(--c) 0%, color-mix(in srgb, var(--c) 68%, #000000) 100%);
  border: 1.5px solid color-mix(in srgb, var(--c) 88%, #000000);
  box-shadow:
    4px 4px 9px rgba(${SHADE},0.5),
    -1px -1px 2px rgba(${GLOW},0.10);
}
${FOG ? `/* «Туман»: скляні кольорові картки замість об'ємних «подушок» */
.slot-colored {
  background: color-mix(in srgb, var(--c) 36%, transparent);
  border: 1px solid color-mix(in srgb, var(--c) 60%, transparent);
  -webkit-backdrop-filter: blur(10px); backdrop-filter: blur(10px);
  box-shadow: 0 4px 14px rgba(0,0,0,0.22), inset 1px 1px 0 rgba(255,255,255,0.12);
}
.slot-colored::before, .slot-colored::after { display: none; }
` : ""}.slot-pending-ring {
  animation: pulse-ring 2s infinite;
}
@keyframes pulse-ring {
  0%,100% { box-shadow: 4px 4px 9px rgba(${SHADE},0.5), -1px -1px 2px rgba(${GLOW},0.10), 0 0 0 0 rgba(255,90,60,0.6); }
  50%     { box-shadow: 4px 4px 9px rgba(${SHADE},0.5), -1px -1px 2px rgba(${GLOW},0.10), 0 0 0 6px rgba(255,90,60,0); }
}

/* легке «дихання» жовтого куточка (коментар учня до запису) і значка нотатки дня — щоб їх було помітно */
@keyframes note-corner-glow {
  0%,100% { filter: drop-shadow(-1px -1px 2px rgba(0,0,0,0.35)) drop-shadow(0 0 0 rgba(247,201,72,0)); }
  50%     { filter: drop-shadow(-1px -1px 2px rgba(0,0,0,0.35)) drop-shadow(0 0 2px rgba(247,201,72,1)) drop-shadow(0 0 4.5px rgba(247,201,72,0.9)) drop-shadow(0 0 8px rgba(247,201,72,0.7)); }
}
/* світла пляма у куті картки: сама картка обрізає тінь за межами, тож світло малюємо всередині */
@keyframes note-corner-halo {
  0%,100% { opacity: 0.12; }
  50%     { opacity: 0.5; }
}
@keyframes note-icon-glow {
  0%,100% { box-shadow: 0 1px 3px rgba(0,0,0,0.5), 0 0 0 0 rgba(247,201,72,0); }
  50%     { box-shadow: 0 1px 3px rgba(0,0,0,0.5), 0 0 8px 2px rgba(247,201,72,0.85); }
}
.note-corner-glow { animation: note-corner-glow 2.6s ease-in-out infinite; }
.note-corner-halo { animation: note-corner-halo 2.6s ease-in-out infinite; }
.note-icon-glow   { animation: note-icon-glow 2.6s ease-in-out infinite; }
/* плавне поява колонок днів і карток уроків (backwards — після кінця не перекриває inline-opacity) */
@keyframes cal-fade-in { from { opacity: 0; } to { opacity: 1; } }
.cal-col-in  { animation: cal-fade-in 1s ease-out backwards; }
.cal-card-in { animation: cal-fade-in 1s ease-out backwards; }
@media (prefers-reduced-motion: reduce) {
  .note-corner-glow, .note-corner-halo, .note-icon-glow, .cal-col-in, .cal-card-in { animation: none; }
}

/* невидиме розширення зони натиску маленьких кнопок до ~44px (вигляд не змінюється) */
.hit44::after { content: ""; position: absolute; inset: -9px; border-radius: 50%; }

/* resize handles — invisible hit area, no visual bar */
.slot-handle {
  position: absolute; left: 0; right: 0; height: 12px;
  cursor: ns-resize; z-index: 5;
  touch-action: none;
}
.slot-handle.top { top: 0; }
.slot-handle.bottom { bottom: 0; }

/* corner glint — top-right specular highlight, like light on a rounded button */
@keyframes shine-corner {
  0%   { opacity: 0; transform: scale(0.7); }
  35%  { opacity: 1; transform: scale(1); }
  65%  { opacity: 1; transform: scale(1); }
  100% { opacity: 0; transform: scale(0.8); }
}
.shine-layer {
  position:absolute; inset:0;
  pointer-events:none; overflow:hidden;
  border-radius:inherit; z-index:6;
}
.shine-layer::after {
  content:'';
  position:absolute;
  top:-25%; right:-15%;
  width:65%; height:65%;
  background: radial-gradient(ellipse at 70% 30%, rgba(${GLOW},0.72) 0%, rgba(${GLOW},0.22) 45%, transparent 70%);
  border-radius: 50%;
  filter: blur(3px);
  opacity: 0;
}
.shine-active .shine-layer::after {
  animation: shine-corner 0.9s ease-in-out forwards;
}

/* hold-to-drag: ripple expands exactly over 1s, synced with timer */
@keyframes hold-charge {
  0%   { box-shadow: -2px 5px 14px rgba(${SHADE},0.5), inset 1px 1px 0 rgba(${GLOW},0.18), inset -1px -1px 0 rgba(${SHADE},0.25), 0 0 0 0px rgba(${GLOW},0.55); transform: scale(1); }
  60%  { transform: scale(0.96); }
  100% { box-shadow: -2px 5px 14px rgba(${SHADE},0.5), inset 1px 1px 0 rgba(${GLOW},0.18), inset -1px -1px 0 rgba(${SHADE},0.25), 0 0 0 10px rgba(${GLOW},0); transform: scale(0.96); }
}
.slot-holding {
  animation: hold-charge 1s ease-out forwards;
}

/* 3D icons (from v4) */
.icon3d {
  display: inline-flex; align-items: center; justify-content: center;
  border-radius: var(--r-md);
  position: relative; overflow: hidden;
  flex-shrink: 0;
  box-shadow:
    -2px 4px 10px rgba(${SHADE},0.5),
    inset 1px 1px 0 rgba(${GLOW},0.25),
    inset -1px -1px 0 rgba(${SHADE},0.3);
}
.icon3d::before {
  content:''; position:absolute; top:0; right:0;
  width:60%; height:50%;
  background: radial-gradient(ellipse at top right, rgba(${GLOW},0.4) 0%, transparent 70%);
  pointer-events: none;
}
.icon3d > svg { position: relative; z-index: 1; filter: drop-shadow(0 1px 2px rgba(${SHADE},0.4)); }

/* Toggle switch */
.toggle {
  width: 46px; height: 26px; border-radius: var(--r-full); cursor: pointer;
  position: relative; transition: background .2s;
  background: ${SURFACE_LO};
  box-shadow: inset 2px 2px 5px rgba(${SHADE},0.4);
}
.toggle.on {
  background: linear-gradient(165deg, ${GREEN}, #5fb83d);
  box-shadow: inset 1px 1px 0 rgba(${GLOW},0.2);
}
.toggle-thumb {
  position: absolute; top: 3px; left: 3px;
  width: 20px; height: 20px; border-radius: var(--r-full);
  background: linear-gradient(135deg, #fff, #ccc);
  transition: left .2s;
  box-shadow: -1px 2px 4px rgba(${SHADE},0.3), inset 1px 1px 0 rgba(${GLOW},0.6);
}
.toggle.on .toggle-thumb { left: 23px; }

::-webkit-scrollbar { width: 6px; height: 6px; }
::-webkit-scrollbar-thumb { background: rgba(${INK},0.1); border-radius: 3px; }
::-webkit-scrollbar-track { background: transparent; }
.schedule-scroll::-webkit-scrollbar { display: none; }
/* Плавний скрол розкладу: сітку під заголовками днів обрізає сам браузер (анімація від скролу
   на компоновщику) замість маски, яку JS перемальовував на кожен кадр. Див. SCROLL_CLIP. */
@supports (animation-timeline: scroll()) {
  .schedule-scroll { scroll-timeline: --sched-y block; }
  .hdr-clip, .hdr-clip-in {
    animation: hdr-clip-down linear both;
    animation-duration: 1ms; animation-duration: auto;
    animation-timeline: --sched-y;
    animation-range: 0px 50000px;
  }
  /* .hdr-clip-box не дає зсунутій обгортці збільшувати висоту прокрутки */
  .hdr-clip-box, .hdr-clip { overflow: clip; }
  /* Колонка з відкритими кнопками дій запису (✕/📋/⭐/💬 виступають за картку): збоку не обрізаємо
     (зверху/знизу — як і раніше) і піднімаємо над сусідніми колонками */
  .hdr-clip-box:has([data-qc]), .hdr-clip-box:has([data-qc]) .hdr-clip { overflow-x: visible; overflow-y: clip; }
  .hdr-clip-box:has([data-qc]) { position: relative; z-index: 25; }
  .hdr-clip-in { animation-name: hdr-clip-up; }
}
@keyframes hdr-clip-down { from { transform: translateY(0); } to { transform: translateY(50000px); } }
@keyframes hdr-clip-up { from { transform: translateY(0); } to { transform: translateY(-50000px); } }
input[type="range"] { accent-color: ${ACCENT}; }
.tabular { font-variant-numeric: tabular-nums; }
.drum-scroll::-webkit-scrollbar { display: none; }
`;

// ═══════════════════════════════════════════════════════════════
// 3D ICONS
// ═══════════════════════════════════════════════════════════════
function Icon3D({ children, gradient, size=40, radius }) {
  return (
    <div className="icon3d" style={{
      width: size, height: size,
      background: gradient,
      borderRadius: radius ?? RAD.md,
    }}>{children}</div>
  );
}
const ICONS = {
  calendar: (s=40) => (
    <Icon3D size={s} gradient="linear-gradient(165deg,#5b9bff,#3b73d9)">
      <svg width={s*0.55} height={s*0.55} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.2" strokeLinecap="round">
        <rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/>
      </svg>
    </Icon3D>
  ),
  check: (s=40) => (
    <Icon3D size={s} gradient="linear-gradient(165deg,#9ee07a,#5fb83d)">
      <svg width={s*0.55} height={s*0.55} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="5 12 10 17 19 8"/>
      </svg>
    </Icon3D>
  ),
  cross: (s=40) => (
    <Icon3D size={s} gradient="linear-gradient(165deg,#7a7e85,#3f4248)">
      <svg width={s*0.45} height={s*0.45} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round">
        <line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/>
      </svg>
    </Icon3D>
  ),
  car: (s=40) => (
    <Icon3D size={s} gradient="linear-gradient(165deg,#c084fc,#8b5cf6)">
      <svg width={s*0.6} height={s*0.6} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 17h14M3 17V9l3-5h12l3 5v8M5 17a2 2 0 1 0 4 0 2 2 0 1 0 -4 0M15 17a2 2 0 1 0 4 0 2 2 0 1 0 -4 0M3 9h18"/>
      </svg>
    </Icon3D>
  ),
  school: (s=40) => (
    <Icon3D size={s} gradient="linear-gradient(165deg,#9ee07a,#5fb83d)">
      <svg width={s*0.6} height={s*0.6} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 10l9-5 9 5-9 5-9-5z"/><path d="M7 12v5a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-5"/>
      </svg>
    </Icon3D>
  ),
  money: (s=40) => (
    <Icon3D size={s} gradient="linear-gradient(165deg,#fcd34d,#d97706)">
      <svg width={s*0.55} height={s*0.55} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.4" strokeLinecap="round">
        <path d="M12 2v20M16 6h-6a3 3 0 0 0 0 6h4a3 3 0 0 1 0 6H8"/>
      </svg>
    </Icon3D>
  ),
  user: (s=40) => (
    <Icon3D size={s} gradient="linear-gradient(165deg,#94a3b8,#475569)">
      <svg width={s*0.55} height={s*0.55} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round">
        <circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-7 8-7s8 3 8 7"/>
      </svg>
    </Icon3D>
  ),
  users: (s=40) => (
    <Icon3D size={s} gradient="linear-gradient(165deg,#c084fc,#7c3aed)">
      <svg width={s*0.6} height={s*0.6} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round">
        <circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 19c0-3 3-5 6-5s6 2 6 5M15 18c0-2 2-4 4-4s3 1 3 3"/>
      </svg>
    </Icon3D>
  ),
  clock: (s=40) => (
    <Icon3D size={s} gradient="linear-gradient(165deg,#fb923c,#ea580c)">
      <svg width={s*0.55} height={s*0.55} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.2" strokeLinecap="round">
        <circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 16 14"/>
      </svg>
    </Icon3D>
  ),
  chat: (s=40) => (
    <Icon3D size={s} gradient="linear-gradient(165deg,#34d399,#059669)">
      <svg width={s*0.55} height={s*0.55} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 12c0 5-4 8-9 8-1.5 0-3-.3-4-.7L3 21l1-4c-1-1.5-1.5-3.2-1.5-5 0-5 4-8 9-8s9.5 3 9.5 8z"/>
      </svg>
    </Icon3D>
  ),
  bell: (s=40) => (
    <Icon3D size={s} gradient="linear-gradient(165deg,#fcd34d,#f59e0b)">
      <svg width={s*0.55} height={s*0.55} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21a2 2 0 0 0 4 0"/>
      </svg>
    </Icon3D>
  ),
  settings: (s=40) => (
    <Icon3D size={s} gradient="linear-gradient(165deg,#94a3b8,#334155)">
      <svg width={s*0.6} height={s*0.6} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
      </svg>
    </Icon3D>
  ),
  list: (s=40) => (
    <Icon3D size={s} gradient="linear-gradient(165deg,#34d399,#047857)">
      <svg width={s*0.6} height={s*0.6} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round">
        <line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/>
        <circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>
      </svg>
    </Icon3D>
  ),
  chart: (s=40) => (
    <Icon3D size={s} gradient="linear-gradient(165deg,#a78bfa,#6d28d9)">
      <svg width={s*0.6} height={s*0.6} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <line x1="4" y1="20" x2="4" y2="10"/><line x1="10" y1="20" x2="10" y2="4"/><line x1="16" y1="20" x2="16" y2="14"/><line x1="22" y1="20" x2="2" y2="20"/>
      </svg>
    </Icon3D>
  ),
  plus: (s=40) => (
    <Icon3D size={s} gradient={`linear-gradient(165deg,${ACCENT_HI},${ACCENT})`}>
      <svg width={s*0.5} height={s*0.5} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round">
        <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
      </svg>
    </Icon3D>
  ),
  menu: (s=40) => (
    <Icon3D size={s} gradient={`linear-gradient(135deg,${SURFACE_HI},${SURFACE})`}>
      <svg width={s*0.5} height={s*0.5} viewBox="0 0 24 24" fill="none" stroke={TEXT} strokeWidth="2.4" strokeLinecap="round">
        <line x1="4" y1="7" x2="20" y2="7"/><line x1="4" y1="12" x2="20" y2="12"/><line x1="4" y1="17" x2="20" y2="17"/>
      </svg>
    </Icon3D>
  ),
  refresh: (s=40) => (
    <Icon3D size={s} gradient={`linear-gradient(135deg,${SURFACE_HI},${SURFACE})`}>
      <svg width={s*0.5} height={s*0.5} viewBox="0 0 24 24" fill="none" stroke={TEXT} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <polyline points="23 4 23 10 17 10"/><path d="M20.49 15A9 9 0 1 1 5.64 5.64L23 10"/>
      </svg>
    </Icon3D>
  ),
};

// ═══════════════════════════════════════════════════════════════
// MOCK DATA
// ═══════════════════════════════════════════════════════════════
const initialBookings = [];

const _DLABELS = ["Пн","Вт","Ср","Чт","Пт","Сб","Нд"];
const _DLABELS_FULL = ["Понеділок","Вівторок","Середа","Четвер","П'ятниця","Субота","Неділя"];
const _MLABELS = ["січ","лют","бер","кві","тра","чер","лип","сер","вер","жов","лис","гру"];
const _MLABELS_FULL = ["січня","лютого","березня","квітня","травня","червня","липня","серпня","вересня","жовтня","листопада","грудня"];
const EMPTY_LIST = [];
const getDayInfo = (offsetFromToday) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetFromToday);
  const dow = (d.getDay() + 6) % 7; // Mon=0..Sun=6
  return { num: d.getDate(), month: _MLABELS[d.getMonth()], monthFull: _MLABELS_FULL[d.getMonth()], year: d.getFullYear(), label: _DLABELS[dow], fullLabel: _DLABELS_FULL[dow], wk: dow >= 5 };
};


// ═══════════════════════════════════════════════════════════════
// DEFAULT SETTINGS
// ═══════════════════════════════════════════════════════════════
const DEFAULT_SETTINGS = {
  // profile
  profile: {
    name: "Олександр",
    phone: "+380989225442",
    address: "Київ, Верховинна 44",
    experience: 8,
    photo: null,
  },
  // schedule
  workStart: 7,
  workEnd: 20,
  weekends: [6], // 0=Mon..6=Sun
  daysShown: 5,  // 1..30
  snapMin: 30,
  hourHeightPx: 60, // resizable via pinch
  lockPastBookings: false, // заборонити редагувати/переносити/скасовувати минулі записи (вони підсвічуються тьмяніше)
  // breaks
  lunchEnabled: true,
  lunchStart: 12,
  lunchEnd: 13,
  customBlocks: [],
  // per-day schedule (Option C)
  weekSchedule: [
    { enabled:true,  start:9,  end:18, lunchEnabled:true,  lunchStart:12, lunchEnd:13 }, // Пн
    { enabled:true,  start:9,  end:18, lunchEnabled:true,  lunchStart:12, lunchEnd:13 }, // Вт
    { enabled:true,  start:9,  end:18, lunchEnabled:true,  lunchStart:12, lunchEnd:13 }, // Ср
    { enabled:true,  start:9,  end:18, lunchEnabled:true,  lunchStart:12, lunchEnd:13 }, // Чт
    { enabled:true,  start:9,  end:18, lunchEnabled:true,  lunchStart:12, lunchEnd:13 }, // Пт
    { enabled:true,  start:10, end:15, lunchEnabled:false, lunchStart:12, lunchEnd:13 }, // Сб
    { enabled:false, start:9,  end:18, lunchEnabled:true,  lunchStart:12, lunchEnd:13 }, // Нд
  ],
  // date overrides (Option B+C)
  dateOverrides: [], // [{ date:"2024-06-20", type:"closed"|"custom", start?:9, end?:18, lunchEnabled?:false, reason?:"" }]
  // pending
  pendingEnabled: false, // toggle: requires confirmation
  // visual
  theme: "dark",     // dark | light
  language: "uk",    // uk | en
  // queue (waiting list)
  queueAutoFifo: true,
  queueBroadcast: false,
  queueManual: false,
  // push
  slotFreedPushEnabled: true, // пуш усім учням, коли слот у найближчі 10 днів звільняється
  // restrictions
  studentCanReschedule: true,
  studentCanCancel: true,
  bookCutoffHours: 2,       // min hours before slot for booking
  calendarOpenDays: 30,     // how many days ahead visible to private-lesson students
  schoolCalendarOpenDays: 14, // how many days ahead visible to school (автошкола) students
  slotGenDays: 30,          // how many days ahead the "generate slots" button auto-fills
  minBookingIntervalDays: 0, // min days between any two bookings (0 = disabled)
  // sticky time
  stickyTime: "both",       // before | after | both
  // notifications display
  notifLocation: "topbar",  // topbar | tab | profile
  // bottom nav visibility
  navTabs: ["schedule","bookings","students","services","chats","templates","stats","settings"],
  // auto messages
  autoReminder: { enabled:true, hoursBefore:24 },
  autoWelcome: { enabled:true },
  autoConfirm: { enabled:true },
  autoCancel: { enabled:true },
  autoQueueOffer: { enabled:true },
  // surcharges
  surcharges: [100, 200, 300],
  // services
  services: [
    { id:"sv1", name:"Автошкола 1 год", type:"school",  duration:60,  price:600,  colorId:"green",  active:true,  description:"Урок з автошколи" },
    { id:"sv2", name:"Автошкола 2 год", type:"school",  duration:120, price:1100, colorId:"green",  active:true,  description:"" },
    { id:"sv3", name:"Приватний 1 год", type:"private", duration:60,  price:700,  colorId:"yellow", active:true,  description:"" },
    { id:"sv4", name:"Приватний 2 год", type:"private", duration:120, price:1300, colorId:"yellow", active:true,  description:"" },
  ],
  // categories
  categories: [
    { id:"cat-vip", name:"VIP",       colorId:"purple" },
    { id:"cat-std", name:"Стандарт",  colorId:"blue" },
    { id:"cat-new", name:"Новачок",   colorId:"teal" },
  ],
};

// ═══════════════════════════════════════════════════════════════
// SHARED UI HELPERS
// ═══════════════════════════════════════════════════════════════
function Card({ children, style={}, inset=false }) {
  const { SURFACE, BORDER, SO, SI , GLOW, SHADE, INK } = useContext(ThemeContext);
  const glow=a=>`rgba(${GLOW},${a})`,shade=a=>`rgba(${SHADE},${a})`,ink=a=>`rgba(${INK},${a})`;
  const SHADOW_OUT = SO, SHADOW_IN = SI;
  return (
    <div style={{
      background: SURFACE, borderRadius:RAD.lg,
      boxShadow: inset ? SHADOW_IN : SHADOW_OUT,
      border:`1px solid ${BORDER}`,
      ...style
    }}>{children}</div>
  );
}
function SectionTitle({ children, right }) {
  const { FAINT: TEXT_FAINT , GLOW, SHADE, INK } = useContext(ThemeContext);
  const glow=a=>`rgba(${GLOW},${a})`,shade=a=>`rgba(${SHADE},${a})`,ink=a=>`rgba(${INK},${a})`;
  return (
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:14}}>
      <div style={{fontSize:11,color:TEXT_FAINT,fontWeight:700,letterSpacing:2,textTransform:"uppercase"}}>{children}</div>
      {right}
    </div>
  );
}
function Toggle({ on, onChange }) {
  return (
    <div className={`toggle ${on?"on":""}`} onClick={()=>onChange(!on)}>
      <div className="toggle-thumb"/>
    </div>
  );
}
function Pill({ label, color, bg }) {
  return <span style={{
    background:bg, color, padding:"3px 10px",
    borderRadius:RAD.sm, fontSize:11, fontWeight:700, letterSpacing:0.4
  }}>{label}</span>;
}
function statusPill(s) {
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const { ACCENT , GLOW, SHADE, INK } = useContext(ThemeContext);
  const glow=a=>`rgba(${GLOW},${a})`,shade=a=>`rgba(${SHADE},${a})`,ink=a=>`rgba(${INK},${a})`;
  const M = {
    pending:["Очікує",ACCENT,"rgba(255,90,60,0.15)"],
    confirmed:["Підтверджено",GREEN,"rgba(126,217,87,0.15)"],
    cancelled:["Скасовано","#888",`${ink(0.07)}`],
    noshow:["Не прийшов",RED,"rgba(239,68,68,0.18)"],
  };
  const [l,c,b] = M[s] || M.confirmed;
  return <Pill label={l} color={c} bg={b}/>;
}
const fmtTime = (m) => `${String(Math.floor(m/60)).padStart(2,"0")}:${String(m%60).padStart(2,"0")}`;
const fmtDur = (m) => { const h=Math.floor(m/60),min=m%60; return h===0?`${min}хв`:min===0?`${h}год`:`${h}год ${min}хв`; };
const colorOf = (id) => PALETTE.find(p=>p.id===id)?.color || GREEN;

export { restoreSlotRange, blockSlotRange, resyncDurSlots, ACCENT_HI, SURFACE_HI, PALETTE, STUDENT_PALETTE, TAG_PRESETS, AUTO_TAG_BY_ORDER, BADGE_PRESETS, makeGlobalCSS, Icon3D, ICONS, initialBookings, _DLABELS, _DLABELS_FULL, _MLABELS, _MLABELS_FULL, EMPTY_LIST, getDayInfo, DEFAULT_SETTINGS, Card, SectionTitle, Toggle, Pill, statusPill, fmtTime, fmtDur, colorOf };
