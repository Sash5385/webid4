import { RAD } from "./radius.js";
import React, { useState, useEffect, useRef, lazy, Suspense, createContext, useContext } from "react";
import { studentRates, withStudentRate, lessonDiscount } from "./lessonPrice.js";
import { ref, onValue, update, remove, get } from "firebase/database";
import { db, registerAdminFCM, getPushSwReg, onAdminForegroundMessage } from "./firebase";
import { cacheGet, cacheSet, isDbConnected, wasDbEverConnected, onDbConnected, markOfflineBookingChanges, mergeOverCache, OfflineBadge } from "./offline";
import { useAdminAuth, LoginScreen, AuthPending } from "./AdminAuth";
import { useAppUpdate } from "./hooks/useAppUpdate"
import { setGlobalLang, createT } from "./lang";
import { ThemeContext, getTheme, neu } from "./theme.js";
import { SettingsGroupBar, SettingsGroupProvider } from "./settingsBar.jsx";
import { FOG_STYLE } from "./uiStyles";
import { useBackClose } from "./ui";
import { useMosaicSwitch, MosaicOverlay } from "./mosaic";
import { APP_VERSION } from "./version.js";
import { readUiScale, uiScaleZoom, UI_SCALE_EVENT } from "./uiScale.js";
import { dbFail } from "./errorReporter.js";
import { effectivePrice } from "./views/schedule/bookingPrice.js";

export const LangContext = createContext('uk');

// ─── LAZY VIEWS
const ScheduleView  = lazy(()=>import("./views/id4drive-admin-v5").then(m=>({default:m.ScheduleView})))
const AutoSlots     = lazy(()=>import("./views/schedule/autoSlots.jsx").then(m=>({default:m.AutoSlots})))
const SettingsView  = lazy(()=>import("./views/id4drive-settings"))
const BookingsView  = lazy(()=>import("./views/id4drive-bookings"))
const StudentsView  = lazy(()=>import("./views/id4drive-students"))
const ServicesView  = lazy(()=>import("./views/id4drive-services"))
const ChatsView     = lazy(()=>import("./views/id4drive-chats"))
const TemplatesView = lazy(()=>import("./views/id4drive-templates"))
const StatsView     = lazy(()=>import("./views/id4drive-stats"))
const QueueView     = lazy(()=>import("./views/id4drive-queue"))
const JournalView   = lazy(()=>import("./views/id4drive-journal"))

const Loader = () => (
  <ThemeContext.Consumer>
    {(theme) => <div style={{color: theme.TEXT, padding: "20px"}}>Завантаження...</div>}
  </ThemeContext.Consumer>
);

import { FAINT } from "./theme.js";

// ─── CSS ────────────────────────────────────────────────────────
const makeCSS = (theme) => {
  const scrollThumb = theme.BG_IMAGE
    ? `rgba(92,42,26,0.25)` // kava
    : `rgba(255,255,255,0.1)`;
  const spinnerBorder = theme.BG_IMAGE
    ? `rgba(92,42,26,0.12)`
    : `rgba(255,255,255,0.06)`;
  return `
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
body,html{margin:0;padding:0;background:${theme.BG}${theme.BG_IMAGE ? `;background-image:${theme.BG_IMAGE};background-size:cover;background-position:center top;background-attachment:fixed;background-repeat:no-repeat` : ""}}
::-webkit-scrollbar{width:5px;height:5px}
::-webkit-scrollbar-thumb{background:${scrollThumb};border-radius:3px}
@keyframes spin{to{transform:rotate(360deg)}}
.spinner{width:32px;height:32px;border:3px solid ${spinnerBorder};border-top-color:${theme.ACCENT};border-radius:50%;animation:spin .8s linear infinite}
/* transform:none, а НЕ translateY(0) — критично.
   .tab-anim має fill-mode "both", тому кінцевий кадр залишається на елементі
   назавжди. Будь-який transform (навіть нульовий) робить елемент containing
   block для position:fixed нащадків. А .tab-anim — це ще й скрол-контейнер
   вкладки, тож усі шторки (місячний календар тощо) прив'язувались до нього
   і "з'їжджали" разом зі скролом замість того, щоб триматись вікна:
   після автоскролу до дати календар відкривався за межами екрана.
   transform:none знімає containing block — fixed знову рахується від вікна. */
@keyframes fade-tab{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
.tab-anim{animation:fade-tab .22s ease backwards}
`;
};

// ─── PWA INSTALL PROMPT (пропонуємо зберегти застосунок лише при
// першому вході — раз показали (banner з'явився), більше не пропонуємо,
// незалежно від того, встановив користувач чи закрив). Android/Chrome —
// нативний beforeinstallprompt; iOS Safari його не підтримує, тож для
// iPhone показуємо власну підказку "Поділитися → На початковий екран".
const IOS_UA_RE = /iphone|ipad|ipod/i;
function useInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [installed, setInstalled] = useState(() =>
    window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true
  );
  useEffect(() => {
    const onBeforeInstall = (e) => { e.preventDefault(); setDeferredPrompt(e); };
    const onInstalled = () => { setInstalled(true); setDeferredPrompt(null); };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);
  return { deferredPrompt, installed };
}

function InstallBanner({ theme }) {
  const { deferredPrompt, installed } = useInstallPrompt();
  const ios = IOS_UA_RE.test(window.navigator.userAgent);
  const [dismissed, setDismissed] = useState(() => localStorage.getItem('pwa_install_offered') === '1');
  const eligible = !installed && !dismissed && (deferredPrompt || ios);

  useEffect(() => {
    if (eligible) localStorage.setItem('pwa_install_offered', '1');
  }, [eligible]);

  if (!eligible) return null;

  const handleInstall = async () => {
    if (deferredPrompt) { deferredPrompt.prompt(); await deferredPrompt.userChoice; }
    setDismissed(true);
  };

  return (
    <div style={{
      position:"fixed", left:12, right:12, maxWidth:560, marginInline:"auto", bottom:"calc(env(safe-area-inset-bottom,0px) + 76px)", zIndex:55, // над навбаром (50), але ПІД модалками — не перекриває їх кнопки
      background:theme.SHEET || `linear-gradient(145deg,${theme.SURF_HI},${theme.SURFACE})`,
      border:`1px solid ${theme.BORDER}`, borderRadius:RAD.md, padding:"12px 14px",
      boxShadow:"0 10px 30px rgba(0,0,0,0.4)",
      display:"flex", alignItems:"center", gap:10,
    }}>
      <div style={{fontSize:24, flexShrink:0}}>📲</div>
      <div style={{flex:1, minWidth:0}}>
        <div style={{fontSize:13, fontWeight:800, color:theme.TEXT}}>Встановіть застосунок</div>
        <div style={{fontSize:11, color:theme.DIM, marginTop:2}}>
          {ios && !deferredPrompt ? 'Поділитися → «На початковий екран»' : 'Швидкий доступ з головного екрана, без браузера'}
        </div>
      </div>
      {deferredPrompt && (
        <button onClick={handleInstall} style={{
          padding:"8px 14px", borderRadius:RAD.sm, border:"none", cursor:"pointer",
          fontSize:12, fontWeight:800, color:"#fff", flexShrink:0,
          background:`linear-gradient(145deg,${theme.ACC_HI},${theme.ACCENT})`,
        }}>Встановити</button>
      )}
      <button onClick={()=>setDismissed(true)} aria-label="Закрити" style={{
        width:26, height:26, borderRadius:RAD.sm, border:"none", cursor:"pointer", flexShrink:0,
        background:"rgba(255,255,255,0.06)", color:theme.DIM, fontSize:14,
      }}>✕</button>
    </div>
  );
}

// ─── ICONS (3D pillow) ───────────────────────────────────────────
const I3 = ({children,gr,s=36,r=12})=>(
  <div style={{
    width:s,height:s,borderRadius:r,background:gr,
    display:"inline-flex",alignItems:"center",justifyContent:"center",
    position:"relative",overflow:"hidden",flexShrink:0,
    boxShadow:"-2px 3px 8px rgba(0,0,0,0.45),inset 1px 1px 0 rgba(255,255,255,0.22),inset -1px -1px 0 rgba(0,0,0,0.3)"
  }}>
    <div style={{position:"absolute",top:0,right:0,width:"60%",height:"50%",background:"radial-gradient(ellipse at top right,rgba(255,255,255,0.38) 0%,transparent 70%)",pointerEvents:"none"}}/>
    <div style={{position:"relative",zIndex:1}}>{children}</div>
  </div>
);

const INACTIVE_DARK = "linear-gradient(135deg,#2e3034,#26282c)";
const INACTIVE_KAVA = "linear-gradient(135deg,#6b3a22,#4a2210)";

const makeTabIcons = (inactiveGr) => ({
  schedule: (s,active) => <I3 s={s} r={s*0.3} gr={active?"linear-gradient(165deg,#5b9bff,#2563eb)":inactiveGr}>
    <svg width={s*.55} height={s*.55} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>
  </I3>,
  bookings: (s,active) => <I3 s={s} r={s*0.3} gr={active?"linear-gradient(165deg,#34d399,#059669)":inactiveGr}>
    <svg width={s*.55} height={s*.55} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/></svg>
  </I3>,
  students: (s,active) => <I3 s={s} r={s*0.3} gr={active?"linear-gradient(165deg,#c084fc,#7c3aed)":inactiveGr}>
    <svg width={s*.55} height={s*.55} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round"><circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 19c0-3 3-5 6-5s6 2 6 5M15 18c0-2 2-4 4-4s3 1 3 3"/></svg>
  </I3>,
  services: (s,active) => <I3 s={s} r={s*0.3} gr={active?"linear-gradient(165deg,#fb923c,#ea580c)":inactiveGr}>
    <svg width={s*.55} height={s*.55} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 17h14M3 17V9l3-5h12l3 5v8M5 17a2 2 0 1 0 4 0M15 17a2 2 0 1 0 4 0M3 9h18"/></svg>
  </I3>,
  chats: (s,active) => <I3 s={s} r={s*0.3} gr={active?"linear-gradient(165deg,#34d399,#047857)":inactiveGr}>
    <svg width={s*.55} height={s*.55} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12c0 5-4 8-9 8-1.5 0-3-.3-4-.7L3 21l1-4C2.5 15.5 2 13.8 2 12c0-5 4-8 9-8s10 3 10 8z"/></svg>
  </I3>,
  templates: (s,active) => <I3 s={s} r={s*0.3} gr={active?"linear-gradient(165deg,#fcd34d,#d97706)":inactiveGr}>
    <svg width={s*.55} height={s*.55} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
  </I3>,
  stats: (s,active) => <I3 s={s} r={s*0.3} gr={active?"linear-gradient(165deg,#a78bfa,#6d28d9)":inactiveGr}>
    <svg width={s*.55} height={s*.55} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><line x1="4" y1="20" x2="4" y2="10"/><line x1="10" y1="20" x2="10" y2="4"/><line x1="16" y1="20" x2="16" y2="14"/><line x1="22" y1="20" x2="2" y2="20"/></svg>
  </I3>,
  settings: (s,active) => <I3 s={s} r={s*0.3} gr={active?"linear-gradient(165deg,#94a3b8,#334155)":inactiveGr}>
    <svg width={s*.55} height={s*.55} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>
  </I3>,
  queue: (s,active) => <I3 s={s} r={s*0.3} gr={active?"linear-gradient(165deg,#c084fc,#7c3aed)":inactiveGr}>
    <svg width={s*.55} height={s*.55} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>
  </I3>,
  journal: (s,active) => <I3 s={s} r={s*0.3} gr={active?"linear-gradient(165deg,#22d3ee,#0891b2)":inactiveGr}>
    <svg width={s*.55} height={s*.55} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="3" width="13" height="18" rx="2"/><line x1="8" y1="8" x2="13" y2="8"/><line x1="8" y1="12" x2="13" y2="12"/><line x1="8" y1="16" x2="11" y2="16"/><circle cx="18" cy="17" r="3.5"/><path d="M18 15.5V17l1 1"/></svg>
  </I3>,
});

const TabIcons = makeTabIcons(INACTIVE_DARK);

// ─── TABS CONFIG ─────────────────────────────────────────────────
const TAB_IDS = [
  { id:"schedule",  lk:"nav.schedule",  badge:null },
  { id:"journal",   lk:"nav.journal",   badge:null },
  { id:"students",  lk:"nav.students",  badge:null },
  { id:"bookings",  lk:"nav.bookings",  badge:null },
  { id:"queue",     lk:"nav.queue",     badge:null },
  { id:"services",  lk:"nav.services",  badge:null },
  { id:"chats",     lk:"nav.chats",     badge:null },
  { id:"templates", lk:"nav.templates", badge:null },
  { id:"stats",     lk:"nav.stats",     badge:null },
  { id:"settings",  lk:"nav.settings",  badge:null },
];

const TAB_TITLES = {
  schedule:"Розклад", bookings:"Букінги", queue:"Черга", students:"Учні",
  services:"Послуги", chats:"Чати", templates:"Шаблони",
  stats:"Статистика", journal:"Журнал", settings:"Налаштування"
};


// ПК (≥1024px): поля від країв вікна, нижня панель і вкладки — центровані колонки
const DESK_MIN = 1024;
function useDesk() {
  const [desk, setDesk] = useState(() => typeof window !== "undefined" && window.innerWidth >= DESK_MIN);
  useEffect(() => { const f = () => setDesk(window.innerWidth >= DESK_MIN); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);
  return desk;
}
// Бічні поля смуги: вміст у колонці заданої ширини по центру, фон смуги — на всю ширину
const deskSide = (w) => `max(16px, calc((100% - ${w}px) / 2))`;

// ─── BOTTOM NAV ──────────────────────────────────────────────────
// Головні вкладки завжди внизу; решта — у меню «Ще» (щоб підписи не обрізались
// і панель не займала пів екрана). Порядок — як у TAB_IDS.
const PRIMARY_TABS = ["schedule", "journal", "students", "bookings", "chats"];

// export — лише для тестової сторінки dev.html (скріншоти без входу)
export function BottomNav({ active, onChange, settings, chatUnread, journalUnread, onAdd, onAddLong }) {
  const lang = useContext(LangContext);
  const tl = createT(lang);
  const theme = useContext(ThemeContext);
  const isKava = settings?.theme === "light";
  const tabIcons = isKava ? makeTabIcons(INACTIVE_KAVA) : TabIcons;
  const visible = TAB_IDS.filter(t => settings?.navTabs?.includes(t.id) ?? true);
  const desk = useDesk();
  const primary = visible.filter(t => PRIMARY_TABS.includes(t.id));
  const more = visible.filter(t => !PRIMARY_TABS.includes(t.id));
  // «+» рівно по центру: ліворуч половина кнопок (з урахуванням «Ще»)
  const leftN = Math.min(primary.length, Math.ceil((primary.length + (more.length > 0 ? 1 : 0)) / 2));
  const [moreOpen, setMoreOpen] = useState(false);
  // «+»: тап — новий запис, довге натискання (0.5 с) — новий учень
  const pressTimer = useRef(null);
  const longFired = useRef(false);
  const [pressing, setPressing] = useState(false); // візуальний відгук (на iPhone вібрації немає)
  // Вузькі екрани (iPhone SE, 320–359px): компактніші іконки/підписи, щоб слова не обрізались
  const [narrow, setNarrow] = useState(() => typeof window !== "undefined" && window.innerWidth < 360);
  // Типові телефони 360–419px: підписи на крок дрібніші, щоб «Журнал»/«Шаблони» не обрізались
  const [compact, setCompact] = useState(() => typeof window !== "undefined" && window.innerWidth < 420);
  useEffect(() => {
    const on = () => { setNarrow(window.innerWidth < 360); setCompact(window.innerWidth < 420); };
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  const iconS = narrow ? 30 : 34;
  // Одноразова підказка про довге натискання «+» (показуємо через 1.5 с, ховаємо через 8 с або після дії)
  const HINT_KEY = "nav_add_hint_seen";
  const [hint, setHint] = useState(false);
  const dismissHint = () => { setHint(false); try { localStorage.setItem(HINT_KEY, "1"); } catch { /* приватний режим */ } };
  useEffect(() => {
    if (!onAddLong) return;
    let seen = false;
    try { seen = !!localStorage.getItem(HINT_KEY); } catch { /* ігноруємо */ }
    if (seen) return;
    const t1 = setTimeout(() => setHint(true), 1500);
    const t2 = setTimeout(() => { setHint(false); try { localStorage.setItem(HINT_KEY, "1"); } catch { /* ігноруємо */ } }, 9500);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [onAddLong]);
  const pressStart = () => {
    longFired.current = false;
    clearTimeout(pressTimer.current);
    setPressing(true);
    if (hint) dismissHint();
    if (!onAddLong) return;
    pressTimer.current = setTimeout(() => {
      longFired.current = true;
      navigator.vibrate?.(30);
      setMoreOpen(false);
      onAddLong();
    }, 500);
  };
  const pressEnd = () => { clearTimeout(pressTimer.current); setPressing(false); };
  useBackClose(moreOpen, () => setMoreOpen(false)); // «Назад» закриває меню «Ще»

  // "Щільний ряд скляних чипів" (обраний варіант дизайну) — компактні чипи в
  // напівпрозорій рамці; активна вкладка підсвічується зеленим (theme.GREEN),
  // іконки лишають власний фірмовий колір із tabIcons (не чіпаємо).
  const navBg = isKava ? "rgba(255,255,255,0.5)" : "rgba(255,255,255,0.04)";
  const navShadow = isKava
    ? "0 8px 24px rgba(92,42,26,0.14)"
    : "0 8px 24px rgba(0,0,0,0.45)";
  const labelInactive = theme.DIM; // DIM замість FAINT — читабельніше на сонці
  const activeBg = `color-mix(in srgb, ${theme.GREEN} 18%, transparent)`;
  const badgeOf = id => id === 'chats' ? chatUnread : id === 'journal' ? journalUnread : 0;

  const Badge = ({ n }) => n > 0 ? (
    <div style={{
      position:"absolute",top:-4,right:-6,
      background:theme.ACCENT,color:"#fff",borderRadius:RAD.sm,
      padding:"1px 5px",fontSize:12,fontWeight:800,
      boxShadow:`0 0 8px ${theme.ACCENT}88`,lineHeight:1.3
    }}>{n > 99 ? "99+" : n}</div>
  ) : null;

  const activeInMore = more.find(t => t.id === active);
  const moreBadge = more.reduce((a, t) => a + (badgeOf(t.id) || 0), 0);
  const pick = id => { setMoreOpen(false); onChange(id); };

  const tabBtn = (key, isActive, icon, label, badge, onClick) => (
    <button key={key} onClick={onClick} aria-label={label} style={{
      flex:"1 1 0",minWidth:0,padding:compact ? "8px 0 7px" : "8px 2px 7px",
      background: isActive ? activeBg : "transparent",
      border:"none",cursor:"pointer",borderRadius:RAD.sm,
      display:"flex",flexDirection:"column",alignItems:"center",gap:4,
      position:"relative",fontFamily:"inherit"
    }}>
      <div style={{position:"relative"}}>{icon}<Badge n={badge}/></div>
      <span style={{fontSize:narrow ? 10 : compact ? 10.5 : 12,letterSpacing:narrow || compact ? -0.3 : 0,fontWeight:700,color:isActive?theme.GREEN:labelInactive,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis",maxWidth:"calc(100% + 4px)"}}>{label}</span>
    </button>
  );

  const moreIcon = (s, isActive) => (
    <I3 s={s} r={s*0.3} gr={isActive ? "linear-gradient(165deg,#a78bfa,#7c3aed)" : (isKava ? INACTIVE_KAVA : INACTIVE_DARK)}>
      <svg width={s*.55} height={s*.55} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round"><rect x="4" y="4" width="6" height="6" rx="1.5"/><rect x="14" y="4" width="6" height="6" rx="1.5"/><rect x="4" y="14" width="6" height="6" rx="1.5"/><rect x="14" y="14" width="6" height="6" rx="1.5"/></svg>
    </I3>
  );

  return (
    <div id="app-bottomnav" style={{
      flexShrink:0,
      padding: desk ? `0 ${deskSide(760)} 14px` : `0 3px calc(10px + env(safe-area-inset-bottom, 0px))`,
      background: isKava ? "#d4ba96" : "transparent",
      zIndex:50,
      pointerEvents:"none",
    }}>
      {moreOpen && (
        <div onClick={()=>setMoreOpen(false)} style={{
          position:"fixed",inset:0,zIndex:60,background:"rgba(0,0,0,0.45)",
          pointerEvents:"auto",display:"flex",alignItems:"flex-end",
        }}>
          <div onClick={e=>e.stopPropagation()} style={{
            width: desk ? "min(760px, calc(100% - 32px))" : "100%",
            margin: desk ? "0 auto 96px" : "0 3px calc(84px + env(safe-area-inset-bottom, 0px))",
            // «Туман»: SURFACE напівпрозорий — під панеллю просвічував список; беремо непрозору шторку
            background: isKava ? "#efe3cf" : (theme.FOG ? theme.SHEET : theme.SURFACE),
            backdropFilter: theme.FOG ? "blur(14px)" : undefined, WebkitBackdropFilter: theme.FOG ? "blur(14px)" : undefined,
            borderRadius:RAD.lg,border:`1px solid ${theme.BORDER}`,boxShadow:navShadow,
            padding:"12px 8px 8px",
          }}>
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"0 4px 8px 8px"}}>
              <div style={{fontSize:13,fontWeight:800,color:theme.DIM}}>{lang === "en" ? "More" : "Ще розділи"}</div>
              <button onClick={()=>setMoreOpen(false)} aria-label="Закрити" style={{width:32,height:32,borderRadius:RAD.sm,border:"none",background:"rgba(239,68,68,0.18)",display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",color:"#ef4444",fontSize:15,fontWeight:800,flexShrink:0,fontFamily:"inherit",padding:0}}>✕</button>
            </div>
            {/* Плитки однакового розміру; неповний останній рядок центруємо — симетрія для будь-якої кількості */}
            <div style={{display:"flex",flexWrap:"wrap",justifyContent:"center",gap:8,padding:"2px 4px 4px"}}>
              {more.map(t => {
                const isActive = active === t.id;
                return (
                  <button key={t.id} onClick={()=>pick(t.id)} style={{
                    // 4 розділи — в один ряд, інакше по 3
                    width: more.length === 4 ? "calc((100% - 24px) / 4)" : "calc((100% - 16px) / 3)",minWidth:0,boxSizing:"border-box",
                    padding: more.length === 4 ? "10px 2px 8px" : "12px 4px 10px",borderRadius:RAD.md,cursor:"pointer",fontFamily:"inherit",
                    background: isActive ? activeBg : navBg,
                    border:`1px solid ${isActive ? `color-mix(in srgb, ${theme.GREEN} 45%, transparent)` : theme.BORDER}`,
                    display:"flex",flexDirection:"column",alignItems:"center",gap:6,position:"relative",
                  }}>
                    <div style={{position:"relative"}}>{tabIcons[t.id]?.(40,isActive)}<Badge n={badgeOf(t.id)}/></div>
                    <span style={{fontSize:more.length === 4 ? 12 : 13,fontWeight:700,color:isActive?theme.GREEN:theme.TEXT,maxWidth:"100%",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{tl(t.lk)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
      <div style={{
        background:navBg,
        borderRadius:RAD.md,
        border:`1px solid ${theme.BORDER}`,
        boxShadow:navShadow,
        display:"flex", gap:narrow ? 0 : 2, padding:3,
        pointerEvents:"auto",
        position:"relative", zIndex:61,
      }}>
        {primary.slice(0, leftN).map(t => tabBtn(t.id, active === t.id, tabIcons[t.id]?.(iconS, active === t.id), tl(t.lk), badgeOf(t.id), () => pick(t.id)))}
        {/* «+» по центру — новий запис */}
        {onAdd && (
          <div style={{position:"relative",flex:"0 0 auto",display:"flex",alignItems:"center",justifyContent:"center",padding:narrow ? "0 1px" : "0 3px"}}>
            {hint && !moreOpen && (
              <div onClick={dismissHint} role="status" style={{
                position:"absolute",bottom:"calc(100% + 14px)",left:"50%",transform:"translateX(-50%)",
                whiteSpace:"nowrap",padding:"7px 12px",borderRadius:RAD.sm,fontSize:12,fontWeight:700,
                color:theme.TEXT,background:isKava ? "#efe3cf" : theme.SURFACE,border:`1px solid ${theme.BORDER}`,
                boxShadow:navShadow,cursor:"pointer",
              }}>
                {lang === "en" ? "Hold + to add a student" : "Утримайте «+» — новий учень"}
                <div style={{position:"absolute",left:"50%",bottom:-5,width:8,height:8,background:isKava ? "#efe3cf" : theme.SURFACE,borderRight:`1px solid ${theme.BORDER}`,borderBottom:`1px solid ${theme.BORDER}`,transform:"translateX(-50%) rotate(45deg)"}}/>
              </div>
            )}
            <button
              onClick={() => { if (longFired.current) { longFired.current = false; return; } if (hint) dismissHint(); setMoreOpen(false); onAdd(); }}
              onPointerDown={pressStart} onPointerUp={pressEnd} onPointerLeave={pressEnd} onPointerCancel={pressEnd}
              onContextMenu={e => e.preventDefault()}
              aria-label={lang === "en" ? "New booking" : "Новий запис"}
              title={lang === "en" ? "Hold — new student" : "Утримати — новий учень"}
              style={{
              WebkitTouchCallout:"none",userSelect:"none",WebkitUserSelect:"none",touchAction:"manipulation",
              width:narrow ? 46 : 52,height:narrow ? 46 : 52,marginTop:-18,borderRadius:"50%",cursor:"pointer",padding:0,
              border:`3px solid ${isKava ? "#d4ba96" : theme.BG}`,
              background:"linear-gradient(165deg,#4ade80,#16a34a)",
              boxShadow:"0 6px 18px rgba(22,163,74,0.45)",
              transform: pressing ? "scale(0.88)" : "none", transition:"transform .5s ease-out",
              display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"inherit",
            }}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.6" strokeLinecap="round"><path d="M12 5v14M5 12h14"/></svg>
            </button>
          </div>
        )}
        {primary.slice(leftN).map(t => tabBtn(t.id, active === t.id, tabIcons[t.id]?.(iconS, active === t.id), tl(t.lk), badgeOf(t.id), () => pick(t.id)))}
        {more.length > 0 && tabBtn("__more",
          !!activeInMore || moreOpen,
          activeInMore ? tabIcons[activeInMore.id]?.(iconS, true) : moreIcon(iconS, moreOpen),
          activeInMore ? tl(activeInMore.lk) : (lang === "en" ? "More" : "Ще"),
          moreBadge,
          () => setMoreOpen(v => !v))}
      </div>
    </div>
  );
}

// ─── QUEUE STRIP ─────────────────────────────────────────────────
function QueueStrip({ tab, onChange }) {
  const [waiting, setWaiting] = useState(0);
  useEffect(() => {
    return onValue(ref(db, "queue"), snap => {
      const d = snap.val();
      if (!d) { setWaiting(0); return; }
      setWaiting(Object.values(d).filter(q=>q.status==="waiting").length);
    }, ()=>{});
  }, []);

  if (waiting === 0 && tab === "queue") return null;

  return (
    <div
      onClick={()=>onChange("queue")}
      style={{
        position:"sticky", top:37, zIndex:19,
        display:"flex", alignItems:"center", gap:8,
        padding:"7px 14px",
        background: tab==="queue"
          ? `linear-gradient(90deg,rgba(192,132,252,0.25),rgba(124,58,237,0.15))`
          : `linear-gradient(90deg,rgba(192,132,252,0.18),rgba(124,58,237,0.08))`,
        borderBottom:`1px solid rgba(192,132,252,0.25)`,
        backdropFilter:"blur(12px)",
        cursor:"pointer",
      }}
    >
      <span style={{fontSize:14}}>⏳</span>
      <span style={{fontSize:11,fontWeight:700,color:"#c084fc",flex:1}}>
        Черга очікування
      </span>
      {waiting > 0 && (
        <span style={{
          background:"linear-gradient(145deg,#c084fc,#7c3aed)",
          color:"#fff",borderRadius:RAD.sm,padding:"1px 8px",
          fontSize:11,fontWeight:800,
          boxShadow:"0 0 8px rgba(192,132,252,0.5)",
        }}>{waiting} очікує</span>
      )}
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#c084fc" strokeWidth="2.5" strokeLinecap="round">
        <polyline points="9 18 15 12 9 6"/>
      </svg>
    </div>
  );
}

// ─── TAB INSTRUCTIONS ───────────────────────────────────────────
const INSTRUCTIONS = {
  schedule: "Розклад уроків. Клік на порожнє місце — записати учня, VIP-слот або заблокувати час. Утримати слот — видалити.",
  bookings: "Список записів учнів. Натисніть на картку — деталі, телефон, кнопки дій. Черга авто-відкривається якщо є очікуючі.",
  queue:    "Черга очікування. Перетягуй ⠿ для зміни пріоритету. Запросити → статус «Запрошено». Архів зберігає історію.",
  students: "Список учнів. Клік на картку — телефон, знижка, прогрес, записи. Пошук і фільтр за типом.",
  services: "Типи уроків з ціною і тривалістю. Перемикач — вкл/вимк. ☰ — порядок. ✏️ — редагувати.",
  chats:    "Листування з учнями. Клік на контакт — розгортає чат. ⚡ — швидкі відповіді.",
  templates:"Шаблони повідомлень. ➤ надіслати · ✏️ редагувати · 🗑 видалити.",
  stats:    "Статистика уроків, доходу і учнів за обраний період.",
  journal:  "Журнал змін графіку. Нові записи, скасування, перенесення — з датою та часом події.",
  settings: "Налаштування розкладу, послуг, черги та автоматичних повідомлень.",
};

// ─── TOP BAR ─────────────────────────────────────────────────────
// export — також для тестової сторінки dev.html
export function TopBar({ tab, onChange, settings, setSettings }) {
  const desk = useDesk();
  const lang = useContext(LangContext);
  const tl = createT(lang);
  const tabLabel = tl(TAB_IDS.find(x=>x.id===tab)?.lk || tab);
  const [showInfo, setShowInfo] = useState(false);
  const instruction = INSTRUCTIONS[tab];

  // reset when tab changes
  useEffect(() => { setShowInfo(false); }, [tab]);

  const btnBase = {
    flex:"1 1 0",minWidth:0,padding:"4px 2px",borderRadius:RAD.sm,border:"none",cursor:"pointer",
    transition:"all .15s",overflow:"hidden",
    display:"flex",flexDirection:"column",alignItems:"center",lineHeight:1,gap:1,
  };

  const theme = useContext(ThemeContext);
  const isKava = settings?.theme === "light";
  const navBg = isKava ? "rgba(255,255,255,0.5)" : "rgba(255,255,255,0.04)";
  const btnInactive = isKava
    ? `rgba(92,42,26,0.12)`
    : `rgba(255,255,255,0.08)`;
  const btnInactiveColor = isKava ? theme.DIM : "rgba(255,255,255,0.55)";

  return (
    <div style={{position:"sticky",top:0,zIndex:20}}>
      <div style={{
        padding: desk ? `10px ${deskSide(1200)}` : `max(8px, calc(4px + env(safe-area-inset-top, 0px))) 8px 4px`,
        display:"flex",alignItems:"center",
        background:navBg,
        backdropFilter:"blur(20px)",
        borderBottom:`1px solid ${showInfo ? "transparent" : theme.BORDER}`,
        borderRadius: showInfo ? 0 : "0 0 14px 14px",
        minHeight:42,
      }}>
        {tab==="schedule" && settings && setSettings ? (
          <>
            {/* Left: годин buttons */}
            <div style={{flex:1,minWidth:0,display:"flex",gap:3,alignItems:"center"}}>
              <button key="hauto" onClick={()=>setSettings(s=>({...s,autoHourHeight:true}))} style={{
                ...btnBase,
                background:settings.autoHourHeight?`linear-gradient(165deg,#5b9bff,#2563eb)`:btnInactive,
                color:settings.autoHourHeight?"#fff":btnInactiveColor,
                ...neu(theme, settings.autoHourHeight?`0 3px 8px rgba(91,155,255,0.5)`:null),
              }} className="neu">
                <span style={{fontSize:"clamp(9.5px,3vw,11px)",fontWeight:800}}>Авто</span>
                <span style={{fontSize:8,fontWeight:600,opacity:0.8}}>год</span>
              </button>
              {[8,10,12,14].map(n=>{
                const totalH = (settings.workEnd - settings.workStart) * 60;
                const targetHpx = Math.round(totalH / n);
                const active = !settings.autoHourHeight && Math.abs(settings.hourHeightPx - targetHpx) < 5;
                return (
                  <button key={`h${n}`} onClick={()=>setSettings(s=>({...s,autoHourHeight:false,hourHeightPx:Math.round((s.workEnd-s.workStart)*60/n)}))} style={{
                    ...btnBase,
                    background:active?`linear-gradient(165deg,#5b9bff,#2563eb)`:btnInactive,
                    color:active?"#fff":btnInactiveColor,
                    ...neu(theme, active?`0 3px 8px rgba(91,155,255,0.5)`:null),
                  }} className="neu">
                    <span style={{fontSize:15,fontWeight:800}}>{n}</span>
                    <span style={{fontSize:8,fontWeight:600,opacity:0.8}}>год</span>
                  </button>
                );
              })}
            </div>

            {/* Center: портал для кнопки «Ключик» (рендериться з ScheduleView через createPortal) */}
            <div id="topbar-key-portal" style={{flex:"0 0 auto",display:"flex",justifyContent:"center",alignItems:"center",padding:"0 6px",minWidth:36}}/>

            {/* Right: діб buttons */}
            <div style={{flex:1,minWidth:0,display:"flex",gap:3,alignItems:"center"}}>
              {[3,4,5,6,7].map(n=>{
                const active = settings.daysShown===n;
                return (
                  <button key={n} onClick={()=>setSettings(s=>({...s,daysShown:n}))} style={{
                    ...btnBase,
                    background:active?`linear-gradient(165deg,${theme.GOLD},#e6a800)`:btnInactive,
                    color:active?"#1a1200":btnInactiveColor,
                    ...neu(theme, active?`0 3px 8px ${theme.GOLD}55`:null),
                  }} className="neu">
                    <span style={{fontSize:15,fontWeight:800}}>{n}</span>
                    <span style={{fontSize:8,fontWeight:600,opacity:0.8}}>діб</span>
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <div style={{display:"flex",alignItems:"center",gap:6,flex:1}}>
            {tab !== "settings" && <img src="/icon-192.png" alt="ID4Drive" style={{width:22,height:22,borderRadius:"50%",flexShrink:0,boxShadow:"-2px 3px 8px rgba(0,0,0,0.45)"}}/>}
            {tab === "settings"
              /* Налаштування: замість назви — кнопки груп (settingsBar.jsx, стан у SettingsGroupProvider) */
              ? <SettingsGroupBar key="settings-bar" isKava={isKava}/>
              : <div key="title" style={{fontSize:13,fontWeight:800,letterSpacing:-0.3,color:theme.TEXT,flex:1}}>{tabLabel}</div>}
            {/* Портал для кнопки «Місячний календар» — рендериться з Journal/Bookings через createPortal, той самий слот що і в Розкладі */}
            <div id="topbar-key-portal" style={{flex:"0 0 auto",display:"flex",justifyContent:"center",alignItems:"center",minWidth:0}}/>
          </div>
        )}
      </div>
      {showInfo && instruction && (
        <div style={{
          padding:"8px 14px 10px",
          background:navBg,
          backdropFilter:"blur(20px)",
          borderBottom:`1px solid ${theme.BORDER}`,
          borderRadius:"0 0 14px 14px",
          fontSize:12,color:theme.DIM,lineHeight:1.55,
        }}>
          <span style={{color:theme.GOLD,fontWeight:700,marginRight:6}}>💡</span>{instruction}
        </div>
      )}
      <OfflineBadge/>
    </div>
  );
}

const INITIAL_BOOKINGS = [];

const DEFAULT_SETTINGS = {
  profile: { name:"Олександр", phone:"+380989225442", address:"Київ", experience:8, photo:null },
  workStart:7, workEnd:20, weekends:[6], daysShown:6, snapMin:30, slotCreateStep:30, hourHeightPx:60, autoHourHeight:false,
  lunchEnabled:true, lunchStart:12, lunchEnd:13, customBlocks:[], pendingEnabled:false, lockPastBookings:false, autoSlots:false, uiFog:true,
  theme:"dark", language:"uk", queueAutoFifo:true, queueBroadcast:false, queueManual:false,
  studentCanReschedule:true, studentCanCancel:true, bookCutoffHours:2, minChangeHours:24, calendarOpenDays:30, schoolCalendarOpenDays:14, slotGenDays:30,
  stickyTime:"both", notifLocation:"topbar", showCompleteBtn:true, showSlotTimes:true, autoStudentColors:true,
  navTabs:["schedule","journal","bookings","students","services","chats","templates","stats","settings"],
  autoReminders:[
    {enabled:true,  hoursBefore:24},
    {enabled:true,  hoursBefore:2}, // як на сервері (reminderHoursList), доки список не збережено,
    {enabled:false, hoursBefore:1},
  ],
  autoWelcome:{enabled:true}, autoConfirm:{enabled:true},
  autoCancel:{enabled:true}, autoQueueOffer:{enabled:true},
  surcharges:[100,200,300],
  services: [
    { id:"sv1", name:"Автошкола 1 год", type:"school",  duration:60,  price:700,  colorId:"green",  active:true,  description:"" },
    { id:"sv2", name:"Автошкола 2 год", type:"school",  duration:120, price:1400, colorId:"green",  active:true,  description:"" },
    { id:"sv3", name:"Приватний 1 год", type:"private", duration:60,  price:1000, colorId:"yellow", active:true,  description:"" },
    { id:"sv4", name:"Приватний 2 год", type:"private", duration:120, price:2000, colorId:"yellow", active:true,  description:"" },
  ],
  categories: [
    { id:"cat-vip", name:"VIP",      colorId:"purple" },
    { id:"cat-std", name:"Стандарт", colorId:"blue" },
  ],
};

// ─── VIEW RENDERER ───────────────────────────────────────────────
// Куди веде пуш: ?date=… — урок у розкладі, ?chat=… — чат, ?uid=… — картка учня
function parseLink(search) {
  const p = new URLSearchParams(search), date = p.get("date"), chat = p.get("chat"), uid = p.get("uid");
  return {
    jump: date ? { date, time: p.get("time") || null, uid: uid || null, bookingId: p.get("bookingId") || null } : null,
    student: !date && !chat && uid ? { uid, openHistory: false, ts: Date.now() } : null,
    chat: !date && chat ? chat : null,
  };
}
const startLink = parseLink(window.location.search);
if (startLink.chat) window.__openChatUid = startLink.chat; // забирає вкладка «Чати»

// Напис — лише якщо налаштування вантажаться довше за секунду
function SettingsWait({ ready }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSlow(true), 1000); return () => clearTimeout(t); }, []);
  return !ready && slow ? <div data-testid="settings-wait" style={{ textAlign:"center", fontSize:12, opacity:0.75, padding:"4px 0 10px" }}>Підключення… Змінювати налаштування можна буде після звʼязку із сервером.</div> : null;
}

function ViewRenderer({ settingsLoaded, tab, settings, setSettings, bookings, setBookings, onSlotClick, onEmptySlotClick, openInfos, toggleInfo, activeDragIds, navTo, slotExistsRef, openSlotsRef, jumpTarget, setJumpTarget, onViewStudent, studentJump, onStudentJumpHandled, newBookingReq, onNewBookingHandled, newStudentReq, onNewStudentHandled }) {
  if (tab === "schedule")  return <ScheduleView settings={settings} setSettings={setSettings} bookings={bookings} setBookings={setBookings} onSlotClick={onSlotClick} onEmptySlotClick={onEmptySlotClick} activeDragIds={activeDragIds} navTo={navTo} slotExistsRef={slotExistsRef} openSlotsRef={openSlotsRef} jumpTarget={jumpTarget} setJumpTarget={setJumpTarget} onViewStudent={onViewStudent} newBookingReq={newBookingReq} onNewBookingHandled={onNewBookingHandled}/>;
  // До відповіді сервера зміни нікуди зберегти: показуємо, але не даємо перемикати
  if (tab === "settings")  return <><SettingsWait ready={settingsLoaded}/><div inert={!settingsLoaded}><SettingsView settings={settings} setSettings={setSettings}/></div></>;
  if (tab === "bookings")  return <BookingsView settings={settings} bookings={bookings}/>;
  if (tab === "queue")     return <QueueView settings={settings}/>;
  if (tab === "students")  return <StudentsView studentJump={studentJump} onStudentJumpHandled={onStudentJumpHandled} bookings={bookings} settings={settings} newStudentReq={newStudentReq} onNewStudentHandled={onNewStudentHandled}/>;
  if (tab === "services")  return <ServicesView/>;
  if (tab === "chats")     return <ChatsView/>;
  if (tab === "templates") return <TemplatesView/>;
  if (tab === "stats")     return <StatsView/>;
  if (tab === "journal")   return <JournalView/>;
  return null;
}

// ─── DATE HELPERS ────────────────────────────────────────────────
// Convert Firebase date string ("2026-05-27") → day index where 0 = today
function dateToDayIdx(dateStr) {
  if (!dateStr) return -1;
  const today = new Date(); today.setHours(0,0,0,0);
  const d = new Date(dateStr); d.setHours(0,0,0,0);
  return Math.round((d - today) / 86400000);
}
// Convert day index (0=today) → date string "YYYY-MM-DD"
function dayIdxToDate(dayIdx) {
  const d = new Date(); d.setHours(0,0,0,0);
  d.setDate(d.getDate() + dayIdx);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

// ─── MAIN APP ────────────────────────────────────────────────────
export default function App() {
  const desk = useDesk(); // ПК: поля від країв, колонка вмісту (див. useDesk)
  const adminUser = useAdminAuth();
  const { needRefresh, updateServiceWorker, isUpdating } = useAppUpdate()
  // Deep-link з push-сповіщення (?date=&time=&uid=&bookingId=) — одразу відкриваємо розклад на потрібній даті
  const [jumpTarget, setJumpTarget] = useState(startLink.jump);
  // Deep-link з пушу "Новий учень" (?uid=... без date) — одразу відкриваємо картку учня
  const [studentJump, setStudentJump] = useState(startLink.student);
  const [tab,        setTab]      = useState(() => (jumpTarget ? "schedule" : studentJump ? "students" : startLink.chat ? "chats" : (localStorage.getItem("admin_tab") || "schedule")));
  const [displayedTab, mosaicPhase] = useMosaicSwitch(tab, 0.5);
  useEffect(() => {
    if (jumpTarget || studentJump || startLink.chat) window.history.replaceState(null, "", window.location.pathname);
  }, []);
  const [tabVisits,  setTabVisits]= useState({});
  const [uiScale, setUiScaleState] = useState(readUiScale);
  // Тост "не вдалося зберегти" — події від dbFail (errorReporter.js), не частіше ніж раз на 5 с
  const [dbErrToast, setDbErrToast] = useState(null);
  useEffect(() => {
    let last = 0, t = null;
    const on = (e) => {
      const now = Date.now();
      if (now - last < 5000) return;
      last = now;
      const denied = /permission/i.test(e.detail?.code || "");
      setDbErrToast(e.detail?.message || (denied ? "Немає прав на зміну — дію не збережено" : "Не вдалося зберегти зміни. Перевірте інтернет і повторіть"));
      clearTimeout(t);
      t = setTimeout(() => setDbErrToast(null), 4000);
    };
    window.addEventListener("app-db-error", on);
    return () => { window.removeEventListener("app-db-error", on); clearTimeout(t); };
  }, []);
  useEffect(() => {
    const on = (e) => setUiScaleState(e.detail || readUiScale());
    window.addEventListener(UI_SCALE_EVENT, on);
    return () => window.removeEventListener(UI_SCALE_EVENT, on);
  }, []);
  const [openInfos,  setOpenInfos]= useState({});
  const [settings,   setSettings] = useState(DEFAULT_SETTINGS);

  // Межі розкладу (workStart/workEnd) беремо з тижневого шаблону: найраніший початок і найпізніший кінець увімкнених днів
  useEffect(() => {
    const on = (settings.weekSchedule || []).filter(d => d && d.enabled && d.start != null && d.end != null);
    if (!on.length) return;
    const workStart = Math.floor(Math.min(...on.map(d => d.start)) + 1e-6);
    const workEnd = Math.ceil(Math.max(...on.map(d => d.end)) - 1e-6);
    if (workStart !== settings.workStart || workEnd !== settings.workEnd) setSettings(s => ({ ...s, workStart, workEnd }));
  }, [settings.weekSchedule]); // eslint-disable-line react-hooks/exhaustive-deps
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [bookingsRaw, setBookings] = useState(INITIAL_BOOKINGS);
  // Знижка й індивідуальна ціна живуть у картці учня — домішуємо їх до уроків для показу й перерахунку ціни
  const [rates, setRates] = useState({});
  const ratesRef = useRef(rates);
  useEffect(() => { ratesRef.current = rates; }, [rates]);
  const bookings = React.useMemo(() => bookingsRaw.map(b => withStudentRate(b, rates)), [bookingsRaw, rates]);
  const [selectedBooking,  setSelectedBooking]  = useState(null);
  const [newBookingData,   setNewBookingData]    = useState(null);
  const [newBookingReq, setNewBookingReq] = useState(0); // запит з «+» у нижній панелі
  const [newStudentReq, setNewStudentReq] = useState(0); // довге натискання «+» — новий учень
  const [chatUnread,    setChatUnread]    = useState(0);
  // Розділено на дві частини — записи-події (bookings) і нові реєстрації
  // учнів (users) — бо це два незалежні onValue-слухачі, і кожен рахує
  // свою частину бейджа окремо, а бейдж — їхня сума.
  const [journalUnreadBookings, setJournalUnreadBookings] = useState(0);
  const [journalUnreadStudents, setJournalUnreadStudents] = useState(0);
  const journalUnread = journalUnreadBookings + journalUnreadStudents;
  useEffect(() => {
    const read = () => { setJournalUnreadBookings(0); setJournalUnreadStudents(0); };
    window.addEventListener("journal-read", read);
    return () => window.removeEventListener("journal-read", read);
  }, []);

  const switchTab = t => {
    setTab(t);
    localStorage.setItem("admin_tab", t);
    setTabVisits(v => ({...v, [t]: (v[t]||0) + 1}));
    setOpenInfos({});
    if (t === 'journal') { setJournalUnreadBookings(0); setJournalUnreadStudents(0); }
  };

  // Профіль/Історія з модалки запису → відкрити картку учня на вкладці "Учні"
  const onViewStudent = (uid, openHistory) => {
    if (!uid) return;
    setStudentJump({ uid, openHistory: !!openHistory, ts: Date.now() });
    switchTab("students");
  };
  // Тап по пушу, коли застосунок уже відкритий: службовий воркер не може сам змінити адресу сторінки — надсилає посилання сюди
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const onMsg = e => {
      if (e.data?.type !== "push-nav") return;
      let link; try { link = parseLink(new URL(e.data.url, window.location.origin).search); } catch { return; }
      const go = t => { if (tab !== t) switchTab(t); }; // на відкритій вкладці екран не перемальовуємо — введене не зникне
      if (link.jump) { setJumpTarget(link.jump); go("schedule"); }
      else if (link.student) { setStudentJump(link.student); go("students"); }
      else if (link.chat) { window.__openChatUid = link.chat; switchTab("chats"); }
    };
    navigator.serviceWorker.addEventListener("message", onMsg);
    return () => navigator.serviceWorker.removeEventListener("message", onMsg);
  }, [tab]);
  const toggleInfo = key => setOpenInfos(s => ({...s, [key]: !s[key]}));

  // Initialize journal read timestamp on first ever app load
  useEffect(() => {
    if (!localStorage.getItem("journal_read_at")) {
      localStorage.setItem("journal_read_at", Date.now().toString());
    }
  }, []);

  // «Записати як минулого разу» з картки учня: та сама послуга/тривалість/час,
  // дата — через тиждень від останнього уроку, або найближчий такий самий день тижня від сьогодні
  const bookingsForRepeatRef = React.useRef([]);
  useEffect(() => { bookingsForRepeatRef.current = bookings; }, [bookings]);
  useEffect(() => {
    const onRepeat = (e) => {
      const st = e.detail?.student;
      if (!st?.id) return;
      const pad = (n) => String(n).padStart(2, "0");
      const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
      const last = (bookingsForRepeatRef.current || [])
        .filter(b => b && b.userId === st.id && b.status !== "cancelled" && b.date && b.startMin != null)
        .sort((a, b) => (a.date + String(a.startMin).padStart(4, "0")).localeCompare(b.date + String(b.startMin).padStart(4, "0")))
        .pop();
      const now = new Date();
      let date = iso(now), startMin, preset = { student: { id: st.id, name: st.name, phone: st.phone || "" } };
      if (last) {
        const d = new Date(last.date + "T12:00:00"); d.setDate(d.getDate() + 7);
        const nowMin = now.getHours() * 60 + now.getMinutes();
        const today = new Date(now); today.setHours(12, 0, 0, 0);
        if (d < today || (iso(d) === iso(now) && last.startMin <= nowMin)) {
          // найближчий такий самий день тижня від сьогодні (сьогодні — лише якщо час ще не минув)
          d.setTime(today.getTime());
          while (d.getDay() !== new Date(last.date + "T12:00:00").getDay() || (iso(d) === iso(now) && last.startMin <= nowMin)) d.setDate(d.getDate() + 1);
        }
        date = iso(d); startMin = last.startMin;
        preset = { ...preset, svcId: last.serviceId || null, durMin: last.durMin || null };
      }
      setJumpTarget({ date, newBooking: { startMin, preset } });
      switchTab("schedule");
    };
    window.addEventListener("id4drive-repeat-booking", onRepeat);
    return () => window.removeEventListener("id4drive-repeat-booking", onRepeat);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Tab navigation via custom event (from child components)
  useEffect(() => {
    const nav = e => switchTab(e.detail);
    window.addEventListener("id4drive-nav", nav);
    return () => window.removeEventListener("id4drive-nav", nav);
  }, []);

  // Network version check — bypasses SW cache. On mismatch, fully reset the
  // service worker + caches so a stuck client can never get wedged on old code.
  useEffect(() => {
    const hardReset = async () => {
      try {
        if ('serviceWorker' in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          // Push SW (FCM scope) лишаємо — інакше після кожного оновлення злітає підписка на пуші
          await Promise.all(regs.filter(r => !(r.scope || '').includes('firebase-cloud-messaging-push-scope')).map(r => r.unregister()));
        }
        if (window.caches) {
          const keys = await caches.keys();
          await Promise.all(keys.map(k => caches.delete(k)));
        }
      } catch {}
      window.location.reload();
    };
    const check = async () => {
      // Застосунок на екрані — не перезавантажуємо: недописаний запис чи повідомлення зникли б.
      // Оновить згортання (version guard у vite.config.js); критичну версію він застосовує одразу сам.
      if (document.visibilityState === "visible") return;
      try {
        const res = await fetch('/version.json?t=' + Date.now(), { cache: 'no-store' });
        const { version } = await res.json();
        if (version && version !== APP_VERSION) {
          const flag = 'vreset_' + version;
          if (sessionStorage.getItem(flag)) return; // guard against reload loops
          sessionStorage.setItem(flag, '1');
          hardReset();
        }
      } catch {}
    };
    document.addEventListener("visibilitychange", check);
    const t0 = setTimeout(check, 10 * 1000);
    const id = setInterval(check, 60 * 1000);
    return () => { clearTimeout(t0); clearInterval(id); document.removeEventListener("visibilitychange", check); };
  }, []);

  // Subscribe to unread chat count from chatMeta
  useEffect(() => {
    if (!adminUser) return;
    const r = ref(db, 'chatMeta');
    const unsub = onValue(r, snap => {
      const data = snap.val() || {};
      const total = Object.values(data).reduce((s, m) => s + (m?.unreadForAdmin || 0), 0);
      setChatUnread(total);
      if (total > 0 && 'setAppBadge' in navigator) navigator.setAppBadge(total);
      else if ('clearAppBadge' in navigator) navigator.clearAppBadge();
    });
    return unsub;
  }, [adminUser]);

  // Register FCM token on login, every time tab becomes visible, and every 15
  // хвилин поки вкладка відкрита — FCM може протухнути токен сам по собі
  // (pushAdmin тоді видаляє мертвий запис з admin/fcmTokens), а якщо адмінку
  // весь цей час просто тримають відкритою й не перемикають вкладки —
  // visibilitychange жодного разу не спрацює, і admin/fcmTokens лишається
  // порожнім аж до наступного перезавантаження/перемикання (звідси випадки
  // "пуш не прийшов", хоча дозвіл виданий і версія актуальна).
  useEffect(() => {
    if (!adminUser) return;
    registerAdminFCM().catch(() => {});
    const onVisible = () => {
      if (document.visibilityState === "visible") registerAdminFCM().catch(() => {});
    };
    document.addEventListener("visibilitychange", onVisible);
    const interval = setInterval(() => registerAdminFCM().catch(() => {}), 15 * 60 * 1000);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(interval);
    };
  }, [adminUser]);

  // Show foreground push notifications (when admin tab is open)
  useEffect(() => {
    if (!adminUser) return;
    return onAdminForegroundMessage((payload) => {
      // Data-only push — див. firebase-messaging-sw.js чому без "notification"
      const title = payload.data?.title || "ID4Drive";
      const body  = payload.data?.body  || "";
      const isAlarm = payload.data?.alarm === "1";
      const isNewBooking = !isAlarm && /^📋/.test(title);
      if (Notification.permission === "granted" && "serviceWorker" in navigator) {
        // Через воркер пушів: лише він знає, куди вести після тапу
        getPushSwReg().then(reg => {
          reg.showNotification(title, {
            body,
            icon: "/icon-192.png",
            tag: "admin-" + Date.now(),
            requireInteraction: true,
            vibrate: isAlarm ? [400, 200, 400, 200, 400, 200, 400] : isNewBooking ? [120, 90, 120, 90, 120] : undefined,
            data: payload.data || {},
          });
        });
      }
    });
  }, [adminUser]);

  // Sync services from admin_data/services → settings.services (source of truth for colors)
  useEffect(() => {
    if (!adminUser) return;
    let gotLive = false;
    const apply = arr => {
      // false — інструктор видалив усі послуги (null — ще нічого не заведено)
      if (arr === false || (Array.isArray(arr) && arr.length > 0)) setSettings(s => ({ ...s, services: arr || [] }));
    };
    cacheGet("services").then(c => { if (!gotLive) apply(c); });
    return onValue(ref(db, "admin_data/services"), snap => {
      gotLive = true;
      const arr = snap.val();
      if (isDbConnected()) cacheSet("services", arr);
      apply(arr);
    });
  }, [adminUser]);

  const settingsSyncTimer = React.useRef(null);
  const settingsSave = React.useRef(null); // відкладене збереження — надсилаємо одразу, якщо застосунок згортають
  const settingsSynced = React.useRef(null); // ключ → JSON того, що вже є в базі

  // Load settings from Firebase on login
  useEffect(() => {
    if (!adminUser) { setSettingsLoaded(false); return; }
    let done = false, cancelled = false;
    const applySettings = (d) => {
      if (d) {
        const { services: _ignoredServices, ...dRest } = d;
        setSettings(s => ({
          ...s,
          ...dRest,
          snapMin: d.interval ?? d.snapMin ?? s.snapMin,
          profile: d.profile ? { ...s.profile, ...d.profile } : s.profile,
          // services come exclusively from admin_data/services listener — do not overwrite here
          categories:  Array.isArray(d.categories)  ? d.categories  : s.categories,
          weekends:    Array.isArray(d.weekends)     ? d.weekends    : s.weekends,
          navTabs: Array.isArray(d.navTabs)
          ? (d.navTabs.includes('journal') ? d.navTabs : (() => {
              const arr = [...d.navTabs];
              const idx = arr.indexOf('schedule');
              arr.splice(idx >= 0 ? idx + 1 : 0, 0, 'journal');
              return arr;
            })())
          : s.navTabs,
          autoReminders: Array.isArray(d.autoReminders) ? d.autoReminders : s.autoReminders,
          weekSchedule:  Array.isArray(d.weekSchedule)  ? d.weekSchedule  : s.weekSchedule,
          // Порожній список база не зберігає: немає ключа — винятків немає (їх міг прибрати інший пристрій)
          dateOverrides: Array.isArray(d.dateOverrides)  ? d.dateOverrides : [],
          surcharges:    d.surcharges === false ? [] : Array.isArray(d.surcharges) ? d.surcharges : s.surcharges, // false — інструктор прибрав усі
        }));
      }
    };
    const load = () => Promise.all([
      get(ref(db, 'admin_settings')),
      // Номер картки переїжджає в закритий вузол admin_data/paymentCard (admin_settings читається без входу)
      get(ref(db, 'admin_data/paymentCard')).then(s => s.val()).catch(() => null),
    ]).then(([snap, card]) => {
      const d = snap.val() ? { ...snap.val(), ...(card ? { paymentCard: card } : {}) } : (card ? { paymentCard: card } : null);
      if (cancelled) return;
      done = true;
      applySettings(d);
      if (d) { const { paymentCard: _pc, ...toCache } = d; cacheSet("admin_settings", toCache); }
      setSettingsLoaded(true);
    }).catch(() => {
      // Без мережі: показуємо збережені налаштування, але НЕ вмикаємо синхронізацію —
      // інакше старі/типові значення затерли б справжні на сервері. Довантажимо, коли з'явиться мережа.
      cacheGet("admin_settings").then(c => { if (!done && !cancelled && c) applySettings(c); });
    });
    load();
    // Якщо сервер мовчить (немає мережі) — через 3 с показуємо збережену копію
    const fallbackT = setTimeout(() => {
      if (!done) cacheGet("admin_settings").then(c => { if (!done && !cancelled && c) applySettings(c); });
    }, 3000);
    const offConn = onDbConnected(() => { if (!done) load(); });
    // Зміни з іншого пристрою чи вкладки підхоплюємо одразу (крім моменту, коли тут є незбережена правка)
    const offLive = onValue(ref(db, 'admin_settings'), snap => {
      const d = snap.val(), base = settingsSynced.current;
      if (!d || !done || cancelled || !base || settingsSyncTimer.current) return;
      if (("payments" in d) === ("payments" in base) && Object.keys(base).every(k => !(k in d) ? (k !== "dateOverrides" || base[k] === "[]") : JSON.stringify(d[k]) === base[k])) return;
      settingsSynced.current = null;
      applySettings(d);
    }, () => {});
    return () => { cancelled = true; clearTimeout(fallbackT); offConn(); offLive(); settingsSynced.current = null; };
  }, [adminUser]);

  // Sync all settings to Firebase (guarded until load completes to avoid overwriting with defaults)
  useEffect(() => {
    if (!adminUser || !settingsLoaded) return;
    const payload = {
      lunchEnabled:    settings.lunchEnabled    ?? true,
      lunchStart:      settings.lunchStart      ?? 12,
      lunchEnd:        settings.lunchEnd        ?? 13,
      workStart:       settings.workStart       ?? 9,
      workEnd:         settings.workEnd         ?? 18,
      interval:        settings.snapMin         ?? 30,
      snapMin:         settings.snapMin         ?? 30,
      slotCreateStep:  settings.slotCreateStep  ?? 30,
      queueAutoFifo:   settings.queueAutoFifo   ?? true,
      queueBroadcast:  settings.queueBroadcast  ?? false,
      queueManual:     settings.queueManual     ?? false,
      weekSchedule:    settings.weekSchedule    ?? null,
      dateOverrides:   settings.dateOverrides   ?? [],
      services:        settings.services        ?? [],
      categories:      settings.categories      ?? [],
      profile:         settings.profile,
      weekends:        settings.weekends        ?? [],
      daysShown:       settings.daysShown       ?? 6,
      hourHeightPx:    settings.hourHeightPx    ?? 60,
      autoHourHeight:  settings.autoHourHeight   ?? false,
      pendingEnabled:  settings.pendingEnabled  ?? false,
      studentCanReschedule: settings.studentCanReschedule ?? true,
      studentCanCancel:     settings.studentCanCancel     ?? true,
      bookCutoffHours:      settings.bookCutoffHours      ?? 2,
      minChangeHours:       settings.minChangeHours       ?? 24,
      calendarOpenDays:     settings.calendarOpenDays     ?? 30,
      schoolCalendarOpenDays: settings.schoolCalendarOpenDays ?? 14,
      stickyTime:      settings.stickyTime      ?? "both",
      notifLocation:   settings.notifLocation   ?? "topbar",
      navTabs:         settings.navTabs         ?? [],
      autoReminders:   settings.autoReminders   ?? [],
      autoWelcome:     settings.autoWelcome,
      gcalSync:        settings.gcalSync        ?? true,
      autoConfirm:     settings.autoConfirm,
      autoCancel:      settings.autoCancel,
      autoQueueOffer:  settings.autoQueueOffer,
      language:        settings.language        ?? "uk",
      theme:           settings.theme           ?? "dark",
      customBlocks:    settings.customBlocks    ?? [],
      showCompleteBtn:      settings.showCompleteBtn      ?? true,
      showSlotTimes:        settings.showSlotTimes        ?? true,
      autoStudentColors:    settings.autoStudentColors    ?? true,
      stickyTimeEnabled:    settings.stickyTimeEnabled    ?? true,
      minBookingIntervalDays: settings.minBookingIntervalDays ?? 0,
      slotFreedPushEnabled: settings.slotFreedPushEnabled ?? true,
      lockPastBookings: settings.lockPastBookings ?? false,
      autoSlots:       settings.autoSlots       ?? false,
      uiFog:           settings.uiFog           ?? true,
      // Відгук у Google: посилання інструктора і після скількох проведених уроків показувати учню
      googleReviewUrl:   settings.googleReviewUrl   ?? "",
      googleReviewAfter: settings.googleReviewAfter ?? 5,
      // Голосовий запис уроку: true — одразу, false — спершу картка підтвердження
      voiceAutoBook:     settings.voiceAutoBook     ?? false,
      // Онлайн-оплата уроків — пишемо лише якщо вже є (не затираємо, поки не завантажено)
      ...(settings.payments ? { payments: settings.payments } : {}),
      // Порожній список база не зберігає — після перезапуску поверталися б типові суми, тому пишемо false
      surcharges:      settings.surcharges?.length === 0 ? false : (settings.surcharges ?? [100, 200, 300]),
      slotGenDays:     settings.slotGenDays     ?? 30,
    };
    // Пишемо лише змінене: вкладка, відкрита давно, не затирає налаштування, змінені в іншому місці
    const cur = Object.fromEntries(Object.entries(payload).map(([k, v]) => [k, JSON.stringify(v ?? null)]));
    const card = settings.paymentCard ?? "";
    cur.__card = card;
    if (!settingsSynced.current) { settingsSynced.current = cur; return; }
    clearTimeout(settingsSyncTimer.current);
    settingsSave.current = () => {
      clearTimeout(settingsSyncTimer.current);
      settingsSyncTimer.current = null;
      settingsSave.current = null;
      const was = settingsSynced.current || {};
      const changed = Object.keys(payload).filter(k => cur[k] !== was[k]);
      settingsSynced.current = cur;
      const retry = keys => { if (settingsSynced.current) for (const k of keys) delete settingsSynced.current[k]; }; // не збереглось — спробуємо з наступною зміною
      if (changed.length) update(ref(db, 'admin_settings'), Object.fromEntries(changed.map(k => [k, payload[k] ?? null])))
        .catch(e => { retry(changed); dbFail("App:settingsSync")(e); });
      if (card !== was.__card) update(ref(db, 'admin_data'), { paymentCard: card }).catch(e => { retry(["__card"]); dbFail("App:paymentCard")(e); });
    };
    settingsSyncTimer.current = setTimeout(() => settingsSave.current?.(), 800);
  }, [settings, adminUser, settingsLoaded]);
  useEffect(() => {
    const flush = (e) => { if (e.type === "pagehide" || document.visibilityState === "hidden") settingsSave.current?.(); };
    document.addEventListener("visibilitychange", flush);
    window.addEventListener("pagehide", flush);
    return () => { document.removeEventListener("visibilitychange", flush); window.removeEventListener("pagehide", flush); };
  }, []);

  // Нова доба: day — номер дня відносно «сьогодні», тож після опівночі його треба перерахувати з дати,
  // інакше уроки стоять у колонці наступного дня і перетягування пише чужу дату.
  useEffect(() => {
    let today = new Date().toDateString();
    const check = () => {
      const now = new Date().toDateString();
      if (now === today || activeDragIds.current.size || Object.keys(moveSaveTimers.current).length) return;
      today = now;
      setBookings(bs => bs.map(b => b.date ? { ...b, day: dateToDayIdx(b.date) } : b));
    };
    const id = setInterval(check, 5000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", check); window.removeEventListener("focus", check); };
  }, []);

  // Load bookings from Firebase
  const processBookingsSnap = React.useCallback((data) => {
    if (!data) return;
    const all = [];
    Object.entries(data).forEach(([uid, userBkgs]) => {
      if (!userBkgs || typeof userBkgs !== 'object') return;
      Object.entries(userBkgs).forEach(([key, b]) => {
        if (b.status === 'cancelled') return;
        all.push({
          ...b,
          id:        b.id || key,
          _fbKey:    key,
          userId:    uid,
          day:       dateToDayIdx(b.date),
          startMin:  b.startMin ?? (parseInt((b.time||"0:0").split(":")[0])*60 + parseInt((b.time||"0:0").split(":")[1])),
          durMin:    b.durMin   ?? (b.durationHours ? b.durationHours*60 : 60),
          name:      b.studentName || b.name || "Без імені",
          type:      b.serviceType || b.type || "private",
        });
      });
    });
    const allIds = new Set(all.map(fb => fb.id));
    // Поки картку тримають, її зміни з бази чекають — потім застосуємо цей знімок ще раз
    heldSnapRef.current = activeDragIds.current.size || Object.keys(moveSaveTimers.current).length ? data : null;
    setBookings(prev => {
      const prevMap = new Map(prev.map(b => [b.id, b]));
      return all
        .filter(fb => !pendingDeletesRef.current.has(fb.id))
        .map(fb =>
          (moveSaveTimers.current[fb.id] || activeDragIds.current.has(fb.id))
            ? (prevMap.get(fb.id) || fb)
            : fb
        )
        .concat(
          prev.filter(b =>
            !allIds.has(b.id) &&
            !pendingDeletesRef.current.has(b.id) &&
            b.status !== 'cancelled' &&
            (moveSaveTimers.current[b.id] || activeDragIds.current.has(b.id))
          )
        );
    });
  }, []);

  useEffect(() => {
    if (!adminUser) {
      Object.values(moveSaveTimers.current).forEach(clearTimeout);
      moveSaveTimers.current = {};
      moveSaveFns.current = {};
      return;
    }
    // Офлайн: спершу збережена копія з телефону, потім живі дані
    let gotLive = false, base = null, prevData = null;
    cacheGet("bookings").then(c => {
      if (gotLive || !c) return;
      base = c; prevData = c;
      processBookingsSnap(c);
    });
    const unsubB = onValue(ref(db, "bookings"), snap => {
      let data = snap.val();
      const live = isDbConnected();
      if (!live && !wasDbEverConnected() && base) data = mergeOverCache(base, data);
      if (!live) markOfflineBookingChanges(prevData, data);
      prevData = data; gotLive = true;
      if (live) cacheSet("bookings", data);
      processBookingsSnap(data);
      const readAt = parseInt(localStorage.getItem("journal_read_at") || "0", 10);
      if (readAt && data) {
        let cnt = 0;
        Object.values(data).forEach(u => { if (u) Object.values(u).forEach(b => {
          if (!b || b.type === "personal") return; // особиста подія в журнал не потрапляє
          if (b.createdAt     && b.createdAt     > readAt) cnt++;
          if (b.cancelledAt   && b.cancelledAt   > readAt) cnt++;
          if (b.rescheduledAt && b.rescheduledAt > readAt) cnt++;
        }); });
        setJournalUnreadBookings(cnt);
      }
    });
    return unsubB;
  }, [adminUser, processBookingsSnap]);

  // Нові реєстрації учнів — окремий лічильник бейджа "Журнал", щоб адмін
  // одразу бачив, коли прийшла нова людина (не поточний учень, а саме
  // новий запис у users з createdAt пізніше за останній перегляд журналу).
  useEffect(() => {
    if (!adminUser) return;
    return onValue(ref(db, "users"), snap => {
      const data = snap.val();
      const nr = studentRates(data);
      setRates(p => JSON.stringify(p) === JSON.stringify(nr) ? p : nr);
      const readAt = parseInt(localStorage.getItem("journal_read_at") || "0", 10);
      if (!readAt || !data) return;
      let cnt = 0;
      Object.values(data).forEach(u => {
        const ts = u?.profile?.createdAt || u?.createdAt;
        if (ts && ts > readAt) cnt++;
      });
      setJournalUnreadStudents(cnt);
    });
  }, [adminUser]);

  // Знімок бази, відкладений через дотик до картки: щойно всі картки відпустили — застосовуємо
  const heldSnapRef = React.useRef(null);
  useEffect(() => {
    const id = setInterval(() => {
      if (!heldSnapRef.current || activeDragIds.current.size || Object.keys(moveSaveTimers.current).length) return;
      processBookingsSnap(heldSnapRef.current);
    }, 1000);
    return () => clearInterval(id);
  }, [processBookingsSnap]);
  // Debounce map for move/resize saves (avoids Firebase write on every pointermove)
  const moveSaveTimers = React.useRef({});
  // Останні відкладені збереження переміщення/розміру { id: doSaveMove } — щоб надіслати їх одразу,
  // якщо застосунок згортають/закривають (інакше запис чекав ~1,5 с після жесту і міг загубитись)
  const moveSaveFns = React.useRef({});
  // Запис переносу в журнал (rescheduledAt) — із затримкою 20 с: якщо за цей час запис повернули
  // на початкове місце (↩️ або перетягуванням назад), у журнал нічого не пишемо.
  const journalTimers = React.useRef({});
  const journalOrig = React.useRef({});
  const journalFns = React.useRef({});
  const bookingsLiveRef = React.useRef([]);
  useEffect(() => { bookingsLiveRef.current = bookings; }, [bookings]);
  // Застосунок згортають/закривають — відкладені збереження жестів надсилаємо негайно
  // (жест уже перервано, тож не чекаємо звичайних ~1,5 с після відпускання пальця)
  useEffect(() => {
    const flush = (e) => {
      if (e.type !== "pagehide" && document.visibilityState !== "hidden") return;
      for (const [id, fn] of Object.entries(moveSaveFns.current)) {
        clearTimeout(moveSaveTimers.current[id]);
        activeDragIds.current.delete(id);
        fn();
      }
      Object.values(journalFns.current).forEach(fn => fn());
    };
    document.addEventListener("visibilitychange", flush);
    window.addEventListener("pagehide", flush);
    return () => { document.removeEventListener("visibilitychange", flush); window.removeEventListener("pagehide", flush); };
  }, []);
  // Original positions captured at drag start — used for slot restoration
  const moveOriginals = React.useRef({});
  // Tracks bookings currently being dragged/resized (set at onPointerDown, before first save timer)
  const activeDragIds = React.useRef(new Set());
  // Map of existing Firebase timeslot nodes: { dateStr: Set<"HH:MM"> }
  const slotExistsRef = React.useRef({});
  // Map of open slot data (including surcharge): { dateStr: { "HH:MM": { surcharge, ... } } }
  const openSlotsRef = React.useRef({});
const pendingDeletesRef = React.useRef(new Set());

  const handleSetBookings = fn => {
    setBookings(prev => {
      const next = typeof fn === "function" ? fn(prev) : fn;
      const prevMap = new Map(prev.map(b => [b.id, b]));
      const nextIds  = new Set(next.map(b => b.id));
      const bookingPatches = new Map(); // id → partial fields to merge after forEach

      // Під час drag пропускаємо всю Firebase-логіку крім debounce-таймера позиції.
      // Це запобігає випадковим delete/create операціям під час кожного pointermove.
      const dragging = activeDragIds.current.size > 0;
      const bookingDateOf = (x) => Number.isInteger(x.day) ? dayIdxToDate(x.day) : x.date;
      // Аудит: хто і коли змінив слот — пишемо в сам слот для дебагу
      // (видно, чому слот став доступним/недоступним).
      const auditBy = adminUser?.uid || "admin";

      // Перебираємо 30-хв кроки від фактичного startMin (а не від початку години),
      // щоб слоти з отриманим зі сторони клієнта зсувом (напр. запис о :30)
      // теж коректно блокувались/звільнялись — так само, як markSlotsUnavailable/
      // cancelBooking роблять у клієнтському застосунку.
      // acc !== null → пишемо в спільний об'єкт (атомарний запис разом з бронюванням),
      // інакше робимо самостійний update.
      const blockSlots = (date, startMin, durMin, onlyExisting = false, acc = null) => {
        if (!date) return;
        const existsForDate = slotExistsRef.current[date];
        const endMin = startMin + durMin;
        const upd = acc || {};
        const now = Date.now();
        for (let cur = startMin; cur < endMin; cur += 30) {
          const h = String(Math.floor(cur / 60)).padStart(2, "0");
          const m = String(cur % 60).padStart(2, "0");
          // При переносі (onlyExisting) позначаємо зайнятими лише вже згенеровані
          // слоти — не створюємо нові вузли в днях без розкладу, інакше
          // перетягування «спавнить» вільні слоти в чужих днях.
          if (onlyExisting && !existsForDate?.has(`${h}:${m}`)) continue;
          const key = `timeslots/${date}/slot${h}${m}`;
          // Вузол, якого нема в сітці дня, створюється лише під запис —
          // позначаємо phantom, щоб при звільненні видалити, а не оживити.
          if (!existsForDate?.has(`${h}:${m}`)) upd[`${key}/phantom`] = true;
          upd[`${key}/available`] = false;
          upd[`${key}/time`] = `${h}:${m}`;
          upd[`${key}/lastChangedBy`] = auditBy;
          upd[`${key}/lastChangedAt`] = now;
        }
        if (!acc && Object.keys(upd).length) update(ref(db, "/"), upd).catch(dbFail("App:962"));
      };

      const freeSlots = (date, startMin, durMin, acc = null) => {
        if (!date) return;
        const existsForDate = slotExistsRef.current[date];
        const endMin = startMin + durMin;
        const upd = acc || {};
        const now = Date.now();
        for (let i = 0, cur = startMin; cur < endMin; cur += 30, i += 30) {
          const slotEnd = cur + 30;
          // Не звільняємо інтервал, який все ще перекриває інший активний запис
          // (інакше слот, поділений між двома записами, помилково став би вільним).
          const stillTaken = next.some(x =>
            x.status !== "cancelled" && bookingDateOf(x) === date &&
            x.startMin < slotEnd && x.startMin + x.durMin > cur);
          if (stillTaken) continue;
          const h = String(Math.floor(cur / 60)).padStart(2, "0");
          const m = String(cur % 60).padStart(2, "0");
          const key = `timeslots/${date}/slot${h}${m}`;
          // Слот, що належить сітці дня (:00 та :30 — обидва канонічні),
          // відновлюємо available:true. Вузол поза сіткою (phantom, створений
          // лише на час бронювання) — видаляємо повністю, щоб не спавнились
          // випадкові вільні слоти.
          if (existsForDate?.has(`${h}:${m}`)) {
            upd[`${key}/available`] = true;
            upd[`${key}/lastChangedBy`] = auditBy;
            upd[`${key}/lastChangedAt`] = now;
          } else {
            upd[key] = null;
          }
        }
        if (!acc && Object.keys(upd).length) update(ref(db, "/"), upd).catch(dbFail("App:994"));
      };

      // 1. Deleted bookings — runs even during drag (drag updates never remove bookings from next)
      prev.forEach(b => {
        if (!nextIds.has(b.id) && b.userId && b.id) {
          // Cancel pending drag-save so doSaveMove won't fire for a deleted booking
          clearTimeout(moveSaveTimers.current[b.id]);
          delete moveSaveTimers.current[b.id];
          delete moveSaveFns.current[b.id];
          // Free original slot (before any drag) if booking was moved before deletion
          const orig = moveOriginals.current[b.id];
          if (orig && orig.date) freeSlots(orig.date, orig.startMin, orig.durMin);
          delete moveOriginals.current[b.id];
          pendingDeletesRef.current.add(b.id);
          freeSlots(b.date, b.startMin, b.durMin);
          Promise.resolve().then(() => {
            const fbKey = b._fbKey || b.id;
            const now = Date.now();
            // Особиста подія не має статусу «скасовано» — лише видалення (інакше лишався огризок {status:'cancelled'})
            const write = b.userId === 'personal'
              ? remove(ref(db, `bookings/personal/${fbKey}`))
              : update(ref(db, `bookings/${b.userId}/${fbKey}`), { status:'cancelled', cancelledAt:now, cancelledBy:'admin' });
            write.catch(() =>
              remove(ref(db, `bookings/${b.userId}/${fbKey}`)).catch(dbFail("App:1013"))
            ).finally(() => setTimeout(() => pendingDeletesRef.current.delete(b.id), 3000));
          });
        }
      });

      next.forEach(b => {
        const p = prevMap.get(b.id);

        if (!dragging) {
          // 2. New admin-created bookings (no userId) → save under admin UID + block timeslots
          if (!p && !b.userId && b.id && adminUser) {
            const hh = String(Math.floor(b.startMin / 60)).padStart(2, "0");
            const mm = String(b.startMin % 60).padStart(2, "0");
            const date = dayIdxToDate(b.day);
            update(ref(db, `bookings/${adminUser.uid}/${b.id}`), {
              ...b,
              userId: adminUser.uid,
              date,
              time: `${hh}:${mm}`,
              durationHours: b.durMin / 60,
            }).catch(dbFail("App:1091"));
            blockSlots(date, b.startMin, b.durMin);
            bookingPatches.set(b.id, { userId: adminUser.uid, date });
            return;
          }
        }

        if (!b.userId || !b.id || !p) return;

        if (!dragging) {
          // 3. Status change → save immediately
          if (p.status !== b.status) {
            const patch = { status: b.status };
            if (b.status === 'cancelled') {
              patch.cancelledBy = 'admin';
              patch.cancelledAt = Date.now();
              freeSlots(b.date, b.startMin, b.durMin);
              Promise.resolve().then(() => setBookings(bs => bs.filter(x => x.id !== b.id)));
            }
            update(ref(db, `bookings/${b.userId}/${b._fbKey || b.id}`), patch).catch(dbFail("App:1053"));
            return;
          }
        }

        // 4. Move/resize → debounce (працює і під час drag, і після)
        if (p.startMin !== b.startMin || p.durMin !== b.durMin || p.day !== b.day) {
          // Capture original position only once (first detection), before any intermediate frames
          if (!moveSaveTimers.current[b.id]) {
            moveOriginals.current[b.id] = { startMin: p.startMin, durMin: p.durMin, day: p.day, date: p.date };
          }
          // Журнал: початкове положення фіксуємо один раз, запис rescheduledAt — через 20 с тиші
          if (!journalTimers.current[b.id]) journalOrig.current[b.id] = { day: p.day, startMin: p.startMin, durMin: p.durMin };
          clearTimeout(journalTimers.current[b.id]);
          journalFns.current[b.id] = () => {
            const o = journalOrig.current[b.id];
            clearTimeout(journalTimers.current[b.id]);
            delete journalFns.current[b.id];
            delete journalTimers.current[b.id];
            delete journalOrig.current[b.id];
            const cur = bookingsLiveRef.current.find(x => x.id === b.id);
            if (!o || !cur || !cur.userId) return;
            if (cur.day === o.day && cur.startMin === o.startMin) return; // змінилась лише тривалість — це не перенесення
            update(ref(db, `bookings/${cur.userId}/${cur._fbKey || cur.id}`), { rescheduledAt: Date.now() }).catch(dbFail("App:1074"));
          };
          journalTimers.current[b.id] = setTimeout(() => journalFns.current[b.id]?.(), 20000);
          clearTimeout(moveSaveTimers.current[b.id]);
          const doSaveMove = () => {
            // Defer write until drag is fully released (activeDragIds cleared after 700ms)
            if (activeDragIds.current.has(b.id)) {
              moveSaveTimers.current[b.id] = setTimeout(doSaveMove, 800);
              return;
            }
            const hh = String(Math.floor(b.startMin / 60)).padStart(2, "0");
            const mm = String(b.startMin % 60).padStart(2, "0");
            const newDate = dayIdxToDate(b.day);
            // Recalculate surcharge for the new slot position
            const newSlotsForDate = openSlotsRef.current[newDate] || {};
            let newSurcharge = 0;
            for (let i = 0; i < b.durMin / 60; i++) {
              const slotMin = b.startMin + i * 60;
              const sh = String(Math.floor(slotMin / 60)).padStart(2, "0");
              const sm = String(slotMin % 60).padStart(2, "0");
              newSurcharge += newSlotsForDate[`${sh}:${sm}`]?.surcharge || 0;
            }
            // Знижка учня — фіксована сума ₴/год, а не відсотки; індивідуальна ціна (₴/год, з картки учня)
            // замінює тариф і знижку. Правила ті самі, що на сервері (functions/pricing.js).
            const rate = ratesRef.current[b.userId];
            const customPrice = rate?.customPrice || null;
            const disc = customPrice ? 0 : lessonDiscount(b, rate);
            const discountRub = disc * (b.durMin / 60);
            // Базова ціна за послугою (як у розкладі/деталях запису) — а не
            // дельта від старої b.price, якої може не бути (записи, створені
            // вручну через NewBookingModal, price/surcharge не зберігають).
            const svc = (settings.services || []).find(s => s.id === b.serviceId)
                     || (settings.services || []).find(s => s.active && s.type === (b.serviceType || b.type) && Number(s.duration) === b.durMin);
            const basePrice = svc
              ? Math.round((effectivePrice(svc, newDate) / svc.duration) * b.durMin)
              : b.price && b.durationHours
                // Послуги вже немає: з ціни уроку прибираємо стару надбавку й знижку — нижче їх додано заново
                ? Math.round(((b.price - (b.surcharge || 0)) / b.durationHours + disc) * (b.durMin / 60))
                : (b.price || 0);
            // Атомарність: звільнення старих слотів + блокування нових + оновлення
            // запису одним update(). Якщо Firebase відхилить — не запишеться нічого,
            // тож не буде стану «слот вільний, але запис уже там» чи навпаки.
            // Стару дату беремо з orig.day (надійний абсолютний індекс), а не з
            // orig.date — поле date під час drag не оновлюється і при повторному
            // перетягуванні залишається застарілим, через що звільнявся не той день.
            const upd = {};
            const orig = moveOriginals.current[b.id];
            const origDate = orig ? dayIdxToDate(orig.day) : null;
            if (orig && origDate && (origDate !== newDate || orig.startMin !== b.startMin || orig.durMin !== b.durMin)) {
              freeSlots(origDate, orig.startMin, orig.durMin, upd);
            }
            blockSlots(newDate, b.startMin, b.durMin, true, upd);
            const bp = `bookings/${b.userId}/${b._fbKey || b.id}`;
            upd[`${bp}/startMin`]      = b.startMin;
            upd[`${bp}/durMin`]        = b.durMin;
            upd[`${bp}/durationHours`] = b.durMin / 60;
            upd[`${bp}/day`]           = b.day;
            upd[`${bp}/date`]          = newDate;
            upd[`${bp}/time`]          = `${hh}:${mm}`;
            // Завжди перераховуємо ціну під нову позицію (навіть якщо price
            // раніше не зберігався) і надбавку саме нового слоту (0, якщо
            // новий слот без надбавки, — стара надбавка не має «прилипати»).
            const newPrice = customPrice
              ? Math.round(customPrice * (b.durMin / 60)) + newSurcharge
              : Math.max(0, Math.round(basePrice + newSurcharge - discountRub));
            upd[`${bp}/price`] = newPrice;
            upd[`${bp}/surcharge`] = newSurcharge || null;
            upd[`${bp}/discountAmt`] = disc || null;
            update(ref(db, "/"), upd).then(() => {
              // Мержимо нову ціну/надбавку в локальний стан одразу — не чекаючи
              // наступного onValue з Firebase (без цього UI показував старе,
              // поки сторінку не перезавантажиш).
              setBookings(bs => bs.map(x => x.id === b.id
                ? { ...x, price: newPrice, surcharge: newSurcharge || null, discountAmt: disc || null }
                : x));
            }).catch(() => {
              // Відкат: атомарний запис не пройшов, тож у Firebase нічого не
              // змінилось. Повертаємо картку на старе місце, щоб UI не розходився з БД.
              if (orig) {
                setBookings(bs => bs.map(x => x.id === b.id
                  ? { ...x, startMin: orig.startMin, durMin: orig.durMin, day: orig.day, date: dayIdxToDate(orig.day) }
                  : x));
              }
              console.warn("[move] save failed — reverted booking", b.id);
            }).finally(() => {
              delete moveSaveTimers.current[b.id];
              delete moveOriginals.current[b.id];
            });
            delete moveSaveFns.current[b.id];
          };
          moveSaveFns.current[b.id] = doSaveMove;
          moveSaveTimers.current[b.id] = setTimeout(doSaveMove, 50);
        }
      });

      return bookingPatches.size > 0
        ? next.map(b => { const p = bookingPatches.get(b.id); return p ? { ...b, ...p } : b; })
        : next;
    });
  };

  const lang = settings.language || 'uk';
  useEffect(() => { setGlobalLang(lang); }, [lang]);

  // «Туман» — глобальний скляний стиль (лише темна тема); вимикач у Налаштування → Графік (settings.uiFog)
  const fogOn = settings.uiFog !== false && settings.theme !== "light";
  const theme = fogOn ? FOG_STYLE.theme : getTheme(settings.theme);
  const css = makeCSS(theme);
  // Колір системних панелей (Android: нижня навігація / статус-бар) — під низ фону поточної теми
  const sysBarColor = settings.theme === "light" ? "#cbaf8d" : fogOn ? "#151926" : "#131a1a";
  useEffect(() => {
    const m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute("content", sysBarColor);
  }, [sysBarColor]);

  if (adminUser === undefined) return <AuthPending/>;
  if (adminUser === null) return <LoginScreen/>;

  return (
    <ThemeContext.Provider value={theme}>
    <LangContext.Provider value={lang}>
    <SettingsGroupProvider>
    <>
      <style>{css}</style>
      {dbErrToast && (
        <div role="alert" onClick={()=>setDbErrToast(null)} style={{
          position:"fixed", top:"calc(12px + env(safe-area-inset-top))", left:16, right:16, zIndex:10000,
          maxWidth:480, margin:"0 auto", padding:"10px 14px", borderRadius:RAD.md,
          background:"rgba(185,28,28,0.95)", color:"#fff", fontSize:13, fontWeight:700,
          boxShadow:"0 6px 20px rgba(0,0,0,0.4)", textAlign:"center",
        }}>⚠️ {dbErrToast}</div>
      )}
      {fogOn && <div style={{position:"fixed", inset:0, zIndex:0, pointerEvents:"none", background:FOG_STYLE.wrap}}/>}
      {!fogOn && !theme.BG_IMAGE && (
        <div style={{
          position:"fixed", inset:0, zIndex:0, pointerEvents:"none",
          background:
            `radial-gradient(circle at 10% 5%, ${theme.ACCENT}2e, transparent 45%),`+
            `radial-gradient(circle at 95% 30%, ${theme.PURPLE}29, transparent 45%),`+
            `radial-gradient(circle at 20% 95%, ${theme.TEAL}24, transparent 45%)`,
        }}/>
      )}
      <div style={{
        height:"100dvh",background:"transparent",color:theme.TEXT,
        fontFamily:"ui-sans-serif,-apple-system,BlinkMacSystemFont,system-ui,sans-serif",
        display:"flex",flexDirection:"column",
        position:"relative", zIndex:1,
      }}>
        <TopBar tab={tab} onChange={switchTab} settings={settings} setSettings={setSettings}/>
        <div className="tab-anim" key={`${displayedTab}-${tabVisits[displayedTab]||0}`} style={{
          position:"relative",
          flex:1, minHeight:0,
          overflowY: displayedTab==="schedule" ? "hidden" : "auto",
          padding: displayedTab==="schedule" ? (desk ? "4px 16px 12px" : "0 3px 11px") : (desk ? "20px 16px" : "14px 14px 14px"),
          display: displayedTab==="schedule" ? "flex" : "block",
          flexDirection:"column",
          background: theme.BG_IMAGE ? "#d4ba96" : "transparent",
        }}>
          <div style={displayedTab==="schedule" ? {display:"contents"} : {zoom: uiScaleZoom(uiScale), ...(desk ? {maxWidth:1200, margin:"0 auto"} : null)}}>
          <Suspense fallback={<Loader/>}>
            <ViewRenderer settingsLoaded={settingsLoaded} tab={displayedTab} settings={settings} setSettings={setSettings} bookings={bookings} setBookings={handleSetBookings} onSlotClick={setSelectedBooking} onEmptySlotClick={setNewBookingData} openInfos={openInfos} toggleInfo={toggleInfo} activeDragIds={activeDragIds} navTo={switchTab} slotExistsRef={slotExistsRef} openSlotsRef={openSlotsRef} jumpTarget={jumpTarget} setJumpTarget={setJumpTarget} onViewStudent={onViewStudent} studentJump={studentJump} onStudentJumpHandled={()=>setStudentJump(null)} newBookingReq={newBookingReq} onNewBookingHandled={()=>setNewBookingReq(0)} newStudentReq={newStudentReq} onNewStudentHandled={()=>setNewStudentReq(0)}/>
          </Suspense>
          </div>
          <MosaicOverlay phase={mosaicPhase} tileColor={theme.BG_IMAGE ? "#d4ba96" : theme.BG} speed={0.5}/>
        </div>
        <BottomNav active={tab} onChange={switchTab} settings={settings} chatUnread={chatUnread} journalUnread={journalUnread}
          onAdd={() => { if (tab !== "schedule") switchTab("schedule"); setNewBookingReq(n => n + 1); }}
          onAddLong={() => { if (tab !== "students") switchTab("students"); setNewStudentReq(n => n + 1); }}/>
        {/* Банер — у тому ж контексті накладання, що й модалки (zIndex 200), тож лежить ПІД ними */}
        <InstallBanner theme={theme}/>
      </div>
      {needRefresh && (
        <div className={`update-banner${isUpdating ? ' update-banner--loading' : ''}`} onClick={updateServiceWorker}>
          {isUpdating
            ? <><span className="update-spinner" /> Оновлення...</>
            : <>Доступне оновлення {APP_VERSION} — натисніть щоб оновити</>
          }
        </div>
      )}
      {settingsLoaded && settings.autoSlots && adminUser && <Suspense fallback={null}><AutoSlots settings={settings} bookings={bookings}/></Suspense>}
    </>
    </SettingsGroupProvider>
    </LangContext.Provider>
    </ThemeContext.Provider>
  );
}
