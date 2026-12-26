import { RAD } from "../radius.js";
import { plural } from "../lessonMerge.js";
import { useState, useContext, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { ref, get, update, remove, onValue } from "firebase/database";
import { db, auth } from "../firebase";
import { LangContext } from "../App";
import { APP_VERSION } from "../version.js";
import { LogoutButton } from "../logout.jsx";
import { UI_SCALES, readUiScale, setUiScale } from "../uiScale.js";
import { ThemeContext, plaqueInk } from "../theme.js";
import { UICss, useFX } from "../ui";
import { createT } from "../lang";
import { useMosaicSwitch, MosaicOverlay } from "../mosaic";
import { dbFail } from "../errorReporter.js";
import { SecIcon, SETTINGS_GROUPS, useSettingsGroup } from "../settingsBar.jsx";
import { PaidCancelledList, PackagesEditor, StudentPackagesList } from "./lessonPayment.jsx";

const DAY_NAMES = ["Пн","Вт","Ср","Чт","Пт","Сб","Нд"];

// ─── MODULE-LEVEL ATOMS (stable references → no remount on settings change) ───

function Toggle({ on, onChange, color }) {
  const { ACCENT, SURF_LO, BG_DEEP, SI } = useContext(ThemeContext);
  const { shade } = useFX();
  const c = color || ACCENT;
  return (
    <div onClick={()=>onChange(!on)} style={{
      width:44,height:24,borderRadius:RAD.full,cursor:"pointer",position:"relative",
      background:on?`linear-gradient(145deg,color-mix(in srgb,${c} 85%,#fff),${c})`:`linear-gradient(145deg,${SURF_LO},${BG_DEEP})`,
      boxShadow:on?`0 0 8px ${c}44`:SI,transition:"background .2s",flexShrink:0,
    }}>
      <div style={{
        position:"absolute",top:3,left:on?21:3,width:18,height:18,borderRadius:RAD.full,
        background:"linear-gradient(135deg,#fff,#ddd)",
        boxShadow:`0 1px 4px ${shade(0.4)}`,transition:"left .2s",
      }}/>
    </div>
  );
}

function SmallToggle({ on, onChange, color }) {
  const { ACCENT, SURF_LO, BG_DEEP, SI, FOG, SURF_HI, BORDER, DIM, BTN_GRAD } = useContext(ThemeContext);
  const { shade } = useFX();
  const c = color || ACCENT;
  if (FOG) return (
    <div onClick={()=>onChange(!on)} style={{width:38,height:22,borderRadius:RAD.full,cursor:"pointer",position:"relative",flexShrink:0,transition:"background .2s",
      background:on?(BTN_GRAD||ACCENT):SURF_HI,border:`1px solid ${on?"transparent":BORDER}`}}>
      <div style={{position:"absolute",top:2,left:on?18:2,width:16,height:16,borderRadius:"50%",background:on?"#fff":DIM,transition:"left .2s"}}/>
    </div>
  );
  return (
    <div onClick={()=>onChange(!on)} style={{
      width:32,height:18,borderRadius:RAD.full,cursor:"pointer",position:"relative",
      background:on?`linear-gradient(145deg,color-mix(in srgb,${c} 85%,#fff),${c})`:`linear-gradient(145deg,${SURF_LO},${BG_DEEP})`,
      boxShadow:on?`0 0 6px ${c}44`:SI,transition:"background .2s",flexShrink:0,
    }}>
      <div style={{
        position:"absolute",top:2,left:on?16:2,width:14,height:14,borderRadius:RAD.full,
        background:"linear-gradient(135deg,#fff,#ddd)",
        boxShadow:`0 1px 3px ${shade(0.4)}`,transition:"left .2s",
      }}/>
    </div>
  );
}

export function NumInput({ value, onChange, min=0, max=999, suffix="", step=1, compact }) {
  const { BG_DEEP, SURF_HI, SURFACE, TEXT, SO, SI, FOG, ACC_HI } = useContext(ThemeContext);
  const bs = compact ? 22 : 26;
  if (FOG) {
    const fb = { width:36,height:36,border:"none",cursor:"pointer",background:"transparent",color:ACC_HI,fontSize:18,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,padding:0 };
    return (
      <div style={{display:"flex",alignItems:"center",background:SURF_HI,borderRadius:RAD.md}}>
        <button onClick={()=>onChange(Math.max(min,value-step))} style={fb}>−</button>
        <span style={{fontSize:14,fontWeight:700,color:TEXT,minWidth:54,textAlign:"center"}}>{value}{suffix}</span>
        <button onClick={()=>onChange(Math.min(max,value+step))} style={fb}>+</button>
      </div>
    );
  }
  return (
    <div style={{display:"flex",alignItems:"center",gap:4,background:BG_DEEP,borderRadius:RAD.sm,boxShadow:SI,padding: compact ? "3px 5px" : "4px 6px"}}>
      <button onClick={()=>onChange(Math.max(min,value-step))} style={{
        width:bs,height:bs,borderRadius:RAD.xs,border:"none",cursor:"pointer",
        background:`linear-gradient(145deg,${SURF_HI},${SURFACE})`,color:TEXT,fontSize:compact?12:14,
        display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,boxShadow:SO,
      }}>−</button>
      <span style={{fontSize:compact?11:13,fontWeight:700,color:TEXT,minWidth:compact?26:32,textAlign:"center"}}>
        {value}{suffix}
      </span>
      <button onClick={()=>onChange(Math.min(max,value+step))} style={{
        width:bs,height:bs,borderRadius:RAD.xs,border:"none",cursor:"pointer",
        background:`linear-gradient(145deg,${SURF_HI},${SURFACE})`,color:TEXT,fontSize:compact?12:14,
        display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,boxShadow:SO,
      }}>+</button>
    </div>
  );
}

function Radio({ on, onChange }) {
  const { ACCENT, FAINT } = useContext(ThemeContext);
  return (
    <div onClick={onChange} style={{
      width:20,height:20,borderRadius:RAD.full,cursor:"pointer",flexShrink:0,
      border:`2px solid ${on?ACCENT:FAINT}`,
      background:on?ACCENT:"transparent",
      boxShadow:on?`0 0 8px ${ACCENT}55`:"none",
      transition:"all .15s",
    }}/>
  );
}

function Row({ label, hint, children, last, color, compact }) {
  const PK = plaqueInk(useContext(ThemeContext));
  const { BG_DEEP, ACCENT, FOG, TEXT, DIM } = useContext(ThemeContext);
  const c = color || ACCENT;
  if (FOG) return (
    <div className="fog-row" style={{display:"flex",flexWrap:"wrap",alignItems:"center",justifyContent:"space-between",gap:12,minHeight:56,padding:"9px 0"}}>
      <div style={{flex:"1 1 140px",minWidth:0}}>
        <div style={{fontSize:14,fontWeight:600,color:TEXT}}>{label}</div>
        {hint && <div style={{fontSize:11.5,color:DIM,marginTop:2,lineHeight:1.35}}>{hint}</div>}
      </div>
      <div style={{flexShrink:0,marginLeft:"auto"}}>{children}</div>
    </div>
  );
  return (
    <div style={{
      display:"flex",flexWrap:"wrap",alignItems:"center",justifyContent:"space-between",gap:12,
      padding: compact ? "6px 10px" : "9px 12px",
      borderRadius:RAD.sm,
      background:`linear-gradient(135deg,color-mix(in srgb,${c} 42%,${BG_DEEP}) 0%,${BG_DEEP} 100%)`,
      border:`1px solid color-mix(in srgb,${c} 35%,transparent)`,
      marginBottom: last ? 0 : (compact ? 4 : 6),
    }}>
      <div style={{flex:"1 1 140px",minWidth:0}}>
        <div style={{fontSize:compact?12:13,fontWeight:700,color:PK.main}}>{label}</div>
        {hint && <div style={{fontSize:compact?9:10,color:PK.sub,marginTop:compact?1:2,lineHeight:1.35}}>{hint}</div>}
      </div>
      <div style={{flexShrink:0,marginLeft:"auto"}}>{children}</div>
    </div>
  );
}

// Кнопка «Заповнити зараз»: одразу запускає автовідкриття слотів (AutoSlots слухає подію) і показує підсумок
function AutoSlotsRunButton() {
  const { BORDER, TEXT, DIM } = useContext(ThemeContext);
  const [state, setState] = useState("idle"); // idle | busy | msg
  const [msg, setMsg] = useState("");
  const run = () => {
    setState("busy");
    let answered = false;
    const done = (r) => {
      answered = true;
      setMsg(!r ? "Немає відповіді — оновіть сторінку й повторіть" : r.error ? `Помилка: ${r.error}` : r.busy ? "Вже виконується — зачекайте кілька секунд" : r.days || r.removed ? `Готово: оновлено днів — ${r.days}, прибрано вільних слотів — ${r.removed}` : "Усе вже заповнено — нових днів немає");
      setState("msg");
      setTimeout(() => setState("idle"), 6000);
    };
    window.dispatchEvent(new CustomEvent("autoslots-run", { detail: { cb: done } }));
    setTimeout(() => { if (!answered) done(null); }, 15000);
  };
  return (
    <div style={{marginBottom:6}}>
      <button onClick={run} disabled={state==="busy"} style={{width:"100%",minHeight:44,padding:"10px",borderRadius:RAD.md,cursor:state==="busy"?"default":"pointer",background:"transparent",border:`1px solid ${BORDER}`,color:TEXT,fontSize:13,fontWeight:700,fontFamily:"inherit",opacity:state==="busy"?0.6:1}}>
        {state==="busy" ? "Заповнюю…" : "⚡ Заповнити зараз"}
      </button>
      {state==="msg" && <div style={{fontSize:11,color:DIM,marginTop:4,textAlign:"center"}}>{msg}</div>}
    </div>
  );
}

function RowBlock({ label, hint, children, last, color }) {
  const PK = plaqueInk(useContext(ThemeContext));
  const { BG_DEEP, ACCENT, FOG, TEXT, DIM } = useContext(ThemeContext);
  const c = color || ACCENT;
  if (FOG) return (
    <div className="fog-row" style={{padding:"9px 0"}}>
      <div style={{fontSize:14,fontWeight:600,color:TEXT}}>{label}</div>
      {hint && <div style={{fontSize:11.5,color:DIM,marginTop:2,lineHeight:1.35}}>{hint}</div>}
      <div style={{marginTop:8}}>{children}</div>
    </div>
  );
  return (
    <div style={{
      padding:"9px 12px", borderRadius:RAD.sm,
      background:`linear-gradient(135deg,color-mix(in srgb,${c} 42%,${BG_DEEP}) 0%,${BG_DEEP} 100%)`,
      border:`1px solid color-mix(in srgb,${c} 55%,transparent)`,
      backgroundClip:"padding-box",
      marginBottom: last ? 0 : 6,
    }}>
      <div style={{fontSize:13,fontWeight:700,color:PK.main,marginBottom:hint?2:8}}>{label}</div>
      {hint && <div style={{fontSize:10,color:PK.sub,marginBottom:8,lineHeight:1.35}}>{hint}</div>}
      {children}
    </div>
  );
}

// «1 хвилина», «2 хвилини», «5 хвилин», «11 хвилин», «21 хвилина» (англ. — min)
function minWord(n, uk = true) {
  const v = Math.abs(Math.round(Number(n) || 0));
  if (!uk) return `${v} min`;
  const d = v % 10, h = v % 100;
  const w = d === 1 && h !== 11 ? "хвилина" : d >= 2 && d <= 4 && (h < 12 || h > 14) ? "хвилини" : "хвилин";
  return `${v} ${w}`;
}

function Chip({ label, active, onClick, equal, cell }) {
  // cell — комірка рівної сітки: на всю ширину колонки, вузькі бокові відступи, текст в один рядок по центру
  const eq = cell ? {width:"100%",minWidth:0,paddingLeft:4,paddingRight:4,whiteSpace:"nowrap",textAlign:"center"} : equal ? {flex:"1 1 0",minWidth:0} : null;
  const { ACC_HI, ACCENT, SURF_HI, SURFACE, DIM, SO, FOG, BORDER, BTN_TX } = useContext(ThemeContext);
  if (FOG) return (
    <button onClick={onClick} style={{flex:"1 1 auto",padding:"9px 13px",...eq,borderRadius:RAD.full,cursor:"pointer",fontSize:12,fontWeight:600,fontFamily:"inherit",
      border:`1px solid ${active?"transparent":BORDER}`,background:active?`linear-gradient(145deg,${ACC_HI},${ACCENT})`:SURFACE,color:active?BTN_TX:DIM}}>{label}</button>
  );
  return (
    <button onClick={onClick} style={{
      padding:"6px 12px",...eq,borderRadius:RAD.sm,border:"none",cursor:"pointer",fontSize:11,fontWeight:700,
      background:active?`linear-gradient(145deg,${ACC_HI},${ACCENT})`:`linear-gradient(145deg,${SURF_HI},${SURFACE})`,
      color:active?"#fff":DIM,boxShadow:active?"none":SO,
    }}>{label}</button>
  );
}

function Info({ title, text, color }) {
  const { BLUE, DIM } = useContext(ThemeContext);
  const c = color || BLUE;
  return (
    <div style={{
      background:`linear-gradient(145deg,${c}0d,${c}05)`,
      border:`1px solid ${c}30`,
      borderRadius:RAD.sm,padding:"10px 12px",marginTop:2,marginBottom:10,
    }}>
      <div style={{fontSize:11,fontWeight:700,color:c,marginBottom:4}}>💡 {title}</div>
      <div style={{fontSize:11,color:DIM,lineHeight:1.6,whiteSpace:"pre-line"}}>{text}</div>
    </div>
  );
}

// Список часу: тап по часу відкриває вибір зі списку (крок — з налаштувань)
function TimeListSheet({ loM, hiM, sm, curM, onPick, onClose }) {
  const { TEXT, FAINT, GREEN, BG_DEEP, SURF_HI } = useContext(ThemeContext);
  const selRef = useRef(null);
  const items = [];
  const st = (hiM - loM) / sm > 300 ? 5 : sm;              // дрібний крок (1 хв) → список по 5 хв, щоб не роздувати його
  for (let m = Math.ceil(loM / st) * st; m <= hiM; m += st) items.push(m);
  if (!items.includes(curM)) { items.push(curM); items.sort((a, b) => a - b); }
  useEffect(() => { selRef.current?.scrollIntoView({ block: "center" }); }, []);
  const fm = m => `${String(Math.floor(m / 60)).padStart(2,"0")}:${String(m % 60).padStart(2,"0")}`;
  return createPortal(
    <div onClick={onClose} style={{position:"fixed",inset:0,zIndex:2000,background:"rgba(0,0,0,.55)",display:"flex",alignItems:"flex-end",justifyContent:"center"}}>
      <div onClick={e=>e.stopPropagation()} style={{width:"100%",maxWidth:420,maxHeight:"55vh",overflowY:"auto",background:BG_DEEP,borderRadius:"20px 20px 0 0",padding:"8px 10px calc(12px + env(safe-area-inset-bottom))",boxShadow:"0 -8px 30px rgba(0,0,0,.5)"}}>
        {items.map(m => {
          const on = m === curM;
          return (
            <button key={m} ref={on ? selRef : null} onClick={()=>{ onPick(m); onClose(); }} style={{
              display:"block",width:"100%",height:44,border:"none",cursor:"pointer",borderRadius:RAD.sm,marginBottom:2,
              fontSize:on?20:17,fontWeight:on?800:600,fontVariantNumeric:"tabular-nums",
              background:on?`color-mix(in srgb,${GREEN} 28%,${SURF_HI||BG_DEEP})`:"transparent",color:on?TEXT:FAINT,
            }}>{fm(m)}</button>
          );
        })}
      </div>
    </div>,
    document.body
  );
}

function TimeInput({ value, onChange, min=0, max=24, step=1/60, compact=false }) {
  const [open, setOpen] = useState(false);
  const { BG_DEEP, TEXT, FAINT, SI, FOG, SURF_HI } = useContext(ThemeContext);
  const tm = Math.round((Number(value) || 0) * 60);        // хвилини від півночі — точність 1 хв
  const minM = Math.round(min * 60), maxM = Math.round(max * 60);
  const disp = `${String(Math.floor(tm / 60)).padStart(2,"0")}:${String(tm % 60).padStart(2,"0")}`;
  const setM = (n) => onChange(Math.min(maxM, Math.max(minM, n)) / 60);
  // Утримання ‹ › повторює крок із прискоренням: по одній хвилині тапати довго
  const sm = Math.max(1, Math.round(step * 60));            // крок ‹ › у хвилинах (налаштовується в «Графіку»)
  const hold = useRef(null);
  const stop = () => { clearTimeout(hold.current); hold.current = null; };
  const start = (dir) => {
    let cur = sm > 1 ? Math.round(tm / sm) * sm : tm, n = 0;
    const step = () => { cur = Math.min(maxM, Math.max(minM, cur + dir * sm)); onChange(cur / 60); };
    const loop = () => { step(); n++; hold.current = setTimeout(loop, n > 12 ? 40 : 120); };
    step(); hold.current = setTimeout(loop, 400); // перший крок одразу, повтор — лише при утриманні
  };
  useEffect(() => stop, []);
  const bW = compact ? 14 : 32;
  const bH = compact ? 20 : 38;
  const fS = compact ? 11 : 22;
  const dW = compact ? 28 : 64;
  const dS = compact ? 9 : 18;
  const btn = (dir, ch) => (
    <button onPointerDown={e=>{ e.preventDefault(); start(dir); }} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop}
      style={{width:bW,height:bH,border:"none",cursor:"pointer",background:"transparent",color:FAINT,fontSize:fS,padding:0,lineHeight:1,touchAction:"none"}}>{ch}</button>
  );
  return (
    <>
    <div style={{display:"flex",alignItems:"center",background:FOG?SURF_HI:BG_DEEP,borderRadius:FOG?RAD.md:RAD.xs,boxShadow:FOG?"none":SI,overflow:"hidden"}}>
      {btn(-1,"‹")}
      <button onClick={()=>setOpen(true)} style={{fontSize:dS,fontWeight:700,color:TEXT,minWidth:dW,textAlign:"center",cursor:"pointer",border:"none",background:"transparent",padding:0,alignSelf:"stretch"}}>{disp}</button>
      {btn(1,"›")}
    </div>
    {open && <TimeListSheet loM={minM} hiM={maxM} sm={sm} curM={tm} onPick={m=>setM(m)} onClose={()=>setOpen(false)}/>}
    </>
  );
}

const toMin = (x) => Math.round(Number(x) * 60);          // години (можуть бути дробові) → хвилини, без похибки float

// Старти слотів дня — та сама логіка, що й у генерації слотів (id4drive-admin):
// крок 60 хв, слот, що перетинає обід, пропускається, після обіду сітка йде від його кінця.
function daySlotStarts(d) {
  const lS = (d.lunchStart ?? 12) * 60, lE = (d.lunchEnd ?? 13) * 60;
  const useL = !!d.lunchEnabled && lE > lS;
  const out = [];
  let after = false;
  for (let m = d.start * 60; m < d.end * 60; m += 60) {
    if (useL && m < lE && m + 60 > lS) { m = lE - 60; after = true; continue; }
    if (after && m + 60 > d.end * 60) break;
    out.push(m);
  }
  return out;
}

function WeekScheduleEditor({ weekSchedule, updDay, setWeek, step = 5, setStep }) {
  const PK = plaqueInk(useContext(ThemeContext));
  const { BG_DEEP, SURF_HI, SURFACE, TEXT, DIM, FAINT, GREEN, RED, GOLD, ACCENT, SO } = useContext(ThemeContext);
  const [sel, setSel] = useState(0);
  const day = weekSchedule[sel];
  const lS = day.lunchStart ?? 12, lE = day.lunchEnd ?? 13;
  const fmt = x => { const m = Math.round(x * 60); return `${String(Math.floor(m / 60)).padStart(2,"0")}:${String(m % 60).padStart(2,"0")}`; };
  const r1 = x => Math.round(x * 10) / 10; // 7.666… → 7.7
  const hrs = d => d.enabled ? r1(Math.max(0, d.end - d.start - (d.lunchEnabled ? Math.max(0, (d.lunchEnd ?? 13) - (d.lunchStart ?? 12)) : 0))) : 0;
  const total = r1(weekSchedule.reduce((s, d) => s + hrs(d), 0));
  const pct = x => `${(Math.max(0, Math.min(24, x)) / 24) * 100}%`;
  const slots = day.enabled ? daySlotStarts(day) : [];
  const gaps = [];
  slots.forEach((m, i) => {
    const nx = slots[i + 1];
    if (nx == null) return;
    const g0 = m + 60;
    // сам обід — не «прогалина»: вільним лишається лише відрізок до початку обіду
    const g1 = day.lunchEnabled && lS * 60 >= g0 && lS * 60 < nx ? lS * 60 : nx;
    if (g1 - g0 >= 30) gaps.push([g0, g1]);
  });
  const copyAll = () => setWeek(weekSchedule.map(d => d.enabled
    ? {...d, start: day.start, end: day.end, lunchEnabled: !!day.lunchEnabled, lunchStart: lS, lunchEnd: lE}
    : d));
  return (
    <div style={{paddingTop:10}}>
      <div style={{fontSize:11,color:PK.main,letterSpacing:1.2,textTransform:"uppercase",marginBottom:10,textAlign:"center"}}>Тижневий шаблон</div>
      <div style={{display:"flex",gap:5,marginBottom:10}}>
        {DAY_NAMES.map((n, i) => {
          const d = weekSchedule[i];
          const col = d.enabled ? GREEN : RED;
          const on = i === sel;
          return (
            <button key={i} onClick={()=>setSel(i)} style={{
              flex:1,minWidth:0,padding:"9px 0 8px",borderRadius:RAD.md,cursor:"pointer",
              display:"flex",flexDirection:"column",alignItems:"center",gap:2,
              background:on
                ?`linear-gradient(160deg,color-mix(in srgb,${col} 70%,#fff),${col})`
                :`linear-gradient(160deg,color-mix(in srgb,${col} ${d.enabled?28:16}%,${BG_DEEP}),${BG_DEEP})`,
              border:`1px solid color-mix(in srgb,${col} ${on?90:30}%,transparent)`,
              boxShadow:on?`0 4px 14px color-mix(in srgb,${col} 45%,transparent)`:"none",
              transform:on?"translateY(-2px)":"none",transition:"all .15s",
            }}>
              <span style={{fontSize:14,fontWeight:800,color:on?"#0b1a08":d.enabled?"#fff":FAINT}}>{n}</span>
              <span style={{fontSize:10,fontWeight:700,color:on?"#0b1a08":FAINT}}>{d.enabled ? `${hrs(d)}г` : "—"}</span>
            </button>
          );
        })}
      </div>
      <div style={{borderRadius:RAD.lg,padding:"14px 10px 12px",background:`linear-gradient(160deg,${SURF_HI},${SURFACE})`,boxShadow:SO,
        border:"1px solid rgba(255,255,255,.06)"}}>
        <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"0 4px"}}>
          <div>
            <div style={{fontSize:day.enabled?28:20,fontWeight:800,color:day.enabled?TEXT:FAINT,letterSpacing:-.5,lineHeight:1.1}}>
              {day.enabled ? <>{fmt(day.start)} <span style={{color:GREEN}}>→</span> {fmt(day.end)}</> : "Вихідний день"}
            </div>
            <div style={{fontSize:12,color:DIM,marginTop:3}}>
              {DAY_NAMES[sel]}{day.enabled ? ` · ${hrs(day)} год роботи${day.lunchEnabled?` · перерва ${fmt(lS)}–${fmt(lE)}`:""}` : ""}
            </div>
          </div>
          <Toggle color={day.enabled?GREEN:RED} on={day.enabled} onChange={v=>updDay(sel,{enabled:v})}/>
        </div>
        {day.enabled && (<>
          <div style={{marginTop:10}}>
            <Row compact label="Початок"><TimeInput value={day.start} onChange={v=>updDay(sel,{start:v})} min={0} max={day.end-step/60} step={step/60}/></Row>
            <Row compact label="Кінець"><TimeInput value={day.end} onChange={v=>updDay(sel,{end:v})} min={day.start+step/60} max={24} step={step/60}/></Row>
          </div>
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginTop:14,padding:"11px 12px",borderRadius:RAD.md,
            background:`linear-gradient(135deg,color-mix(in srgb,${GOLD} 22%,${BG_DEEP}),${BG_DEEP})`,border:`1px solid color-mix(in srgb,${GOLD} 35%,transparent)`}}>
            <span style={{fontSize:15,fontWeight:800,color:TEXT}}>🍽 Перерва{day.lunchEnabled?` · ${fmt(lS)}–${fmt(lE)}`:""}</span>
            <Toggle color={day.lunchEnabled?GREEN:RED} on={!!day.lunchEnabled} onChange={v=>updDay(sel,{lunchEnabled:v})}/>
          </div>
          {day.lunchEnabled && (
            <div style={{marginTop:8}}>
              <Row compact label="Перерва з" color={GOLD}><TimeInput value={lS} onChange={v=>updDay(sel,{lunchStart:v})} min={0} max={lE-step/60} step={step/60}/></Row>
              <Row compact label="Перерва до" color={GOLD}><TimeInput value={lE} onChange={v=>updDay(sel,{lunchEnd:v})} min={lS+step/60} max={24} step={step/60}/></Row>
            </div>
          )}
          <div style={{marginTop:14,padding:"0 4px"}}>
            <div style={{fontSize:11,fontWeight:800,letterSpacing:1.2,color:DIM,marginBottom:6}}>СЛОТИ ДНЯ · {slots.length}</div>
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(64px,1fr))",gap:5}}>
              {slots.map(m => (
                <span key={m} style={{textAlign:"center",fontSize:12,fontWeight:800,padding:"4px 8px",borderRadius:RAD.sm,color:TEXT,
                  background:`color-mix(in srgb,${GREEN} 18%,${BG_DEEP})`,border:`1px solid color-mix(in srgb,${GREEN} 35%,transparent)`}}>{fmt(m/60)}</span>
              ))}
            </div>
            {gaps.map((g, i) => (
              <div key={i} style={{fontSize:11,color:GOLD,marginTop:6}}>⚠ {fmt(g[0]/60)}–{fmt(g[1]/60)} без слота (не вміщається урок 1 год)</div>
            ))}
          </div>
        </>)}
      </div>
      {day.enabled && (
        <button onClick={copyAll} style={{width:"100%",marginTop:10,padding:"13px",borderRadius:RAD.md,cursor:"pointer",fontSize:13,fontWeight:800,
          color:"#fff",background:`linear-gradient(135deg,color-mix(in srgb,${ACCENT} 80%,#000),${ACCENT})`,border:"none",
          boxShadow:`0 4px 14px color-mix(in srgb,${ACCENT} 35%,transparent)`}}>
          Копіювати {DAY_NAMES[sel]} на всі робочі дні
        </button>
      )}
      <div style={{textAlign:"center",fontSize:12,color:DIM,marginTop:10}}>Усього <b style={{color:TEXT}}>{total} год</b> на тиждень</div>
    </div>
  );
}

// ─── MAIN ────────────────────────────────────────────────────────
export default function SettingsView({ settings, setSettings }) {
  const [uiScale, setUiScaleLocal] = useState(readUiScale);
  const { BG_DEEP, SURF_HI, SURFACE, SURF_LO, BORDER, TEXT, DIM, FAINT, ACCENT, ACC_HI, GREEN, BLUE, PURPLE, GOLD, RED, TEAL, SO, SI, SHEET } = useContext(ThemeContext);
  const lang = useContext(LangContext);
  const t = createT(lang);
  const isKava = settings?.theme === "light";

  // Внутрішній діалог підтвердження / повідомлення замість window.confirm/alert
  // (системні діалоги в PWA на iOS виглядають чужорідно і можуть блокуватись).
  const [dlg, setDlg] = useState(null); // { text, confirm, resolve }
  const askConfirm = (text) => new Promise(resolve => setDlg({ text, confirm: true, resolve }));
  const closeDlg = (v) => { dlg?.resolve?.(v); setDlg(null); };

  const css = `
input[type=range]{-webkit-appearance:none;appearance:none;width:100%;height:4px;border-radius:2px;background:${BG_DEEP};outline:none;box-shadow:${SI}}
input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:18px;height:18px;border-radius:var(--r-full);background:linear-gradient(145deg,${ACC_HI},${ACCENT});cursor:pointer;box-shadow:0 2px 6px rgba(255,90,60,0.5)}
select{color-scheme:${isKava?"light":"dark"}}
`;
  const upd = (k, v) => setSettings(s=>({...s,[k]:v}));

  // ── weekSchedule helpers ──────────────────────────────────────
  const weekSchedule = settings.weekSchedule || DAY_NAMES.map((_,i) => ({
    enabled: i < 6, start: i===5?10:9, end: i===5?15:18,
    lunchEnabled: i<5, lunchStart:12, lunchEnd:13,
  }));
  const updDay = (i, patch) => upd("weekSchedule", weekSchedule.map((d,idx) => idx===i ? {...d,...patch} : d));

  const queueMode = settings.queueAutoFifo ? "fifo" : settings.queueBroadcast ? "broadcast" : "manual";
  const setQueueMode = m => setSettings(s=>({
    ...s,
    queueAutoFifo:    m==="fifo",
    queueBroadcast:   m==="broadcast",
    queueManual:      m==="manual",
  }));

  const reminders = settings.autoReminders || [
    {enabled:true, hoursBefore:24},
    {enabled:true, hoursBefore:2},
    {enabled:false,hoursBefore:1},
  ];
  const updReminder = (idx, patch) => upd("autoReminders", reminders.map((r,i)=>i===idx?{...r,...patch}:r));

  // Обрана група — у спільному контексті (кнопки малює TopBar у App.jsx, settingsBar.jsx)
  const { group: active, setGroup: setActive, setAlert } = useSettingsGroup();
  // Розгорнуті розділи всередині групи (за замовчуванням — перший розділ групи)
  const [openSecs, setOpenSecs] = useState({});
  const [showHint, setShowHint] = useState(false);

  // ── оцінки уроків від учнів (приватні: bookings/{uid}/{id}/rating + ratingComment) ──
  const [lessonRatings, setLessonRatings] = useState([]);
  const [showAllRatings, setShowAllRatings] = useState(false);
  useEffect(() => {
    get(ref(db, "bookings")).then(snap => {
      const list = [];
      Object.entries(snap.val() || {}).forEach(([uid, userBks]) => {
        Object.entries(userBks || {}).forEach(([id, b]) => {
          if (b && (Number(b.rating) >= 1 || b.ratingComment)) list.push({ id, uid, ...b });
        });
      });
      list.sort((a, b) => `${b.date || ""} ${b.time || ""}`.localeCompare(`${a.date || ""} ${a.time || ""}`));
      setLessonRatings(list);
    }).catch(dbFail("settings:lessonRatings"));
  }, []);

  // ── відгуки учнів ────────────────────────────────────────────
  const [reviews, setReviews] = useState([]);
  useEffect(() => {
    const r = ref(db, "reviews");
    const handler = onValue(r, snap => {
      const data = snap.val() || {};
      const list = [];
      Object.entries(data).forEach(([uid, userReviews]) => {
        Object.entries(userReviews || {}).forEach(([id, v]) => list.push({ id, uid, ...v }));
      });
      list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      setReviews(list);
    });
    return handler;
  }, []);
  // ── журнал помилок (function reportError → system/errorLog) ──
  const [errorLog, setErrorLog] = useState([]);
  useEffect(() => {
    const r = ref(db, "system/errorLog");
    const handler = onValue(r, snap => {
      const v = snap.val() || {};
      setErrorLog(Object.entries(v).map(([id, e]) => ({ id, ...e, fresh: Date.now() - (e.last || 0) < 86400000 })).sort((a, b) => (b.last || 0) - (a.last || 0)));
    }, () => {});
    return handler;
  }, []);
  // Тост замість системного alert() (той блокує екран і виглядає чужорідно)
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);
  const showToast = (text, kind = "ok") => {
    setToast({ text, kind });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), kind === "err" ? 6000 : 3000);
  };
  // ── резервні копії бази (functions: backupDatabase щодня, backupNow вручну → system/backup) ──
  const [backup, setBackup] = useState(null);
  const [backupBusy, setBackupBusy] = useState("");
  useEffect(() => {
    const r = ref(db, "system/backup");
    const handler = onValue(r, snap => setBackup(snap.val() || {}), () => setBackup({}));
    return handler;
  }, []);
  const backupFetch = async (url, opts = {}) => {
    const token = await auth.currentUser?.getIdToken();
    return fetch(url, { ...opts, headers: { ...(opts.headers || {}), Authorization: `Bearer ${token}` } });
  };
  const runBackupNow = async () => {
    setBackupBusy("now");
    try {
      const r = await backupFetch("/api/backup-now", { method: "POST" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) showToast("Не вдалося зробити бекап: " + (j.error || r.status), "err");
      else showToast("Бекап створено ✓");
    } catch (e) { showToast("Помилка мережі: " + (e?.message || e), "err"); }
    setBackupBusy("");
  };
  const downloadBackup = async (file) => {
    setBackupBusy(file);
    try {
      const r = await backupFetch(`/api/backup-download?file=${encodeURIComponent(file)}`);
      if (!r.ok) throw new Error(String(r.status));
      const blob = await r.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = file.split("/").pop();
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch (e) { showToast("Не вдалося завантажити: " + (e?.message || e), "err"); }
    setBackupBusy("");
  };
  // ── зведення плавності тренажера: звіти «[Тренажер] Повільно: …» з журналу, згруповані за пристроєм ──
  const trainerPerf = (() => {
    const by = {};
    for (const e of errorLog) {
      const m = /^\[Тренажер\] Повільно: ~(\d+) кадрів\/с, довгих кадрів ~(\d+)%, якість ([^,]+), (.+?)(?: · фізика ([\d.]+) мс, малювання ([\d.]+) мс, решта ([\d.]+) мс(?:, відеокарта ([\d.]+|—)(?: мс)?)?)?(?: · авто: Низька)?$/.exec(e.message || "");
      if (!m) continue;
      const d = by[m[4]] || (by[m[4]] = { device: m[4], n: 0, fps: 0, long: 0, q: new Set(), gpu: [], cpu: [], last: 0 });
      const k = e.count || 1;
      d.n += k; d.fps += +m[1] * k; d.long += +m[2] * k; d.q.add(m[3]); d.last = Math.max(d.last, e.last || 0);
      if (m[5]) d.cpu.push(+m[5] + +m[6] + +m[7]);
      if (m[8] && m[8] !== "—") d.gpu.push(+m[8]);
    }
    const avg = a => a.length ? (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : "—";
    return Object.values(by).map(d => ({ ...d, fps: Math.round(d.fps / d.n), long: Math.round(d.long / d.n), q: [...d.q].join(", "), cpu: avg(d.cpu), gpu: avg(d.gpu) })).sort((a, b) => b.n - a.n);
  })();
  const copyErrorsReport = async () => {
    const text = errorLog.slice(0, 20).map((e, i) =>
      `#${i + 1} [${e.app === "client" ? "учень" : e.app === "server" ? "сервер" : "адмінка"}] ×${e.count || 1} ${e.message}\n  версія: ${e.version || "?"} · сторінка: ${e.url || "?"} · востаннє: ${new Date(e.last).toLocaleString("uk-UA")}\n  браузер: ${e.ua || "?"}${e.stack ? `\n  stack:\n${String(e.stack).split("\n").slice(0, 8).map(l => "    " + l).join("\n")}` : ""}`
    ).join("\n\n");
    try { await navigator.clipboard.writeText(text); }
    catch {
      const ta = document.createElement("textarea");
      ta.value = text; ta.style.cssText = "position:fixed;opacity:0"; document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); } catch { /* ignore */ }
      document.body.removeChild(ta);
    }
    showToast("Скопійовано помилки (до 20 останніх). Вставте в чат із Claude.");
  };
  const toggleReviewHidden = (review) => {
    update(ref(db, `reviews/${review.uid}/${review.id}`), { status: review.status === "hidden" ? "approved" : "hidden" }).catch(dbFail("settings:537"));
  };

  const [installPrompt, setInstallPrompt] = useState(null);
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    setInstalled(window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true);
    const handleBeforeInstall = (e) => { e.preventDefault(); setInstallPrompt(e); };
    const handleInstalled = () => { setInstallPrompt(null); setInstalled(true); };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);
  const handleInstallClick = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(null);
  };


  // Дістає date/startMin/durMin з сирого запису бронювання так само, як це
  // робить основний рендер розкладу (processBookingsRef у ScheduleView) —
  // клієнтські самозаписи мають лише time+durationHours, а не startMin/durMin
  // напряму. БЕЗ цього фолбека будь-яка перевірка "чи покритий цей слот
  // реальним записом" хибно вважає такі записи неіснуючими.
  const deriveBooking = (raw) => {
    if (!raw || !raw.date) return null;
    let startMin = raw.startMin;
    if (startMin == null && raw.time) {
      const [hh, mm] = raw.time.split(":").map(Number);
      if (!Number.isNaN(hh) && !Number.isNaN(mm)) startMin = hh * 60 + mm;
    }
    let durMin = raw.durMin;
    if (!durMin) durMin = raw.durationHours ? raw.durationHours * 60 : (startMin != null ? 60 : null);
    if (startMin == null || !durMin) return null;
    return { date: raw.date, startMin, durMin };
  };
  const collectBookingsByDate = (bookingsRoot) => {
    const bkByDate = {};
    Object.values(bookingsRoot || {}).forEach(userBookings => {
      Object.values(userBookings || {}).forEach(raw => {
        if (!raw || raw.status === "cancelled") return;
        const b = deriveBooking(raw);
        if (!b) return;
        (bkByDate[b.date] || (bkByDate[b.date] = [])).push(b);
      });
    });
    return bkByDate;
  };

  // Одноразова ручна очистка "осиротілих" зайнятих слотів — timeslots-документи
  // з available:false, що лишились у базі без жодного реального активного
  // запису, що їх покриває (залишки після тестів перетягування слотів тощо).
  // Навмисно блоковані (adminBlocked/vipOnly/surcharge) слоти не чіпаємо —
  // це не артефакти, а свідомо виставлені стани.
  const [cleaning, setCleaning] = useState(false);
  const [cleanResult, setCleanResult] = useState(null);
  const runCleanupOrphanedSlots = async () => {
    if (!(await askConfirm("Видалити всі \"зайняті\" слоти в базі, які не належать жодному активному запису? Дію не можна скасувати."))) return;
    setCleaning(true);
    setCleanResult(null);
    try {
      const [timeslotsSnap, bookingsSnap] = await Promise.all([
        get(ref(db, "timeslots")),
        get(ref(db, "bookings")),
      ]);
      const timeslots = timeslotsSnap.val() || {};
      const bkByDate = collectBookingsByDate(bookingsSnap.val());
      const updates = {};
      let removed = 0;
      Object.entries(timeslots).forEach(([date, slotMap]) => {
        const dayBk = bkByDate[date] || [];
        Object.entries(slotMap || {}).forEach(([slotId, slot]) => {
          if (!slot || slot.available !== false) return;
          if (slot.adminBlocked || slot.vipOnly || slot.surcharge) return;
          const [h, m] = (slot.time || "").split(":").map(Number);
          if (Number.isNaN(h) || Number.isNaN(m)) return;
          const sMin = h * 60 + m;
          const covered = dayBk.some(b => b.startMin <= sMin && sMin < b.startMin + b.durMin);
          if (!covered) {
            updates[`timeslots/${date}/${slotId}`] = null;
            removed++;
          }
        });
      });
      if (removed > 0) await update(ref(db, "/"), updates);
      setCleanResult(removed);
    } catch {
      setCleanResult("Помилка");
    } finally {
      setCleaning(false);
    }
  };

  // Аварійне відновлення: перезаписує позначки зайнятості (available:false +
  // bookingStart) для КОЖНОГО активного бронювання в базі — виправляє шкоду
  // від попередньої версії кнопки очистки, яка хибно видаляла зайняті слоти
  // клієнтських самозаписів (не мали startMin/durMin напряму). Нічого не
  // видаляє — лише дописує/підтверджує зайнятість, безпечно повторювати.
  // Блок «Сервіс слотів» (Налаштування → Помилки) — згорнутий; статус автозвірки reconcileSlots
  const [slotSvcOpen, setSlotSvcOpen] = useState(false);
  const [slotSvc, setSlotSvc] = useState(null);
  const toggleSlotSvc = () => {
    const open = !slotSvcOpen;
    setSlotSvcOpen(open);
    if (open) get(ref(db, "admin_data/slotReconcile/status")).then(snap => setSlotSvc(snap.val())).catch(() => setSlotSvc(null));
  };
  const [restoring, setRestoring] = useState(false);
  const [restoreResult, setRestoreResult] = useState(null);
  const runRestoreOccupiedMarkers = async () => {
    if (!(await askConfirm("Відновити позначки зайнятості для всіх активних записів у базі?"))) return;
    setRestoring(true);
    setRestoreResult(null);
    try {
      const bookingsSnap = await get(ref(db, "bookings"));
      const bkByDate = collectBookingsByDate(bookingsSnap.val());
      const updates = {};
      let marked = 0;
      Object.entries(bkByDate).forEach(([date, dayBk]) => {
        dayBk.forEach(b => {
          for (let cur = b.startMin; cur < b.startMin + b.durMin; cur += 30) {
            const hh = String(Math.floor(cur / 60)).padStart(2, "0");
            const mm = String(cur % 60).padStart(2, "0");
            updates[`timeslots/${date}/slot${hh}${mm}/available`] = false;
            updates[`timeslots/${date}/slot${hh}${mm}/time`] = `${hh}:${mm}`;
            updates[`timeslots/${date}/slot${hh}${mm}/bookingStart`] = cur === b.startMin;
            marked++;
          }
        });
      });
      if (marked > 0) await update(ref(db, "/"), updates);
      setRestoreResult(marked);
    } catch {
      setRestoreResult("Помилка");
    } finally {
      setRestoring(false);
    }
  };

  const uk = lang !== "en";
  const SECTIONS = [
    { id:"schedule",   icon:"🕐", color:BLUE,   title:t('set.schedule.title'), label:uk?"Графік":"Sched." },
    { id:"snap",       icon:"⏱",  color:TEAL,   title:t('set.snap.title'),     label:uk?"Сітка":"Grid"   },
    { id:"restr",      icon:"🔒", color:RED,    title:t('set.restr.title'),    label:uk?"Ліміти":"Limits" },
    { id:"queue",      icon:"✅", color:GREEN,  title:t('set.queue.title'),    label:uk?"Черга":"Queue"  },
    { id:"sticky",     icon:"📌", color:PURPLE, title:t('set.sticky.title'),   label:uk?"Слоти":"Slots"  },
    { id:"auto",       icon:"📨", color:GOLD,   title:t('set.auto.title'),     label:uk?"Авто":"Auto"    },
    { id:"surcharges", icon:"💰", color:GOLD,   title:"Надбавки",              label:uk?"Збори":"Fees"   },
    { id:"onlinepay",  icon:"💳", color:GOLD,   title:"Онлайн-оплата уроків",  label:"Онлайн"            },
    { id:"push",       icon:"🔔", color:GREEN,  title:"Сповіщення",            label:"Сповіщення"        },
    { id:"reviews",    icon:"⭐", color:GOLD,   title:"Відгуки учнів",         label:"Відгуки"           },
    { id:"errors",     icon:"🐞", color:RED,    title:"Помилки",               label:"Помилки"           },
  ];
  // Вкладки нижньої пігулки: розділи згруповані за задачами (5 замість 10).
  // icon — ключ SEC_ICON_SVG; sections — id розділів із SECTIONS, по порядку.
  const GROUP_COLORS = { BLUE, PURPLE, GOLD, GREEN, TEAL };
  const GROUPS = SETTINGS_GROUPS.map(g => ({ ...g, color: GROUP_COLORS[g.colorKey], label: g.title }));
  const hasFreshErrors = errorLog.some(e => e.fresh);
  // Червона крапка на «Сервісі» в шапці
  useEffect(() => { setAlert(hasFreshErrors); }, [hasFreshErrors, setAlert]);

  function renderSection(id) {
    const secColor = SECTIONS.find(s=>s.id===id)?.color || ACCENT;
    const svColor = (on) => on ? GREEN : RED;
    switch(id) {

      case "schedule": return (
        <div>
          {showHint && <Info color={BLUE} title={t('set.schedule.info_t')} text={t('set.schedule.info')}/>}
          <WeekScheduleEditor weekSchedule={weekSchedule} updDay={updDay} setWeek={v=>upd("weekSchedule",v)} step={settings.slotCreateStep ?? 30}/>
          <Row label={t('set.schedule.days')}>
            <NumInput value={settings.daysShown} onChange={v=>upd("daysShown",v)} min={1} max={30} suffix={` ${t('days')}`}/>
          </Row>
          <Row compact color={svColor(!!settings.autoSlots)} label="Автовідкриття слотів" hint="Дні без слотів заповнюються за тижневим шаблоном самі. Слоти, видалені вручну, не повертаються">
            <Toggle color={svColor(!!settings.autoSlots)} on={!!settings.autoSlots} onChange={v=>upd("autoSlots",v)}/>
          </Row>
          {!!settings.autoSlots && <AutoSlotsRunButton/>}
          <Row compact color={svColor(settings.lockPastBookings)} label="Блокувати минулі записи" hint="Заборонити редагувати, переносити й скасовувати записи, що вже минули — вони підсвічуються тьмяніше">
            <Toggle color={svColor(settings.lockPastBookings)} on={!!settings.lockPastBookings} onChange={v=>upd("lockPastBookings",v)}/>
          </Row>
          <Row compact color={svColor(settings.gcalSync !== false)} label="Синхронізація з Google Calendar" hint="Записи з'являються в Google Календарі, а скасування з календаря — тут. Вимкнено — записи не надсилаються й не підтягуються">
            <Toggle color={svColor(settings.gcalSync !== false)} on={settings.gcalSync !== false} onChange={v=>upd("gcalSync",v)}/>
          </Row>
          <Row compact last color={svColor(settings.uiFog !== false)} label="Стиль «Туман»" hint="Скляний фон і картки в усьому застосунку (лише темна тема). Вимкніть, щоб повернути попередній вигляд">
            <Toggle color={svColor(settings.uiFog !== false)} on={settings.uiFog !== false} onChange={v=>upd("uiFog",v)}/>
          </Row>
          <Row compact color={svColor(!!settings.voiceAutoBook)} label="Автоматичний голосовий запис"
            hint="Увімкнено — урок за голосовою командою створюється одразу. Вимкнено — спершу картка з учнем, датою й часом, і ви тиснете «Створити». Якщо учнів з таким ім'ям кілька або час зайнятий — завжди питаємо">
            <Toggle color={svColor(!!settings.voiceAutoBook)} on={!!settings.voiceAutoBook} onChange={v=>upd("voiceAutoBook",v)}/>
          </Row>
          <div style={{marginTop:4}}>
            <RowBlock color={BLUE} label="Розмір інтерфейсу" hint="Усі розділи, крім розкладу">
              <div style={{display:"flex",gap:6}}>
                {UI_SCALES.map(sc=>(
                  <Chip equal key={sc.id} label={sc.name} active={uiScale===sc.id} onClick={()=>{setUiScale(sc.id);setUiScaleLocal(sc.id);}}/>
                ))}
              </div>
            </RowBlock>
          </div>
        </div>
      );

      case "snap": return (
        <div>
          {showHint && <Info color={TEAL} title={t('set.snap.info_t')} text={t('set.snap.info')}/>}
          <div style={{borderRadius:RAD.sm,padding:"10px",marginBottom:5,background:`linear-gradient(145deg,${SURF_HI},${SURFACE})`,boxShadow:SO}}>
            <div style={{display:"flex",justifyContent:"space-between",marginBottom:8}}>
              <span style={{fontSize:12,color:DIM}}>{t('set.snap.label')}</span>
              <span style={{fontSize:13,fontWeight:800,color:ACCENT,whiteSpace:"nowrap"}}>{minWord(settings.snapMin, uk)}</span>
            </div>
            <input type="range" min={1} max={60} value={settings.snapMin} onChange={e=>upd("snapMin",+e.target.value)}/>
            <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:6,marginTop:10}}>
              {[1,5,10,15,30,60].map(v=>(
                <Chip cell key={v} label={`${v} ${t('min')}`} active={settings.snapMin===v} onClick={()=>upd("snapMin",v)}/>
              ))}
            </div>
          </div>
          <div style={{borderRadius:RAD.sm,padding:"10px",background:`linear-gradient(145deg,${SURF_HI},${SURFACE})`,boxShadow:SO}}>
            <div style={{display:"flex",justifyContent:"space-between",marginBottom:8}}>
              <span style={{fontSize:12,color:DIM}}>Крок слота (довгий тап)</span>
              <span style={{fontSize:13,fontWeight:800,color:TEAL,whiteSpace:"nowrap"}}>{minWord(settings.slotCreateStep ?? 30, uk)}</span>
            </div>
            <div style={{display:"grid",gridTemplateColumns:"repeat(5,minmax(0,1fr))",gap:6}}>
              {[5,10,15,30,60].map(v=>(
                <Chip cell key={v} label={`${v} хв`} active={(settings.slotCreateStep??30)===v} onClick={()=>upd("slotCreateStep",v)}/>
              ))}
            </div>
          </div>
          <div style={{borderRadius:RAD.sm,padding:"10px",marginTop:5,background:`linear-gradient(145deg,${SURF_HI},${SURFACE})`,boxShadow:SO,display:"flex",alignItems:"center",justifyContent:"space-between",gap:10}}>
            <div style={{minWidth:0}}>
              <div style={{fontSize:12,color:DIM}}>Час у слоті</div>
              <div style={{fontSize:10,color:DIM,opacity:0.7,marginTop:2}}>Показувати "з–до" всередині слотів у графіку</div>
            </div>
            <Toggle color={svColor(settings.showSlotTimes !== false)} on={settings.showSlotTimes !== false} onChange={v=>upd("showSlotTimes",v)}/>
          </div>
          <div style={{borderRadius:RAD.sm,padding:"10px",marginTop:5,background:`linear-gradient(145deg,${SURF_HI},${SURFACE})`,boxShadow:SO,display:"flex",alignItems:"center",justifyContent:"space-between",gap:10}}>
            <div style={{minWidth:0}}>
              <div style={{fontSize:12,color:DIM}}>Автокольори учнів</div>
              <div style={{fontSize:10,color:DIM,opacity:0.7,marginTop:2}}>Увімкнено — кольори слотів розподіляються автоматично. Вимкнено — колір задається вручну в картці учня</div>
            </div>
            <Toggle color={svColor(settings.autoStudentColors !== false)} on={settings.autoStudentColors !== false} onChange={v=>upd("autoStudentColors",v)}/>
          </div>
        </div>
      );

      case "restr": return (
        <div>
          {showHint && <Info color={RED} title={t('set.restr.info_t')} text={t('set.restr.info')}/>}
          <Row compact color={svColor(settings.studentCanReschedule)} label={t('set.restr.reschedule')}>
            <Toggle color={svColor(settings.studentCanReschedule)} on={settings.studentCanReschedule} onChange={v=>upd("studentCanReschedule",v)}/>
          </Row>
          <Row compact color={svColor(settings.studentCanCancel)} label={t('set.restr.cancel')}>
            <Toggle color={svColor(settings.studentCanCancel)} on={settings.studentCanCancel} onChange={v=>upd("studentCanCancel",v)}/>
          </Row>
          <Row compact label={t('set.restr.cutoff')} hint={t('set.restr.cutoff_h')}>
            <NumInput compact value={settings.bookCutoffHours} onChange={v=>upd("bookCutoffHours",v)} min={0} max={48} suffix={` ${t('hr')}`}/>
          </Row>
          <Row compact label={t('set.restr.minChange')} hint={t('set.restr.minChange_h')}>
            <NumInput compact value={settings.minChangeHours ?? 24} onChange={v=>upd("minChangeHours",v)} min={0} max={168} suffix={` ${t('hr')}`}/>
          </Row>
          <Row compact label={t('set.restr.slotGen')} hint={t('set.restr.slotGen_h')}>
            <NumInput compact value={settings.slotGenDays ?? 30} onChange={v=>upd("slotGenDays",v)} min={1} max={365} suffix={` ${t('days')}`}/>
          </Row>
          <Row compact label={t('set.restr.calendar')} hint={t('set.restr.calendar_h')}>
            <NumInput compact value={settings.calendarOpenDays} onChange={v=>upd("calendarOpenDays",v)} min={1} max={365} suffix={` ${t('days')}`}/>
          </Row>
          <Row compact label={t('set.restr.schoolCalendar')} hint={t('set.restr.schoolCalendar_h')}>
            <NumInput compact value={settings.schoolCalendarOpenDays ?? 14} onChange={v=>upd("schoolCalendarOpenDays",v)} min={1} max={365} suffix={` ${t('days')}`}/>
          </Row>
          <Row compact label={lang==="en"?"Min interval between bookings":"Мінімальний інтервал між записами"} hint={lang==="en"?"Minimum days between any two bookings for one student. 0 — disabled.":"Мінімум днів між будь-якими двома записами учня. 0 — без обмеження."} last>
            <NumInput compact value={settings.minBookingIntervalDays ?? 0} onChange={v=>upd("minBookingIntervalDays",v)} min={0} max={30} suffix={` ${t('days')}`}/>
          </Row>
        </div>
      );

      case "queue": return (
        <div>
          {showHint && <Info color={GREEN} title={t('set.queue.info_t')} text={t('set.queue.info')}/>}
          <div style={{paddingTop:2}}>
            <div style={{fontSize:9,color:"#fff",letterSpacing:1,textTransform:"uppercase",marginBottom:8,textAlign:"center"}}>{t('set.queue.mode')}</div>
            {[
              {k:"fifo",      label:t('set.queue.fifo'),   hint:t('set.queue.fifo_h')   },
              {k:"broadcast", label:t('set.queue.bc'),     hint:t('set.queue.bc_h')     },
              {k:"manual",    label:t('set.queue.manual'), hint:t('set.queue.manual_h') },
            ].map((o,i,arr)=>(
              <Row color={svColor(queueMode===o.k)} key={o.k} label={o.label} hint={o.hint} last={i===arr.length-1}>
                <Radio on={queueMode===o.k} onChange={()=>setQueueMode(o.k)}/>
              </Row>
            ))}
          </div>
        </div>
      );

      case "sticky": return (
        <div>
          {showHint && <Info color={BLUE} title={t('set.sticky.info_t')} text={t('set.sticky.info')}/>}
          <Row color={svColor(settings.stickyTimeEnabled !== false)} label={lang==="en"?"Enable feature":"Увімкнути"} hint={lang==="en"?"When off — all adjacent free slots are shown":"Вимкнено — всі вільні слоти видно завжди"}>
            <Toggle color={svColor(settings.stickyTimeEnabled !== false)} on={settings.stickyTimeEnabled !== false} onChange={v=>upd("stickyTimeEnabled",v)}/>
          </Row>
          {settings.stickyTimeEnabled !== false && (
            <div>
              {[
                {v:"before", l:t('set.sticky.before')},
                {v:"after",  l:t('set.sticky.after') },
                {v:"both",   l:t('set.sticky.both')  },
              ].map((o,i,arr)=>(
                <Row color={svColor(settings.stickyTime===o.v)} key={o.v} label={o.l} last={i===arr.length-1}>
                  <Radio on={settings.stickyTime===o.v} onChange={()=>upd("stickyTime",o.v)}/>
                </Row>
              ))}
            </div>
          )}
        </div>
      );

      case "auto": return (
        <div>
          {showHint && <Info color={GOLD} title={t('set.auto.info_t')} text={t('set.auto.info')}/>}
          <div style={{paddingTop:10,display:"flex",flexDirection:"column",gap:5}}>
            <div style={{fontSize:9,color:"#fff",letterSpacing:1,textTransform:"uppercase",marginBottom:2,textAlign:"center"}}>{t('set.auto.reminder')}</div>
            {reminders.map((r,i)=>(
              <div key={i} style={{
                display:"flex",alignItems:"center",gap:8,
                background:`linear-gradient(135deg,color-mix(in srgb,${svColor(r.enabled)} ${r.enabled?38:22}%,${BG_DEEP}) 0%,${BG_DEEP} 100%)`,
                border:`1px solid color-mix(in srgb,${svColor(r.enabled)} ${r.enabled?35:25}%,transparent)`,
                borderRadius:RAD.sm,padding:"7px 10px",
              }}>
                <SmallToggle color={svColor(r.enabled)} on={r.enabled} onChange={v=>updReminder(i,{enabled:v})}/>
                <span style={{fontSize:12,color:DIM,flex:1}}>
                  {lang==="en"?"Reminder":"Нагадування"} #{i+1}
                </span>
                <NumInput value={r.hoursBefore} onChange={v=>updReminder(i,{hoursBefore:v})} min={1} max={168} suffix={` ${t('hr')}`}/>
                <span style={{fontSize:11,color:FAINT}}>{t('set.auto.rem_h')}</span>
              </div>
            ))}
          </div>
          <Row color={svColor(!!settings.autoCancel?.enabled)} label={t('set.auto.cancel')}>
            <Toggle color={svColor(!!settings.autoCancel?.enabled)} on={!!settings.autoCancel?.enabled} onChange={v=>setSettings(s=>({...s,autoCancel:{...(s.autoCancel||{}),enabled:v}}))}/>
          </Row>
          <Row color={svColor(!!settings.autoQueueOffer?.enabled)} label={t('set.auto.queue')} last>
            <Toggle color={svColor(!!settings.autoQueueOffer?.enabled)} on={!!settings.autoQueueOffer?.enabled} onChange={v=>setSettings(s=>({...s,autoQueueOffer:{...(s.autoQueueOffer||{}),enabled:v}}))}/>
          </Row>
        </div>
      );

      case "surcharges": return (
        <div>
          {showHint && <Info color={GOLD}
            title={lang==="en"?"Surcharges & payment":"Надбавки і оплата"}
            text={lang==="en"
              ? "Configure extra paid add-ons the instructor can attach to a booking right from the schedule slot menu (e.g. \"driving range\", \"harder route\", etc.) — the student then sees the total price including the surcharge. \"Payment card\" is the card number shown to the student in \"My bookings\" with a copy button, so they can pay by transfer. Each \"Surcharge\" below is a fixed amount in UAH that can be quickly added to a lesson's price — add as many as you need, or remove one with the \"×\" button."
              : "Тут налаштовуються додаткові платні опції, які інструктор може додати до запису прямо в меню слота розкладу (наприклад, «виїзд на автодром», «складніший маршрут» тощо) — учень одразу бачить підсумкову суму з надбавкою. «Картка для оплати» — реквізити, які показуються учню в розділі «Мої записи» з кнопкою копіювання, щоб він міг оплатити переказом. Кожна «Надбавка» нижче — це фіксована сума в гривнях, яку можна швидко додати до вартості уроку; додай стільки варіантів, скільки потрібно, або видали кнопкою «×»."}
          />}
          <Row label="Картка для оплати" hint="Показується учням у «Моїх записах» з кнопкою копіювання">
            <input
              value={settings.paymentCard || ""}
              onChange={e=>upd("paymentCard", e.target.value)}
              placeholder="0000 0000 0000 0000"
              style={{
                background:`linear-gradient(145deg,${BG_DEEP},${SURF_LO})`,
                border:"none",outline:"none",color:TEXT,fontSize:13,fontWeight:700,
                padding:"8px 12px",borderRadius:RAD.sm,boxShadow:SI,width:192,maxWidth:"100%",boxSizing:"border-box",textAlign:"right",
                fontFamily:"inherit",
              }}/>
          </Row>
          <div style={{fontSize:12,color:FAINT,marginBottom:12,marginTop:12}}>
            Суми відображаються в меню слота при виборі надбавки.
          </div>
          {(settings.surcharges || []).map((amt, i) => (
            <div key={i} style={{
              display:"flex",alignItems:"center",gap:10,marginBottom:5,
              padding:"10px 12px",borderRadius:RAD.sm,
              background:`linear-gradient(145deg,${SURF_HI},${SURFACE})`,boxShadow:SO,
            }}>
              <span style={{fontSize:13,color:GOLD,fontWeight:700,flex:1}}>Надбавка {i+1}</span>
              <NumInput
                value={amt}
                onChange={v=>upd("surcharges", (settings.surcharges||[]).map((x,j)=>j===i?v:x))}
                min={50} max={99999} suffix="₴" step={50}
              />
              <button onClick={()=>upd("surcharges", (settings.surcharges||[]).filter((_,j)=>j!==i))} style={{
                background:"none",border:"none",cursor:"pointer",
                color:"rgba(248,113,113,0.8)",fontSize:20,lineHeight:1,padding:"0 4px",
              }}>×</button>
            </div>
          ))}
          {(settings.surcharges||[]).length < 5 ? (
            <button onClick={()=>upd("surcharges", [...(settings.surcharges||[]), 100])} style={{
              width:"100%",padding:"11px",borderRadius:RAD.md,border:`1px dashed ${GREEN}88`,cursor:"pointer",
              background:"transparent",color:GREEN,fontSize:13,fontWeight:700,marginTop:2,
            }}>+ Додати надбавку</button>
          ) : (
            <div style={{textAlign:"center",fontSize:12,color:"rgba(255,255,255,0.4)",padding:"6px 0"}}>
              Максимум 5 надбавок
            </div>
          )}
        </div>
      );

      case "onlinepay": {
        // Онлайн-оплата уроків (Monobank). Зберігається в admin_settings/payments, логіка — functions/lessonPayments.js
        const pay = settings.payments || {};
        const updPay = (k, v) => upd("payments", { ...pay, [k]: v });
        // Режим оплати; enabled лишаємо для сумісності (true — режим не «вимкнено»)
        const payMode = ["off","optional","required"].includes(pay.mode) ? pay.mode : (pay.enabled === true ? "required" : "off");
        const setPayMode = (m) => upd("payments", { ...pay, mode: m, enabled: m !== "off",
          ...(m !== "off" && payMode === "off" ? { enabledAt: Date.now() } : {}),
          ...(m === "required" && payMode !== "required" ? { enabledAt: Date.now() } : {}) });
        const n = (v, d) => (typeof v === "number" ? v : d);
        // Ті самі правила, що на сервері (lessonPayments.normalizeSettings): сповіщення > нагадування > скасування
        const payH = { notify: n(pay.notifyHours, 24) || 24, remind: n(pay.remindHours, 22), deadline: n(pay.deadlineHours, 20) };
        if (payH.deadline >= payH.notify) payH.deadline = Math.max(0, payH.notify - 4);
        if (!(payH.remind < payH.notify && payH.remind > payH.deadline)) payH.remind = (payH.notify + payH.deadline) / 2;
        return (
          <div>
            {showHint && <Info color={GOLD} title="Онлайн-оплата уроків"
              text="Учень платить повну ціну кожного уроку окремо через Monobank. За вказаний час до уроку йому приходить сповіщення з кнопкою «Оплатити», потім нагадування. Якщо не оплатив до межі — урок скасовується, слот знову вільний і йде черзі. Записи, зроблені до увімкнення, і твої ручні записи оплати не вимагають. Учень скасував за 24 год і раніше — гроші повертаються автоматично. Пізніше — повертаєш лише після свого підтвердження кнопкою в списку «Скасовані, але оплачені». Якщо скасовуєш ти — так само кнопкою."/>}
            {/* Режим: вимкнено / за бажанням / обов'язково для всіх (старі налаштування: enabled=true — обов'язково) */}
            <div style={{borderRadius:RAD.sm,padding:"10px",marginBottom:5,background:`linear-gradient(145deg,${SURF_HI},${SURFACE})`,boxShadow:SO}}>
              <div style={{fontSize:12,color:DIM,marginBottom:8}}>Онлайн-оплата</div>
              <div style={{display:"grid",gridTemplateColumns:"minmax(0,1fr)",gap:6}} data-testid="lp-mode">
                {[["off","Вимкнено"],["optional","За бажанням"],["required","Обов'язково для всіх"]].map(([k,l])=>(
                  <Chip cell key={k} label={l} active={payMode===k} onClick={()=>setPayMode(k)}/>
                ))}
              </div>
              <div style={{fontSize:10,color:DIM,opacity:0.8,marginTop:6}}>
                {payMode==="optional" ? "Учень бачить кнопку «Оплатити» одразу після запису. Автоскасування немає."
                  : payMode==="required" ? `Неоплачений урок скасовується автоматично.${pay.enabledAt ? ` Для записів з ${new Date(pay.enabledAt).toLocaleString("uk",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})}.` : ""}`
                  : "Окремим учням можна зробити оплату обов'язковою в їхній картці (Учні)."}
              </div>
            </div>
            <Row compact label="Сповіщення з оплатою" hint="За скільки годин до уроку">
              <NumInput compact value={payH.notify} onChange={v=>updPay("notifyHours", v)} min={payH.remind+1} max={72} suffix={` ${t('hr')}`}/>
            </Row>
            <Row compact label="Нагадування" hint="Якщо ще не оплачено">
              <NumInput compact value={payH.remind} onChange={v=>updPay("remindHours", v)} min={payH.deadline+1} max={payH.notify-1} suffix={` ${t('hr')}`}/>
            </Row>
            <Row compact label="Скасувати, якщо не оплачено" hint="За скільки годин до уроку">
              <NumInput compact value={payH.deadline} onChange={v=>updPay("deadlineHours", v)} min={0} max={payH.remind-1} suffix={` ${t('hr')}`}/>
            </Row>
            <Row compact label="Пізній запис: час на оплату" hint="Якщо записався пізніше, ніж приходить сповіщення">
              <NumInput compact value={n(pay.lateBookingPayMinutes, 60)} onChange={v=>updPay("lateBookingPayMinutes", v)} min={10} max={240} step={10} suffix=" хв"/>
            </Row>
            <Row compact color={svColor(pay.autoRefundStudentCancel !== false)} label="Автоповернення при скасуванні учнем" hint="Скасував завчасно — гроші назад сам; пізніше — повертаєш лише після свого підтвердження кнопкою нижче">
              <Toggle color={svColor(pay.autoRefundStudentCancel !== false)} on={pay.autoRefundStudentCancel !== false} onChange={v=>updPay("autoRefundStudentCancel", v)}/>
            </Row>
            <Row compact label="Повертати, якщо скасовано не пізніше" hint="За скільки годин до уроку">
              <NumInput compact value={n(pay.refundCutoffHours, 24)} onChange={v=>updPay("refundCutoffHours", v)} min={0} max={168} suffix={` ${t('hr')}`}/>
            </Row>
            <Row compact color={svColor(pay.requireForAdminBookings === true)} label="Оплата і для моїх ручних записів">
              <Toggle color={svColor(pay.requireForAdminBookings === true)} on={pay.requireForAdminBookings === true} onChange={v=>updPay("requireForAdminBookings", v)}/>
            </Row>
            <Row compact color={svColor(pay.testAmount === true)} label="Тестовий режим: рахунок на 1 ₴" hint="Перевірити зв'язку з банком на своїй картці" last>
              <Toggle color={svColor(pay.testAmount === true)} on={pay.testAmount === true} onChange={v=>updPay("testAmount", v)}/>
            </Row>
            <PackagesEditor pay={pay} updPay={updPay}/>
            <StudentPackagesList/>
            <PaidCancelledList/>
          </div>
        );
      }

      case "push": return (
        <div>
          {showHint && <Info color={GREEN}
            title={lang==="en"?"Student notifications":"Сповіщення учням"}
            text={lang==="en"
              ? "When a slot frees up within the next 10 days (a student cancelled or rescheduled), every student with notifications enabled gets one. Turn off the toggle below to stop these broadcasts. The \"Test notification\" button checks whether this browser can show notifications on this device at all."
              : "Коли в найближчі 10 днів звільняється слот (учень скасував або переніс запис), усім учням з увімкненими сповіщеннями надсилається сповіщення. Вимкни тумблер нижче, щоб зупинити ці розсилки. Кнопка «Тест повідомлення» перевіряє, чи браузер взагалі показує сповіщення на цьому пристрої."}
          />}
          <Row color={svColor(settings.slotFreedPushEnabled !== false)} label={lang==="en"?"Notify on freed slot":"Сповіщення при звільненні слоту"} hint={lang==="en"?"Notify all students when a slot within the next 10 days becomes free":"Сповіщення усім учням, коли в найближчі 10 днів звільняється слот"} last>
            <Toggle color={svColor(settings.slotFreedPushEnabled !== false)} on={settings.slotFreedPushEnabled !== false} onChange={v=>upd("slotFreedPushEnabled",v)}/>
          </Row>
          <PushDiag />
        </div>
      );

      case "errors": return (
        <div>
          {(() => {
        const st = backup?.status || null;
        const files = Object.values(backup?.files || {}).sort((a, b) => (b.at || 0) - (a.at || 0));
        const ageH = st?.at ? (Date.now() - st.at) / 3600000 : Infinity;
        const stColor = !st ? DIM : !st.ok ? RED : ageH > 26 ? GOLD : GREEN;
        const stText = !st ? "Ще не було жодного бекапу" : !st.ok ? `Помилка: ${st.error || "невідома"}` : ageH > 26 ? "Останній бекап старший за добу" : "Усе гаразд";
        const fmtSize = b => b >= 1048576 ? `${(b / 1048576).toFixed(1)} МБ` : `${Math.max(1, Math.round(b / 1024))} КБ`;
        const btn = (color) => ({padding:"6px 12px",borderRadius:RAD.sm,border:"none",cursor:"pointer",fontSize:12,fontWeight:700,background:`linear-gradient(145deg,${SURF_HI},${SURFACE})`,color,boxShadow:SO});
            return (
        <div>
          {showHint && <Info color={TEAL} title="Резервні копії" text="Щоночі о 03:17 уся база (записи, учні, чати, налаштування) зберігається у Cloud Storage. Лишаються 30 останніх копій. Кнопка «Зробити зараз» — додатковий бекап, напр. перед великими змінами. Відновлення — лише вручну через консоль Firebase."/>}
          <div style={{padding:"12px 14px",borderRadius:RAD.sm,marginBottom:10,background:SURF_LO,boxShadow:SI}}>
            <div style={{display:"flex",alignItems:"center",gap:8}}>
              <span style={{width:10,height:10,borderRadius:"50%",background:stColor,boxShadow:`0 0 8px ${stColor}`,flexShrink:0}}/>
              <div style={{fontSize:13,fontWeight:800,color:TEXT,wordBreak:"break-word"}}>{stText}</div>
            </div>
            {st?.at && <div style={{fontSize:12,color:DIM,marginTop:6}}>
              Останній: {new Date(st.at).toLocaleString("uk-UA")} · {st.trigger === "manual" ? "вручну" : "за розкладом"}{st.ok ? ` · ${st.sizeKB} КБ (база ${st.rawKB} КБ) · ${((st.ms || 0) / 1000).toFixed(1)} с` : ""}
            </div>}
            <div style={{fontSize:12,color:DIM,marginTop:2}}>Версія застосунку: {APP_VERSION}</div>
          </div>
          <div style={{marginBottom:10}}>
            <button disabled={!!backupBusy} onClick={runBackupNow} style={{...btn(TEAL),width:"100%",minHeight:44,opacity:backupBusy?0.6:1}}>{backupBusy === "now" ? "⏳ Створюємо..." : "💾 Зробити зараз"}</button>
          </div>
          <div style={{fontSize:12,fontWeight:800,color:DIM,margin:"4px 2px 6px"}}>Версії ({files.length})</div>
          {files.length === 0 ? (
            <div style={{textAlign:"center",padding:"18px 12px",color:DIM,fontSize:12}}>Поки немає збережених копій</div>
          ) : files.map(f => (
            <div key={f.file} style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,padding:"8px 12px",borderRadius:RAD.sm,marginBottom:6,background:SURF_LO,boxShadow:SI}}>
              <div style={{minWidth:0}}>
                <div style={{fontSize:12,fontWeight:800,color:TEXT,wordBreak:"break-all"}}>{f.file.split("/").pop().replace(".json.gz", "")}</div>
                <div style={{fontSize:11,color:FAINT}}>{new Date(f.at).toLocaleString("uk-UA")} · {fmtSize(f.size || 0)}</div>
              </div>
              <button disabled={!!backupBusy} onClick={() => downloadBackup(f.file)} style={{...btn(DIM),flexShrink:0,opacity:backupBusy?0.6:1}}>{backupBusy === f.file ? "⏳" : "⬇️"}</button>
            </div>
          ))}
        </div>
            );
          })()}
          <div style={{marginTop:14}}>
            <button onClick={toggleSlotSvc} style={{width:"100%",display:"flex",justifyContent:"space-between",alignItems:"center",padding:"8px 2px",border:"none",background:"none",cursor:"pointer",color:DIM,fontSize:12,fontWeight:800}}>
              <span>🛠 Сервіс слотів</span><span>{slotSvcOpen ? "▲" : "▼"}</span>
            </button>
            {slotSvcOpen && (
              <div>
                <div style={{fontSize:11,color:DIM,margin:"0 2px 6px"}}>
                  Автозвірка кожні 3 год виправляє це сама. {slotSvc?.at
                    ? `Остання: ${new Date(slotSvc.at).toLocaleString("uk-UA")} · видалено ${slotSvc.freed || 0} · дописано ${slotSvc.blocked || 0}`
                    : "Ще не запускалась."}
                </div>
              <div style={{borderRadius:RAD.sm,padding:"10px",marginTop:6,background:`linear-gradient(145deg,${SURF_HI},${SURFACE})`,boxShadow:SO}}>
                <div style={{fontSize:12,color:DIM,marginBottom:8}}>
                  Видаляє "зайняті" слоти в базі, які не належать жодному активному
                  запису (залишки після тестів/помилок) — по всіх датах одразу.
                </div>
                <button onClick={runCleanupOrphanedSlots} disabled={cleaning} style={{
                  width:"100%", padding:"10px", borderRadius:RAD.sm, border:"none",
                  cursor: cleaning ? "default" : "pointer",
                  background: cleaning ? `linear-gradient(145deg,${SURF_HI},${SURFACE})` : `linear-gradient(145deg,${RED},${RED}cc)`,
                  color:"#fff", fontSize:13, fontWeight:800,
                }}>
                  {cleaning ? "Очищення..." : "🧹 Очистити сирітські слоти"}
                </button>
                {cleanResult !== null && (
                  <div style={{fontSize:11, color:DIM, marginTop:6, textAlign:"center"}}>
                    {cleanResult === "Помилка" ? "Помилка при очищенні" : `Видалено: ${cleanResult}`}
                  </div>
                )}
              </div>
              <div style={{borderRadius:RAD.sm,padding:"10px",marginTop:6,background:`linear-gradient(145deg,${SURF_HI},${SURFACE})`,boxShadow:SO}}>
                <div style={{fontSize:12,color:DIM,marginBottom:8}}>
                  Відновлює позначки зайнятості для всіх активних записів у базі —
                  нічого не видаляє, лише дописує/підтверджує зайнятість.
                </div>
                <button onClick={runRestoreOccupiedMarkers} disabled={restoring} style={{
                  width:"100%", padding:"10px", borderRadius:RAD.sm, border:"none",
                  cursor: restoring ? "default" : "pointer",
                  background: restoring ? `linear-gradient(145deg,${SURF_HI},${SURFACE})` : `linear-gradient(145deg,${GREEN},${GREEN}cc)`,
                  color:"#fff", fontSize:13, fontWeight:800,
                }}>
                  {restoring ? "Відновлення..." : "🔄 Відновити позначки зайнятості"}
                </button>
                {restoreResult !== null && (
                  <div style={{fontSize:11, color:DIM, marginTop:6, textAlign:"center"}}>
                    {restoreResult === "Помилка" ? "Помилка при відновленні" : `Позначено: ${restoreResult}`}
                  </div>
                )}
              </div>
              </div>
            )}
          </div>
          {trainerPerf.length > 0 && (
            <>
              <div style={{fontSize:12,fontWeight:800,color:DIM,margin:"14px 2px 6px"}}>Плавність тренажера</div>
              <div data-testid="trainer-perf" style={{padding:"10px 12px",borderRadius:RAD.sm,marginBottom:6,background:SURF_LO,boxShadow:SI }}>
                <div style={{fontSize:11,color:DIM,marginBottom:8}}>Пристрої, де тренажер працював повільно (менше 30 кадрів/с або багато довгих кадрів). Процесор — фізика + малювання + решта на кадр; відеокарта «—» — пристрій не дає заміру (iPhone).</div>
                {trainerPerf.map(d => (
                  <div key={d.device} style={{borderTop:`1px solid ${SURFACE}`,padding:"6px 0"}}>
                    <div style={{display:"flex",justifyContent:"space-between",gap:8}}>
                      <div style={{minWidth:0,fontSize:13,fontWeight:800,color:TEXT,wordBreak:"break-word"}}>{d.device}</div>
                      <div style={{fontSize:11,fontWeight:800,color:DIM,flexShrink:0}}>×{d.n}</div>
                    </div>
                    <div style={{fontSize:11,color:DIM,marginTop:2}}>
                      <b style={{color:d.fps < 20 ? RED : TEXT}}>~{d.fps} кадрів/с</b> · довгих {d.long}% · процесор {d.cpu} мс · відеокарта {d.gpu}{d.gpu !== "—" ? " мс" : ""} · {d.q}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
          <div style={{fontSize:12,fontWeight:800,color:DIM,margin:"14px 2px 6px"}}>Журнал помилок</div>
          {showHint && <Info color={RED} title="Помилки" text="Необроблені помилки з адмінки та застосунку учня. Однакові помилки групуються (×N). Журнал зберігається 14 днів."/>}
          {errorLog.length === 0 ? (
            <div style={{textAlign:"center",padding:"24px 12px",color:DIM,fontSize:12}}>Помилок немає 🎉</div>
          ) : (
            <>
              <div style={{display:"flex",justifyContent:"flex-end",gap:8,marginBottom:10,flexWrap:"wrap"}}>
                <button onClick={copyErrorsReport} style={{padding:"6px 12px",borderRadius:RAD.sm,border:"none",cursor:"pointer",fontSize:11,fontWeight:700,background:`linear-gradient(145deg,${SURF_HI},${SURFACE})`,color:DIM,boxShadow:SO}}>📋 Копіювати для Claude</button>
                <button onClick={async ()=>{ if (await askConfirm("Очистити журнал помилок?")) remove(ref(db, "system/errorLog")).catch(dbFail("settings:993")); }} style={{padding:"6px 12px",borderRadius:RAD.sm,border:"none",cursor:"pointer",fontSize:11,fontWeight:700,background:`linear-gradient(145deg,${SURF_HI},${SURFACE})`,color:RED,boxShadow:SO}}>Очистити все</button>
              </div>
              {errorLog.slice(0, 100).map(e => (
                <div key={e.id} style={{padding:"10px 12px",borderRadius:RAD.sm,marginBottom:6,background:SURF_LO,boxShadow:SI,opacity:e.fresh?1:0.6}}>
                  <div style={{display:"flex",justifyContent:"space-between",gap:8,alignItems:"flex-start"}}>
                    <div style={{minWidth:0,fontSize:13,fontWeight:800,color:TEXT,wordBreak:"break-word"}}>{e.message}</div>
                    <div style={{fontSize:11,fontWeight:800,color:RED,flexShrink:0}}>×{e.count || 1}</div>
                  </div>
                  <div style={{fontSize:11,color:DIM,marginTop:4,wordBreak:"break-word"}}>
                    {e.app === "client" ? "учень" : e.app === "server" ? "сервер" : "адмінка"} · {e.version} · {e.url} · {new Date(e.last).toLocaleString("uk-UA")}
                  </div>
                  {e.stack && <pre style={{fontSize:10,color:FAINT,whiteSpace:"pre-wrap",wordBreak:"break-all",margin:"8px 0 0",maxHeight:120,overflow:"auto"}}>{e.stack}</pre>}
                  <div style={{fontSize:10,color:FAINT,marginTop:6,wordBreak:"break-word"}}>{e.ua}</div>
                  <button onClick={()=>remove(ref(db, `system/errorLog/${e.id}`)).catch(dbFail("settings:1006"))} style={{marginTop:8,padding:"4px 10px",borderRadius:RAD.sm,border:"none",cursor:"pointer",fontSize:11,fontWeight:700,background:`linear-gradient(145deg,${SURF_HI},${SURFACE})`,color:DIM,boxShadow:SO}}>✓ Виправлено</button>
                </div>
              ))}
            </>
          )}
        </div>
      );

      case "reviews": return (
        <div>
          {/* Відгук у Google: після N проведених уроків учень бачить у «Моїх записах» картку з посиланням.
              Порожнє посилання — картка не показується. */}
          <Row label="Посилання на відгук у Google" hint="Вставте своє посилання з Google Карт («Попросити відгуки»). Порожнє — запит не показується">
            <input
              data-testid="google-review-url"
              value={settings.googleReviewUrl || ""}
              onChange={e=>upd("googleReviewUrl", e.target.value.trim())}
              placeholder="https://g.page/r/..."
              inputMode="url"
              style={{
                background:`linear-gradient(145deg,${BG_DEEP},${SURF_LO})`,
                border:"none",outline:"none",color:TEXT,fontSize:13,fontWeight:700,
                padding:"8px 12px",borderRadius:RAD.sm,boxShadow:SI,width:192,maxWidth:"100%",boxSizing:"border-box",textAlign:"right",
                fontFamily:"inherit",
              }}/>
          </Row>
          {settings.googleReviewUrl && !/^https:\/\//i.test(settings.googleReviewUrl) && (
            <div style={{fontSize:11,color:RED,margin:"-2px 0 8px",textAlign:"right"}}>Посилання має починатися з https://</div>
          )}
          <Row label="Після скількох уроків просити" hint="Рахуються проведені уроки учня">
            <NumInput compact value={settings.googleReviewAfter ?? 5} onChange={v=>upd("googleReviewAfter",v)} min={1} max={40} suffix=" ур."/>
          </Row>
          <div style={{height:10}}/>
          {/* Оцінки уроків — бачить лише інструктор, на сайт не потрапляють */}
          <div style={{fontSize:9,color:"#fff",letterSpacing:1,textTransform:"uppercase",marginBottom:8,textAlign:"center"}}>Оцінки уроків (бачите лише ви)</div>
          {lessonRatings.length === 0 ? (
            <div data-testid="lesson-ratings-empty" style={{textAlign:"center",padding:"12px",color:DIM,fontSize:12}}>Поки що учні не оцінювали уроки</div>
          ) : (
            <>
              {lessonRatings.length > 0 && (() => {
                const rated = lessonRatings.filter(x => Number(x.rating) >= 1);
                const avg = rated.length ? (rated.reduce((s, x) => s + Number(x.rating), 0) / rated.length) : 0;
                return rated.length > 0 && (
                  <div style={{textAlign:"center",fontSize:12,color:DIM,marginBottom:8}}>Середня оцінка <b style={{color:GOLD}}>{avg.toFixed(1)}</b> з 5 · {rated.length} {plural(rated.length, "урок", "уроки", "уроків")}</div>
                );
              })()}
              {(showAllRatings ? lessonRatings : lessonRatings.slice(0, 10)).map(x => (
                <div key={`${x.uid}_${x.id}`} data-testid="lesson-rating" style={{padding:"9px 12px",borderRadius:RAD.sm,marginBottom:6,background:SURF_LO,boxShadow:SI}}>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8}}>
                    <div style={{fontSize:12,fontWeight:800,color:TEXT,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{x.studentName || x.name || "Учень"}</div>
                    <div style={{color:GOLD,fontSize:12,letterSpacing:1,flexShrink:0}}>{Number(x.rating) >= 1 ? "★".repeat(Math.min(5, Number(x.rating))) + "☆".repeat(5 - Math.min(5, Number(x.rating))) : ""}</div>
                  </div>
                  {x.ratingComment && <div style={{fontSize:12,color:DIM,lineHeight:1.5,marginTop:4,wordBreak:"break-word"}}>{x.ratingComment}</div>}
                  <div style={{fontSize:10,color:FAINT,marginTop:4}}>Урок {x.date ? new Date(`${x.date}T00:00:00`).toLocaleDateString("uk-UA") : ""}{x.time ? ` о ${x.time}` : ""}</div>
                </div>
              ))}
              {lessonRatings.length > 10 && (
                <button onClick={() => setShowAllRatings(v => !v)} style={{width:"100%",padding:"8px",borderRadius:RAD.sm,border:"none",cursor:"pointer",fontFamily:"inherit",fontSize:12,fontWeight:700,background:`linear-gradient(145deg,${SURF_HI},${SURFACE})`,color:DIM,boxShadow:SO,marginBottom:10}}>
                  {showAllRatings ? "Сховати" : `Показати всі (${lessonRatings.length})`}
                </button>
              )}
            </>
          )}
          <div style={{fontSize:9,color:"#fff",letterSpacing:1,textTransform:"uppercase",margin:"12px 0 8px",textAlign:"center"}}>Відгуки на сайті</div>
          {showHint && <Info color={GOLD} title="Відгуки учнів" text="Учні лишають відгук автоматично після завершеного уроку. Відгук одразу зʼявляється на сайті — сховати можна кнопкою нижче, видалити не можна."/>}
          {reviews.length === 0 ? (
            <div style={{textAlign:"center",padding:"24px 12px",color:DIM,fontSize:12}}>Поки що немає відгуків</div>
          ) : reviews.map(rv => (
            <div key={`${rv.uid}_${rv.id}`} style={{
              padding:"10px 12px",borderRadius:RAD.sm,marginBottom:6,
              background:SURF_LO,boxShadow:SI,opacity:rv.status==="hidden"?0.5:1,
            }}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:4}}>
                <div style={{fontSize:13,fontWeight:800,color:TEXT}}>{rv.studentName || "Учень"}</div>
                <div style={{color:GOLD,fontSize:12,letterSpacing:1}}>{"★".repeat(rv.rating||0)}{"☆".repeat(5-(rv.rating||0))}</div>
              </div>
              {rv.text && <div style={{fontSize:12,color:DIM,lineHeight:1.5,marginBottom:6}}>{rv.text}</div>}
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                <div style={{fontSize:10,color:FAINT}}>{rv.createdAt ? new Date(rv.createdAt).toLocaleDateString("uk-UA") : ""}</div>
                <button onClick={()=>toggleReviewHidden(rv)} style={{
                  padding:"4px 10px",borderRadius:RAD.sm,border:"none",cursor:"pointer",fontSize:11,fontWeight:700,
                  background:rv.status==="hidden"?`linear-gradient(145deg,${GREEN},${GREEN})`:`linear-gradient(145deg,${SURF_HI},${SURFACE})`,
                  color:rv.status==="hidden"?"#fff":DIM,boxShadow:rv.status==="hidden"?"none":SO,
                }}>{rv.status==="hidden"?"Показати":"Сховати"}</button>
              </div>
            </div>
          ))}
        </div>
      );

      default: return null;
    }
  }

  const [displayedSection, mosaicPhase] = useMosaicSwitch(active);
  const activeGroup = GROUPS.find(g => g.id === displayedSection);

  const forceUpdate = async () => {
    try {
      const regs = await navigator.serviceWorker?.getRegistrations?.() || [];
      // Push SW (FCM scope) лишаємо — інакше після кожного оновлення злітає підписка на пуші
      await Promise.all(regs.filter(r => !(r.scope || '').includes('firebase-cloud-messaging-push-scope')).map(r => r.unregister()));
      if (window.caches) {
        const keys = await caches.keys();
        await Promise.all(keys.map(k => caches.delete(k)));
      }
    } finally {
      window.location.reload();
    }
  };

  return (
    <>
      <UICss/>
      <style>{css}</style>
      {toast && createPortal(
        <div role="status" onClick={()=>setToast(null)} style={{
          position:"fixed", left:12, right:12, bottom:"calc(96px + env(safe-area-inset-bottom, 0px))", zIndex:200,
          margin:"0 auto", maxWidth:420, padding:"12px 16px", borderRadius:RAD.md,
          background: toast.kind === "err" ? "linear-gradient(145deg,#f87171,#b91c1c)" : "linear-gradient(145deg,#4ade80,#15803d)",
          color:"#fff", fontSize:14, fontWeight:700, lineHeight:1.4, textAlign:"center",
          boxShadow:"0 6px 20px rgba(0,0,0,0.45)", cursor:"pointer", wordBreak:"break-word",
        }}>{toast.text}</div>,
        document.body
      )}
      {dlg && (
        <div onClick={()=>closeDlg(false)} style={{position:"fixed",inset:0,zIndex:10000,background:"rgba(0,0,0,0.55)",display:"flex",alignItems:"center",justifyContent:"center",padding:16}}>
          <div onClick={e=>e.stopPropagation()} style={{width:"100%",maxWidth:340,borderRadius:RAD.lg,padding:18,background:SHEET || `linear-gradient(145deg,${SURF_HI},${SURFACE})`,boxShadow:SO,color:TEXT}}>
            <div style={{fontSize:14,lineHeight:1.45,marginBottom:16}}>{dlg.text}</div>
            <div style={{display:"flex",gap:10,justifyContent:"flex-end"}}>
              {dlg.confirm && <button onClick={()=>closeDlg(false)} style={{padding:"9px 16px",borderRadius:RAD.sm,border:"none",cursor:"pointer",fontWeight:700,fontSize:13,background:`linear-gradient(145deg,${SURF_HI},${SURFACE})`,color:DIM,boxShadow:SO}}>Скасувати</button>}
              <button onClick={()=>closeDlg(true)} style={{padding:"9px 16px",borderRadius:RAD.sm,border:"none",cursor:"pointer",fontWeight:700,fontSize:13,background:`linear-gradient(145deg,${SURF_HI},${SURFACE})`,color:dlg.confirm?RED:ACCENT,boxShadow:SO}}>{dlg.confirm?"Так":"OK"}</button>
            </div>
          </div>
        </div>
      )}
      <div style={{
        display:"flex", flexDirection:"column", gap:10,
        fontFamily:"ui-sans-serif,-apple-system,system-ui,sans-serif", color:TEXT,
      }}>

        {/* PANEL — section content */}
        <div style={{padding:"4px 4px 0", minWidth:0}}>
          <div style={{
            position:"relative",
            borderRadius:RAD.md,
            boxShadow:`0 0 0 1.5px ${isKava?"rgba(0,0,0,0.14)":"rgba(255,255,255,0.18)"}, 0 8px 28px rgba(0,0,0,0.28)`,
            background:`linear-gradient(145deg,${SURF_HI},${SURFACE})`,
            padding:"12px 14px 14px",
            overflow:"hidden",
          }}>
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:10}}>
              {activeGroup && (
                <div style={{fontSize:14,fontWeight:800,color:activeGroup.color,display:"flex",alignItems:"center",gap:8}}>
                  <SecIcon id={activeGroup.icon} color={activeGroup.color} active size={24}/>
                  <span>{activeGroup.title}</span>
                </div>
              )}
              <button onClick={()=>setShowHint(v=>!v)} style={{
                width:28,height:28,borderRadius:RAD.sm,border:"none",cursor:"pointer",flexShrink:0,
                background:showHint?`${GOLD}33`:`linear-gradient(145deg,${SURF_HI},${SURFACE})`,
                fontSize:15,display:"flex",alignItems:"center",justifyContent:"center",
                boxShadow:SO,transition:"all .15s",
              }}>💡</button>
            </div>
            {activeGroup && activeGroup.sections.length === 1
              ? renderSection(activeGroup.sections[0])
              : activeGroup?.sections.map((id, i) => {
                  const sec = SECTIONS.find(s => s.id === id);
                  const open = openSecs[id] ?? i === 0;
                  return (
                    <div key={id} style={{marginTop: i ? 10 : 0}}>
                      <button onClick={()=>setOpenSecs(o => ({ ...o, [id]: !open }))} style={{
                        width:"100%", display:"flex", alignItems:"center", justifyContent:"space-between", gap:8,
                        padding:"9px 10px", borderRadius:RAD.sm, border:"none", cursor:"pointer", fontFamily:"inherit",
                        background:SURF_LO, boxShadow:SI, color:sec?.color || TEXT, fontSize:13, fontWeight:800,
                        marginBottom: open ? 8 : 0,
                      }}>
                        <span style={{display:"flex",alignItems:"center",gap:8,minWidth:0}}>
                          <span>{sec?.icon}</span>
                          <span style={{whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{sec?.title}</span>
                        </span>
                        <span style={{color:DIM,fontSize:11,flexShrink:0}}>{open ? "▲" : "▼"}</span>
                      </button>
                      {open && renderSection(id)}
                    </div>
                  );
                })}
            <MosaicOverlay phase={mosaicPhase} tileColor={SURFACE}/>
          </div>
        </div>

      </div>


      {installPrompt && !installed && (
        <button onClick={handleInstallClick} style={{
          display:"block", margin:"12px auto 0", background:"rgba(255,255,255,0.05)",
          border:`1px solid ${BORDER}`, color:TEXT, cursor:"pointer",
          padding:"10px 24px", borderRadius:RAD.md, fontSize:13, fontWeight:700,
        }}>📲 Встановити додаток</button>
      )}
      <LogoutButton/>
      <div onClick={forceUpdate} style={{textAlign:"center",padding:"8px 0 2px",color:FAINT,fontSize:13,fontWeight:600,letterSpacing:0.5,cursor:"pointer"}}>
        {APP_VERSION}
      </div>
      <div style={{height:16}}/>
    </>
  );
}

function PushDiag() {
  const { BG_DEEP, DIM, GREEN, RED, GOLD, SO, SI } = useContext(ThemeContext);
  const [status, setStatus] = useState(null);

  async function testLocal() {
    try {
      if (!("Notification" in window)) { setStatus({ ok: false, msg: "Браузер не підтримує нотифікації" }); return; }
      let perm = Notification.permission;
      if (perm === "default") {
        perm = await Notification.requestPermission();
      }
      if (perm !== "granted") {
        setStatus({ ok: false, msg: `Дозвіл: "${perm}" — дозволь нотифікації в налаштуваннях браузера` });
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      await reg.showNotification("🔔 ID4Drive тест", { body: "Сповіщення працюють!", icon: "/favicon.svg" });
      setStatus({ ok: true, msg: "Нотифікація відправлена — перевір системний трей" });
    } catch (e) {
      setStatus({ ok: false, msg: `Помилка: ${e.message}` });
    }
  }

  const perm = typeof Notification !== "undefined" ? Notification.permission : "unknown";
  const permColor = perm === "granted" ? GREEN : perm === "denied" ? RED : GOLD;
  const permLabel = perm === "granted" ? "✅ Дозволено" : perm === "denied" ? "❌ Заблоковано" : "⚠️ Не вирішено";

  return (
    <div style={{display:"flex",flexDirection:"column",gap:8,padding:"4px 0"}}>
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"8px 12px",background:BG_DEEP,borderRadius:RAD.sm,boxShadow:SI}}>
        <span style={{fontSize:12,color:DIM}}>Дозвіл браузера</span>
        <span style={{fontSize:12,fontWeight:800,color:permColor}}>{permLabel}</span>
      </div>
      <div style={{display:"flex",gap:7}}>
        <button onClick={testLocal} style={{
          flex:1,padding:"10px 8px",borderRadius:RAD.sm,border:"none",cursor:"pointer",
          background:`linear-gradient(145deg,rgba(126,217,87,0.18),rgba(126,217,87,0.06))`,
          color:GREEN,fontSize:12,fontWeight:700,boxShadow:SO,
        }}>🔔 Тест повідомлення</button>
      </div>
      {status && (
        <div style={{
          padding:"9px 12px",borderRadius:RAD.sm,fontSize:12,fontWeight:600,
          background:status.ok?"rgba(126,217,87,0.12)":"rgba(239,68,68,0.12)",
          color:status.ok?GREEN:RED,border:`1px solid ${status.ok?"rgba(126,217,87,0.3)":"rgba(239,68,68,0.3)"}`,
        }}>{status.msg}</div>
      )}
    </div>
  );
}
