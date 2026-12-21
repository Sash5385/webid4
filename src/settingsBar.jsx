import { RAD } from "./radius.js";
/* eslint-disable react-refresh/only-export-components */
// Кнопки груп Налаштувань у верхньому рядку (TopBar) + іконки розділів.
// Обрана група й «червона крапка» живуть у контексті над App, а не в SettingsView:
// TopBar малює кнопки сам (без порталу) — раніше портал у шапку ламався при зміні вкладки.
import { createContext, useContext, useState } from "react";
import { ThemeContext } from "./theme.js";

// ─── SECTION RAIL ICONS — той самий "3D pillow" стиль іконок, що й у
// BottomNav (App.jsx: makeTabIcons/I3): кольоровий градієнт при активній
// вкладці, темний неактивний фон, глянцевий блік зверху-справа. ───
const SEC_INACTIVE_GR = { dark:"linear-gradient(135deg,#2e3034,#26282c)", kava:"linear-gradient(135deg,#6b3a22,#4a2210)" };
export const SEC_ICON_SVG = {
  schedule:   <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/></>,
  snap:       <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></>,
  restr:      <><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></>,
  queue:      <><circle cx="12" cy="12" r="9"/><path d="M7.5 12.5l3 3 6-6.5"/></>,
  sticky:     <><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.3"/></>,
  auto:       <><path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4 20-7z"/></>,
  surcharges: <><circle cx="12" cy="12" r="9"/><path d="M12 7.5v9M15 9.7c0-1.1-1.2-2-3-2s-3 .9-3 1.9 1.3 1.5 3 1.8c1.7.3 3 .8 3 1.9s-1.2 1.9-3 1.9-3-.9-3-2"/></>,
  push:       <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></>,
  errors:     <><circle cx="12" cy="12" r="9"/><path d="M12 7v6"/><path d="M12 16.5v.01"/></>,
  students:   <><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.3c2.2.6 3.5 2.7 3.5 5.7"/></>,
  service:    <><path d="M14.7 6.3a4 4 0 0 0-5.4 5.2L3 17.8V21h3.2l6.3-6.3a4 4 0 0 0 5.2-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/></>,
  reviews:    <><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></>,
};
export function SecIcon({ id, color, active, isKava, size=34 }) {
  const gr = active ? color : (isKava ? SEC_INACTIVE_GR.kava : SEC_INACTIVE_GR.dark);
  return (
    <div style={{
      width:size, height:size, borderRadius:size*0.3, background:gr,
      display:"inline-flex", alignItems:"center", justifyContent:"center",
      position:"relative", overflow:"hidden", flexShrink:0,
      boxShadow:"-2px 3px 8px rgba(0,0,0,0.4),inset 1px 1px 0 rgba(255,255,255,0.2),inset -1px -1px 0 rgba(0,0,0,0.25)",
    }}>
      <div style={{position:"absolute",top:0,right:0,width:"60%",height:"50%",background:"radial-gradient(ellipse at top right,rgba(255,255,255,0.35) 0%,transparent 70%)",pointerEvents:"none"}}/>
      <svg width={size*0.55} height={size*0.55} viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{position:"relative",zIndex:1}}>
        {SEC_ICON_SVG[id]}
      </svg>
    </div>
  );
}

// Групи розділів (5 замість 10). icon — ключ SEC_ICON_SVG; color — ключ кольору теми;
// sections — id розділів у SettingsView, по порядку.
export const SETTINGS_GROUPS = [
  { id:"g_sched",    icon:"schedule",   colorKey:"BLUE",   title:"Розклад",    short:"Розклад",  sections:["schedule","snap","sticky"] },
  { id:"g_students", icon:"students",   colorKey:"PURPLE", title:"Учні",       short:"Учні",     sections:["restr","queue","reviews"] },
  { id:"g_pay",      icon:"surcharges", colorKey:"GOLD",   title:"Оплата",     short:"Оплата",   sections:["surcharges","onlinepay"] },
  { id:"g_notify",   icon:"push",       colorKey:"GREEN",  title:"Сповіщення", short:"Сповіщ.",  sections:["push","auto"] },
  { id:"g_service",  icon:"service",    colorKey:"TEAL",   title:"Сервіс",     short:"Сервіс",   sections:["errors"] },
];

const SettingsGroupContext = createContext(null);

export function useSettingsGroup() {
  const ctx = useContext(SettingsGroupContext);
  // Без провайдера (напр. тестова сторінка) — локальний стан
  const [group, setGroup] = useState("g_sched");
  const [alert, setAlert] = useState(false);
  return ctx || { group, setGroup, alert, setAlert };
}

export function SettingsGroupProvider({ children }) {
  const [group, setGroup] = useState("g_sched");
  const [alert, setAlert] = useState(false);
  return <SettingsGroupContext.Provider value={{ group, setGroup, alert, setAlert }}>{children}</SettingsGroupContext.Provider>;
}

// Рядок кнопок: однакові плитки на всю ширину, іконка + короткий підпис.
// Червона крапка на «Сервісі» — свіжі помилки / збій бекапу (alert ставить SettingsView).
export function SettingsGroupBar({ isKava }) {
  const theme = useContext(ThemeContext);
  const { GREEN, RED, SURF_LO, BORDER, DIM } = theme;
  const { group, setGroup, alert } = useSettingsGroup();
  return (
    <div style={{ display:"flex", alignItems:"center", gap:5, minWidth:0, flex:1 }}>
      {SETTINGS_GROUPS.map(g => {
        const on = group === g.id;
        return (
          <button key={g.id} onClick={() => setGroup(g.id)} title={g.title} aria-label={g.title} aria-pressed={on} style={{
            flex:"1 1 0", minWidth:0, height:40, padding:"3px 0 2px", boxSizing:"border-box",
            display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", gap:2,
            background: on ? `color-mix(in srgb, ${GREEN} 20%, ${SURF_LO})` : SURF_LO,
            border:`1px solid ${on ? `color-mix(in srgb, ${GREEN} 55%, transparent)` : BORDER}`,
            cursor:"pointer", borderRadius:RAD.sm, fontFamily:"inherit",
          }}>
            <span style={{ position:"relative", display:"flex", flexShrink:0 }}>
              <SecIcon id={g.icon} color={theme[g.colorKey]} active={on} isKava={isKava} size={22}/>
              {g.id === "g_service" && alert && <span style={{ position:"absolute", top:-2, right:-3, width:8, height:8, borderRadius:"50%", background:RED, boxShadow:`0 0 6px ${RED}` }}/>}
            </span>
            <span style={{ fontSize:9, fontWeight:800, lineHeight:1, color: on ? GREEN : DIM, maxWidth:"100%", overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{g.short}</span>
          </button>
        );
      })}
    </div>
  );
}
