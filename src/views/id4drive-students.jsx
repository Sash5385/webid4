import { RAD } from "../radius.js";
import { normalizePhoneUA } from "../phone.js";
import { lessonDone, mergedContinuations } from "../lessonMerge.js";
import { useState, useEffect, useContext, useMemo } from "react";
import { createPortal } from "react-dom";
import { ref, onValue, update, push, remove, get, set } from "firebase/database";
import { db, auth } from "../firebase";
import { dbFail } from "../errorReporter.js";

import { ThemeContext } from "../theme.js";
import { useWizardKit, WizardHeader } from "../wizardKit.jsx";
import { UICss, Field, Btn as UIBtn, useFX, useBackClose } from "../ui";
import { makePalette } from "./id4drive-services";
import { STUDENT_COLOR_CHOICES } from "../studentColors";

const M = ["","Січ","Лют","Бер","Кві","Тра","Чер","Лип","Сер","Вер","Жов","Лис","Гру"];
const fmtS = d => { if(!d) return "—"; const [,m,day]=d.split("-"); return `${parseInt(day)} ${M[parseInt(m)]}`; };
const navTo = tab => window.dispatchEvent(new CustomEvent("id4drive-nav", {detail:tab}));

// Мітки поля "Досвід водіння" — те саме, що учень бачить у себе в анкеті
// (webID4client/src/pages/cabinet/ProfileTab.jsx), тут лише для показу адміну.
const EXPERIENCE_LABELS = {
  no_license: "Не маю посвідчення, збираюсь складати іспит",
  has_license: "Маю посвідчення, не маю досвіду водіння",
  novice: "Початківець",
  basic: "Базовий",
  licensed: "З правами",
};

const Svg = (d, s=18, c="white", w=2) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round">{d}</svg>
);

const ICONS = {
  phone:    Svg(<><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.05A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.9.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/></>),
  viber:    Svg(<><path d="M21 12c0 5-4 8-9 8a16 16 0 0 1-4-.7L3 21l1-4C2.5 15.5 2 13.8 2 12c0-5 4-8 9-8s10 3 10 8z"/></>),
  telegram: Svg(<><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></>),
  chat:     Svg(<><path d="M21 12c0 5-4 8-9 8a16 16 0 0 1-4-.7L3 21l1-4C2.5 15.5 2 13.8 2 12c0-5 4-8 9-8s10 3 10 8z"/></>),
  edit:     Svg(<><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4z"/></>),
  ban:      Svg(<><circle cx="12" cy="12" r="9"/><line x1="6" y1="6" x2="18" y2="18"/></>, 18, "white", 2.2),
  unban:    Svg(<><polyline points="20 6 9 17 4 12"/></>, 18, "white", 2.5),
  search:   Svg(<><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></>, 15, "#5a5c62"),
  trash:    Svg(<><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></>, 18, "white", 2),
  bell:     Svg(<><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></>),
  repeat:   Svg(<><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></>),
  history:  Svg(<><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></>),
  link:     Svg(<><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></>),
};

// ─── ACTION BUTTON ───────────────────────────────────────────────
function ActBtn({ icon, label, onClick, color, danger, off }) {
  const { SURFACE, SURF_HI, BG_DEEP, DIM, SO } = useContext(ThemeContext);
  const tint = danger ? "#ef4444" : color;
  const bg = tint
    ? `linear-gradient(155deg,color-mix(in srgb,${tint} 45%,${BG_DEEP}) 0%,${BG_DEEP} 100%)`
    : `linear-gradient(145deg,${SURF_HI},${SURFACE})`;
  return (
    <button className="act-btn" disabled={off} onClick={onClick} style={{background:bg,boxShadow:SO,...(off && {opacity:0.4,cursor:"default"})}}>
      {icon}
      <span style={{color:tint?"#fff":DIM}}>{label}</span>
    </button>
  );
}

// ─── PROGRESS BAR ────────────────────────────────────────────────
function Progress({ hours, offset }) {
  const { BG_DEEP, DIM, FAINT, ACCENT, ACC_HI, GREEN, BLUE, SI } = useContext(ThemeContext);
  const { glow } = useFX();
  const total = hours + (offset || 0);
  const pct = Math.min((total / 40) * 100, 100);
  const done = pct >= 100;
  return (
    <div>
      <div style={{display:"flex",justifyContent:"space-between",marginBottom:4}}>
        <span style={{fontSize:11,color:DIM}}>Прогрес автошколи</span>
        <span style={{fontSize:11,fontWeight:800,color:done?ACCENT:GREEN}}>{total}/40 год · {Math.round(pct)}%</span>
      </div>
      <div style={{height:5,background:BG_DEEP,borderRadius:3,boxShadow:SI,overflow:"hidden"}}>
        {offset > 0 ? (
          <div style={{position:"relative",height:"100%",width:`${pct}%`,borderRadius:3,
            background:done?`linear-gradient(90deg,${ACC_HI},${ACCENT})`:`linear-gradient(90deg,${BLUE},${GREEN})`,
            boxShadow:`0 0 6px ${done?ACCENT:GREEN}44`,overflow:"hidden"}}>
            <div style={{position:"absolute",left:0,top:0,bottom:0,
              width:`${Math.min((offset/total)*100,100)}%`,background:glow(0.18)}}/>
          </div>
        ) : (
          <div style={{height:"100%",width:`${pct}%`,borderRadius:3,
            background:done?`linear-gradient(90deg,${ACC_HI},${ACCENT})`:`linear-gradient(90deg,${BLUE},${GREEN})`,
            boxShadow:`0 0 6px ${done?ACCENT:GREEN}44`}}/>
        )}
      </div>
      {offset > 0 && <div style={{fontSize:9,color:FAINT,marginTop:3}}>з них {offset} год додано · {hours} год тут</div>}
    </div>
  );
}

// ─── STUDENT FORM (shared: new + edit) ───────────────────────────
function StudentForm({ initial, onSave, onCancel, saveLabel="Зберегти", students=[], selfId=null }) {
  const { BG_DEEP, TEXT, FAINT, BORDER, GOLD } = useContext(ThemeContext);
  const [d, setD] = useState(initial);
  const upd = (k,v) => setD(x=>({...x,[k]:v}));
  const valid = (d.name||"").trim();
  // Той самий номер (останні 9 цифр) у іншої картки
  const dupe = last9(d.phone).length === 9 ? students.find(x => x.id !== selfId && last9(x.phone) === last9(d.phone)) : null;
  const save = () => {
    if (!valid) return;
    onSave({ ...d, phone: normalizePhoneUA(d.phone), email: (d.email||"").trim() || null });
  };
  return (
    <div style={{display:"flex",flexDirection:"column",gap:9}}>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:7}}>
        <Field label="Ім'я"      value={d.name||""}     onChange={v=>upd("name",v)}     placeholder="Ім'я Прізвище" style={{marginBottom:0}}/>
        <Field label="Телефон"   value={d.phone||""}    onChange={v=>upd("phone",v)}    placeholder="+380..." style={{marginBottom:0}}/>
        <Field label="Email"     value={d.email||""}    onChange={v=>upd("email",v)}    placeholder="учень@example.com" style={{marginBottom:0}}/>
        <Field label="Знижка ₴/год"  value={d.discount||""} onChange={v=>upd("discount",v.replace(/[^\d]/g,""))} placeholder="0" type="text" inputMode="numeric" style={{marginBottom:0}}/>
        <div>
          <div style={{fontSize:10,color:FAINT,letterSpacing:1,marginBottom:5}}>ТИП</div>
          <div style={{display:"flex",gap:6}}>
            {[["private","Приват."],["school","Автошк."]].map(([k,l])=>(
              <UIBtn key={k} variant={d.type===k?"primary":"ghost"} flex={1}
                style={{padding:"7px 4px",borderRadius:RAD.sm,fontSize:11}}
                onClick={()=>upd("type",k)}>{l}</UIBtn>
            ))}
          </div>
        </div>
      </div>
      {dupe && (
        <div style={{fontSize:12,color:GOLD,background:`${GOLD}1f`,border:`1px solid ${GOLD}59`,borderRadius:RAD.sm,padding:"8px 10px"}}>⚠️ Учень з цим номером уже є: <b>{dupe.name}</b></div>
      )}
      <Field label="Індивідуальна фікс. ціна ₴/год" value={d.customPrice||""} onChange={v=>upd("customPrice",v.replace(/[^\d]/g,""))} placeholder="Стандартна ціна послуги" type="text" inputMode="numeric" style={{marginBottom:0}}/>
      <div onClick={()=>upd("isVip",!d.isVip)} style={{
        display:"flex",alignItems:"center",justifyContent:"space-between",
        padding:"10px 12px",borderRadius:RAD.sm,cursor:"pointer",
        background:d.isVip?"rgba(168,85,247,0.12)":BG_DEEP,
        border:d.isVip?"1px solid rgba(168,85,247,0.35)":`1px solid ${BORDER}`,
      }}>
        <div>
          <div style={{fontSize:12,fontWeight:700,color:d.isVip?"#c084fc":TEXT}}>VIP учень</div>
          <div style={{fontSize:10,color:FAINT,marginTop:2}}>{d.isVip?"Має доступ до VIP слотів":"Без доступу до VIP слотів"}</div>
        </div>
        <div style={{width:36,height:20,borderRadius:RAD.full,position:"relative",background:d.isVip?"linear-gradient(145deg,#a855f7,#7c3aed)":"rgba(255,255,255,0.08)",transition:"background .2s",flexShrink:0}}>
          <div style={{position:"absolute",top:2,left:d.isVip?18:2,width:16,height:16,borderRadius:RAD.full,background:"#fff",transition:"left .2s"}}/>
        </div>
      </div>
      <div onClick={()=>upd("noIntervalLimit",!d.noIntervalLimit)} style={{
        display:"flex",alignItems:"center",justifyContent:"space-between",
        padding:"10px 12px",borderRadius:RAD.sm,cursor:"pointer",
        background:d.noIntervalLimit?"rgba(234,179,8,0.10)":BG_DEEP,
        border:d.noIntervalLimit?"1px solid rgba(234,179,8,0.35)":`1px solid ${BORDER}`,
      }}>
        <div>
          <div style={{fontSize:12,fontWeight:700,color:d.noIntervalLimit?"#eab308":TEXT}}>Без ліміту частоти записів</div>
          <div style={{fontSize:10,color:FAINT,marginTop:2}}>{d.noIntervalLimit?"Ігнорує обмеження мінімального інтервалу":"Застосовується загальне обмеження"}</div>
        </div>
        <div style={{width:36,height:20,borderRadius:RAD.full,position:"relative",background:d.noIntervalLimit?"linear-gradient(145deg,#eab308,#ca8a04)":"rgba(255,255,255,0.08)",transition:"background .2s",flexShrink:0}}>
          <div style={{position:"absolute",top:2,left:d.noIntervalLimit?18:2,width:16,height:16,borderRadius:RAD.full,background:"#fff",transition:"left .2s"}}/>
        </div>
      </div>
      <Field label="Нотатки" value={d.notes||""} onChange={v=>upd("notes",v)} placeholder="Нотатки…" textarea rows={2} style={{marginBottom:0}}/>
      <div style={{display:"flex",gap:7}}>
        <UIBtn variant="primary" flex={1} disabled={!valid} onClick={save}>{saveLabel}</UIBtn>
        <UIBtn variant="ghost"   flex={1} onClick={onCancel}>Скасувати</UIBtn>
      </div>
    </div>
  );
}

// ─── NEW STUDENT WIZARD ──────────────────────────────────────────
// Покроковий майстер нового учня — той самий вигляд, що й майстер нового запису
// (NewBookingModal у schedule/modals.jsx): картка по центру, кроки, «Назад/Далі».
// У темі «Туман» — скляна шторка і синій акцент.
// Редагування учня лишається на StudentForm (одне вікно).
function NewStudentWizard({ initial, onSave, onClose, students = [] }) {
  const { SURF_LO, BORDER, TEXT, DIM, FAINT, SI } = useContext(ThemeContext);
  // Кольори/кнопки/шапка — спільні з майстром нового запису (wizardKit.jsx)
  const { OKC, R, BTN, INP: INP0, btnSecondary, btnPrimary: primary, card, chip, shade, ink } = useWizardKit();
  useBackClose(true, onClose);
  const [d, setD] = useState(initial);
  const upd = (k, v) => setD(x => ({ ...x, [k]: v }));
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const STEPS = [
    { ic: "👤", t: "Контакти" },
    { ic: "💳", t: "Тип і ціна" },
    { ic: "⚙️", t: "Опції" },
  ];
  const nameOk = (d.name || "").trim().length > 1;
  // Дубль: той самий номер (останні 9 цифр) у вже існуючого учня
  const key = last9(d.phone);
  const dupe = key.length === 9 ? students.find(x => last9(x.phone) === key) : null;
  const last = step === STEPS.length - 1;
  const INP = { ...INP0, boxShadow:SI };
  const LBL = { fontSize:11, fontWeight:800, color:FAINT, letterSpacing:1, margin:"0 2px 6px" };
  const save = async () => {
    if (!nameOk || saving) return;
    setSaving(true);
    try {
      await onSave({ ...d, phone: normalizePhoneUA(d.phone), email: (d.email || "").trim() || null });
    } finally { setSaving(false); }
  };
  const toggleRow = (key, title, on, offHint, onHint, c) => (
    <div onClick={() => upd(key, !d[key])} style={{
      display:"flex", alignItems:"center", justifyContent:"space-between", gap:10,
      padding:"12px 13px", borderRadius:R, cursor:"pointer",
      background:on ? `${c}1f` : SURF_LO, border:`1.5px solid ${on ? `${c}88` : BORDER}`,
    }}>
      <div style={{ minWidth:0 }}>
        <div style={{ fontSize:14, fontWeight:800, color:on ? c : TEXT }}>{title}</div>
        <div style={{ fontSize:12, color:DIM, marginTop:2 }}>{on ? onHint : offHint}</div>
      </div>
      <div style={{ width:40, height:22, borderRadius:RAD.full, position:"relative", flexShrink:0, background:on ? c : ink(0.1), transition:"background .2s" }}>
        <div style={{ position:"absolute", top:2, left:on ? 20 : 2, width:18, height:18, borderRadius:RAD.full, background:"#fff", transition:"left .2s" }}/>
      </div>
    </div>
  );
  const num = v => v.replace(/[^\d]/g, "");

  const body = () => {
    if (step === 0) return (
      <div style={{ display:"flex", flexDirection:"column", gap:12 }}>
        <div><div style={LBL}>ІМ'Я *</div>
          <input autoFocus value={d.name || ""} onChange={e => upd("name", e.target.value)} placeholder="Ім'я Прізвище" style={INP}/></div>
        <div><div style={LBL}>ТЕЛЕФОН</div>
          <input value={d.phone || ""} onChange={e => upd("phone", e.target.value)} placeholder="+380..." inputMode="tel" style={INP}/>
          {dupe && (
            <div style={{ fontSize:12, color:"#eab308", background:"rgba(234,179,8,0.12)", border:"1px solid rgba(234,179,8,0.35)", borderRadius:RAD.sm, padding:"8px 10px", marginTop:8 }}>
              ⚠️ Учень з цим номером уже є: <b>{dupe.name}</b>
            </div>
          )}</div>
        <div><div style={LBL}>EMAIL</div>
          <input value={d.email || ""} onChange={e => upd("email", e.target.value)} placeholder="учень@example.com" inputMode="email" style={INP}/></div>
      </div>
    );
    if (step === 1) return (
      <div style={{ display:"flex", flexDirection:"column", gap:12 }}>
        <div><div style={LBL}>ТИП</div>
          <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:8 }}>
            {[["private", "🚗 Приватний"], ["school", "🏫 Автошкола"]].map(([k, l]) => {
              const on = d.type === k;
              return <button key={k} onClick={() => upd("type", k)} style={BTN(on ? { border:`1.5px solid ${OKC}`, background:`${OKC}1f`, color:OKC } : {})}>{l}</button>;
            })}
          </div></div>
        <div><div style={LBL}>ЗНИЖКА ₴/ГОД</div>
          <input value={d.discount || ""} onChange={e => upd("discount", num(e.target.value))} placeholder="0" inputMode="numeric" style={INP}/></div>
        <div><div style={LBL}>ІНДИВІДУАЛЬНА ФІКС. ЦІНА ₴/ГОД</div>
          <input value={d.customPrice || ""} onChange={e => upd("customPrice", num(e.target.value))} placeholder="Стандартна ціна послуги" inputMode="numeric" style={INP}/></div>
      </div>
    );
    return (
      <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
        {toggleRow("isVip", "👑 VIP учень", !!d.isVip, "Без доступу до VIP слотів", "Має доступ до VIP слотів", "#a855f7")}
        {toggleRow("noIntervalLimit", "Без ліміту частоти записів", !!d.noIntervalLimit, "Застосовується загальне обмеження", "Ігнорує обмеження мінімального інтервалу", "#eab308")}
        <div><div style={LBL}>НОТАТКИ</div>
          <textarea value={d.notes || ""} onChange={e => upd("notes", e.target.value)} placeholder="Нотатки…" rows={3} style={{ ...INP, resize:"vertical" }}/></div>
      </div>
    );
  };

  return (
    <div onClick={onClose} style={{ position:"fixed", inset:0, zIndex:200, background:shade(0.55), backdropFilter:"blur(8px)",
      display:"flex", alignItems:"center", justifyContent:"center" }}>
      <div onClick={e => e.stopPropagation()} style={{
        position:"relative", width:"calc(100% - 24px)", maxWidth:440, maxHeight:"88vh",
        ...card,
        display:"flex", flexDirection:"column", overflow:"hidden",
      }}>
        <WizardHeader steps={STEPS} step={step} sub="Новий учень" onClose={onClose}/>
        {step > 0 && nameOk && (
          <div style={{ display:"flex", justifyContent:"center", padding:"10px 14px 0", flexShrink:0 }}>
            <button onClick={() => setStep(0)} style={chip}>{d.name}</button>
          </div>
        )}
        <div style={{ flex:1, minHeight:0, overflowY:"auto", padding:"14px 14px 4px" }}>{body()}</div>
        <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:8, padding:"12px 14px 14px", flexShrink:0 }}>
          {step === 0
            ? <button onClick={onClose} style={btnSecondary}>Скасувати</button>
            : <button onClick={() => setStep(step - 1)} style={btnSecondary}><span>‹</span><span>Назад</span></button>}
          {last
            ? <button disabled={!nameOk || saving} onClick={save} style={primary(nameOk && !saving)}>{saving ? "Збереження…" : dupe ? "Усе одно додати" : "✓ Додати"}</button>
            : <button disabled={!nameOk} onClick={() => setStep(step + 1)} style={primary(nameOk)}><span>Далі</span><span>›</span></button>}
        </div>
      </div>
    </div>
  );
}

// ─── STUDENT CARD (colorway card) ────────────────────────────────
function StudentCard({ s, onSelect, settings }) {
  const theme = useContext(ThemeContext);
  const { BG_DEEP, GREEN, GOLD, RED } = theme;
  const { shade, glow } = useFX();
  // Колір картки учня — той самий, що обраний для послуги цього типу
  // (Автошкола/Приватний) на вкладці «Послуги», а не фіксований GREEN/GOLD.
  const PALETTE = makePalette(theme);
  const colorOf = id => PALETTE.find(p=>p.id===id)?.color || GREEN;
  const matchedSvc = (settings?.services || []).find(sv => sv.type === s.type && sv.active)
                   || (settings?.services || []).find(sv => sv.type === s.type);
  const typeColor = matchedSvc ? colorOf(matchedSvc.colorId) : (s.type === "school" ? GREEN : GOLD);
  const typeLabel = s.type === "school" ? "Автошкола" : "Приватний";
  const ini       = s.name.split(" ").map(w=>w[0]).slice(0,2).join("");
  const barColor  = s.blocked ? RED : typeColor;

  return (
    <div
      onClick={() => onSelect(s)}
      style={{
        position:"relative",overflow:"hidden",borderRadius:RAD.md,cursor:"pointer",
        padding:"22px 11px 21px",display:"flex",alignItems:"center",gap:9,
        background:`linear-gradient(155deg,color-mix(in srgb,${barColor} 48%,${BG_DEEP}) 0%,color-mix(in srgb,${barColor} 16%,${BG_DEEP}) 100%)`,
        border:`1px solid color-mix(in srgb,${barColor} 42%,transparent)`,
        boxShadow:`-2px 5px 13px ${shade(0.4)},inset 1px 1px 0 ${glow(0.15)}`,
        opacity:s.blocked?0.85:1,
      }}
    >
      <div style={{position:"absolute",pointerEvents:"none",top:0,right:"6%",width:"55%",height:"45%",zIndex:1,
        background:"radial-gradient(ellipse at top right,rgba(255,255,255,0.18) 0%,transparent 65%)"}}/>

      <div style={{position:"relative",zIndex:2,width:34,height:34,borderRadius:RAD.sm,flexShrink:0,
        background:"rgba(0,0,0,0.25)",display:"flex",alignItems:"center",justifyContent:"center",
        fontSize:12,fontWeight:900,color:"#fff"}}>{ini}</div>

      <div style={{position:"relative",zIndex:2,flex:1,minWidth:0}}>
        <div style={{fontSize:12.5,fontWeight:800,color:"#fff",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
          {s.isVip && "👑 "}{s.name}{s.blocked && <span style={{fontSize:9,marginLeft:6}}>🚫</span>}
          {s.guest && <span title="Швидкий запис: номер не підтверджено" style={{fontSize:9,marginLeft:6,opacity:0.9}}>⚡</span>}
        </div>
        <div style={{fontSize:10,color:"rgba(255,255,255,0.8)",fontWeight:700,marginTop:1}}>{typeLabel}</div>
      </div>

      <button onClick={e=>{e.stopPropagation();window.__openChatUid=s.id;navTo("chats");}} style={{position:"relative",zIndex:2,background:"rgba(0,0,0,0.25)",border:"none",borderRadius:RAD.sm,cursor:"pointer",width:26,height:26,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
        {ICONS.chat}
      </button>
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.6)" strokeWidth="2.5" strokeLinecap="round" style={{position:"relative",zIndex:2,flexShrink:0}}>
        <polyline points="9 18 15 12 9 6"/>
      </svg>
    </div>
  );
}

const last9 = p => String(p||"").replace(/\D/g,"").slice(-9);

// Новий учень схожий на «заглушку» адміна, але збіг не підтверджено (SMS/Google) — сервер не обʼєднав сам.
// Адмін перевіряє й обʼєднує (функція mergeStudent) або відхиляє.
function MergeRow({ uid, cand }) {
  const { TEXT, FAINT, GOLD, GREEN, RED } = useContext(ThemeContext);
  const { glow } = useFX();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const by = { phone:"за телефоном", email:"за поштою", name:"за імʼям" }[cand.by] || "";
  const merge = async () => {
    if (!window.confirm(`Обʼєднати з карткою «${cand.name}»? Її записи, знижка й нотатки перейдуть цьому учню.`)) return;
    setBusy(true); setErr("");
    try {
      const token = await auth.currentUser?.getIdToken();
      const r = await fetch("/api/merge-student", { method:"POST", headers:{ "Content-Type":"application/json", Authorization:`Bearer ${token}` }, body: JSON.stringify({ uid, key: cand.key }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) setErr(j.error || `Помилка ${r.status}`);
    } catch (e) { setErr(String(e?.message || e)); }
    setBusy(false);
  };
  const dismiss = () => update(ref(db, `users/${uid}`), { mergeCandidate: null, [`mergeDismissed/${cand.key}`]: true }).catch(dbFail("students:merge-dismiss"));
  const btn = (c) => ({ fontSize:11, fontWeight:800, padding:"6px 10px", borderRadius:RAD.xs, border:"none", cursor:"pointer", fontFamily:"inherit", color:c, background:`${c}1f` });
  return (
    <div data-testid="merge-row" style={{display:"flex",flexDirection:"column",gap:8,borderRadius:RAD.sm,padding:"10px 13px",background:glow(0.04),border:`1px solid ${GOLD}66`}}>
      <div style={{display:"flex",alignItems:"center",gap:10}}>
        <span style={{fontSize:16,lineHeight:1}}>🔗</span>
        <div style={{flex:1,minWidth:0}}>
          <div style={{fontSize:12,fontWeight:700,color:TEXT}}>Схожий на картку «{cand.name}» {by}</div>
          <div style={{fontSize:10,color:FAINT,marginTop:2}}>Дані учень вписав сам, не підтверджено — перевірте, що це та сама людина</div>
        </div>
      </div>
      {err && <div style={{fontSize:11,color:RED}}>{err}</div>}
      <div style={{display:"flex",gap:6,justifyContent:"flex-end"}}>
        <button data-testid="merge-no" onClick={dismiss} disabled={busy} style={btn(FAINT)}>Ні</button>
        <button data-testid="merge-yes" onClick={merge} disabled={busy} style={btn(GREEN)}>{busy ? "…" : "Обʼєднати"}</button>
      </div>
    </div>
  );
}

// ─── STUDENT DETAIL SHEET ────────────────────────────────────────
const MANEUVER_LABELS = { rozvorot:"Розворот", parking90:"Паркування 90", parking45:"Паркування 45" };

// Результати 3D-тренажера маршрутів (users/{uid}/trainerRuns, пише клієнтський застосунок)
function TrainerRuns({ runs }) {
  const { BORDER, TEXT, DIM, FAINT, GREEN, RED, GOLD } = useContext(ThemeContext);
  const [open, setOpen] = useState(null);
  const [all, setAll] = useState(false);
  const list = useMemo(() => Object.entries(runs || {}).map(([k, r]) => ({ k, ...r })).sort((a, b) => (b.at || 0) - (a.at || 0)), [runs]);
  if (!list.length) return null;
  const passed = list.filter(r => r.passed).length;
  const shown = all ? list : list.slice(0, 5);
  const mmss = t => `${Math.floor((t || 0) / 60)}:${String((t || 0) % 60).padStart(2, "0")}`;
  const fmtD = at => { const d = new Date(at || 0); const p = n => String(n).padStart(2, "0"); return `${p(d.getDate())}.${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`; };
  return (
    <div style={{background:"rgba(255,255,255,0.04)",borderRadius:RAD.sm,padding:"10px 12px",border:`1px solid ${BORDER}`}}>
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:8}}>
        <div style={{fontSize:11,fontWeight:800,color:TEXT}}>🚦 3D-тренажер маршрутів</div>
        <div style={{fontSize:10,color:DIM}}>Спроб: {list.length} · складено: <span style={{color:GREEN,fontWeight:800}}>{passed}</span></div>
      </div>
      <div style={{display:"flex",flexDirection:"column",gap:4}}>
        {shown.map(r => (
          <div key={r.k}>
            <div onClick={() => setOpen(open === r.k ? null : r.k)} style={{display:"flex",alignItems:"center",gap:8,fontSize:11,cursor:"pointer",padding:"4px 2px"}}>
              <span style={{width:14,textAlign:"center"}}>{r.passed ? "✅" : "❌"}</span>
              <span style={{color:DIM,minWidth:74}}>{fmtD(r.at)}</span>
              <span style={{color:TEXT,fontWeight:700}}>{r.route >= 8041 ? `ТСЦ8041·${Math.round((r.route - 8041) * 10)}` : `М${r.route}`}</span>
              <span style={{color:FAINT}}>{r.mode === "exam" ? "іспит" : "навчання"}</span>
              <span style={{color:FAINT,marginLeft:"auto"}}>{mmss(r.time)}</span>
              <span style={{color:(r.faults||[]).some(f => f.severity === "serious") ? RED : (r.faults||[]).length ? GOLD : GREEN,fontWeight:800,minWidth:16,textAlign:"right"}}>{(r.faults||[]).length}</span>
            </div>
            {open === r.k && (
              <div style={{margin:"2px 0 6px 22px",fontSize:10.5,color:DIM,display:"flex",flexDirection:"column",gap:3}}>
                <div style={{color:r.passed ? GREEN : RED,fontWeight:700}}>{r.passed ? "Склав" : "Не склав"}: {r.reason}</div>
                {(r.faults||[]).length === 0 && <div>Без зауважень</div>}
                {(r.faults||[]).map((f, i) => (
                  <div key={i}><span style={{color:FAINT}}>{mmss(f.t)}</span> — {f.message}{f.severity === "serious" ? <span style={{color:RED}}> (груба)</span> : null}</div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
      {list.length > 5 && (
        <div onClick={() => setAll(!all)} style={{fontSize:10,color:DIM,marginTop:6,cursor:"pointer",textAlign:"center"}}>{all ? "Згорнути" : `Показати всі (${list.length})`}</div>
      )}
    </div>
  );
}

function StudentDetailSheet({ s, students=[], onClose, onUpdate, onDelete, onBlock, onRemoveBadge, autoOpenHistory, slotColor, autoColors, onColorChange }) {
  const { BG_DEEP, SURF_HI, SURFACE, BORDER, TEXT, DIM, FAINT, GREEN, BLUE, GOLD, RED, SO, SI, SHEET } = useContext(ThemeContext);
  const { shade, glow, ink } = useFX();
  const [closing,      setClosing]     = useState(false);
  const [colorOpen, setColorOpen] = useState(false);
  const [editMode,     setEditMode]    = useState(false);
  const [confirmDel,   setConfirmDel]  = useState(false);
  const [pendingDelete,setPendingDelete] = useState(false);
  const [pushOpen,     setPushOpen]    = useState(false);
  const [pushTitle,    setPushTitle]   = useState("Повідомлення");
  const [pushBody,     setPushBody]    = useState("");
  const [pushSending,  setPushSending] = useState(false);
  const [pushSent,     setPushSent]    = useState(false);
  const [pushError,    setPushError]   = useState(null);
  const [historyOpen,    setHistoryOpen]    = useState(false);
  const [history,        setHistory]        = useState(null); // null = ще не завантажено
  const [historyLoading, setHistoryLoading] = useState(false);
  const [inviteOpen,      setInviteOpen]      = useState(false);
  const [inviteLink,      setInviteLink]      = useState("");
  const [inviteGenerating,setInviteGenerating]= useState(false);
  const [inviteError,     setInviteError]     = useState(null);

  const toggleHistory = () => {
    if (historyOpen) { setHistoryOpen(false); return; }
    setHistoryOpen(true);
    if (history !== null) return;
    setHistoryLoading(true);
    // Записи, створені адміном до реєстрації учня, лежать у bookings/guest_<телефон> —
    // підтягуємо їх разом з основним uid (інакше години з них не враховуються).
    const guestDigits = (s.phone||"").replace(/\D/g,"");
    const guestUid = guestDigits && !String(s.id).startsWith("guest_") ? `guest_${guestDigits}` : null;
    Promise.all([
      get(ref(db, `bookings/${s.id}`)),
      guestUid ? get(ref(db, `bookings/${guestUid}`)).catch(() => null) : Promise.resolve(null),
    ]).then(([snap, gSnap]) => {
      const data = { ...((gSnap && gSnap.val()) || {}), ...(snap.val() || {}) };
      const today = new Date(new Date().toDateString());
      const list = Object.entries(data).filter(([, b]) => b).map(([id, b]) => ({ id, ...b }))
        .filter(b => b.date && (new Date(b.date) < today || lessonDone(b))) // і сьогоднішні, що вже закінчились
        .sort((a, b) => b.date.localeCompare(a.date) || (b.time||'').localeCompare(a.time||''));
      setHistory(list);
    }).catch(() => setHistory([]))
      .finally(() => setHistoryLoading(false));
  };

  const getDurMin = b => b.durMin ?? (b.durationHours ? b.durationHours * 60 : 60);
  const fmtHours = min => {
    const h = (min || 60) / 60;
    return (Number.isInteger(h) ? h : h.toFixed(1)) + " год";
  };
  const historyStats = (() => {
    const attended = (history || []).filter(b => lessonDone(b));
    const totalMin = attended.reduce((sum, b) => sum + getDurMin(b), 0);
    return { count: attended.length - mergedContinuations(attended, () => 1, b => b.id).size, hours: totalMin / 60 };
  })();

  // Перехід із модалки запису ("Історія") — розгорнути історію одразу при відкритті картки
  useEffect(() => {
    if (autoOpenHistory && s && !historyOpen) toggleHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpenHistory, s?.id]);

  // Посилання-запрошення: учень переходить по ньому, реєструється сам —
  // Cloud Function onNewStudentRegistered (webid4/functions/index.js)
  // зливає знижку/фікс.ціну/нотатки/години з цієї (створеної вручну)
  // картки у щойно зареєстрований акаунт учня.
  const generateInvite = async () => {
    if (inviteGenerating) return;
    setInviteGenerating(true); setInviteError(null);
    try {
      const inviteRef = await push(ref(db, "invites"), { studentKey: s.id, createdAt: Date.now() });
      setInviteLink(`https://id4drive.pro/auth?invite=${inviteRef.key}`);
      setInviteOpen(true);
    } catch (e) {
      setInviteError("Помилка: " + e.message);
    } finally {
      setInviteGenerating(false);
    }
  };

  // Персональне повідомлення учню: пишемо запит у adminPush/{id}, cloud function onAdminPush
  // читає токен учня й шле FCM (плюс внутрішнє сповіщення в NotifTab).
  const sendPushToStudent = async () => {
    if (!s.registered || !pushBody.trim() || pushSending) return;
    setPushSending(true); setPushError(null);
    try {
      await push(ref(db, "adminPush"), {
        uid: s.id,
        title: pushTitle.trim() || "Повідомлення",
        body: pushBody.trim(),
        createdAt: Date.now(),
      });
      setPushSent(true);
      setPushBody("");
    } catch (e) {
      setPushError("Помилка: " + e.message);
    } finally {
      setPushSending(false);
    }
  };

  const typeColor = s.type === "school" ? GREEN : GOLD;
  const typeLabel = s.type === "school" ? "Автошкола" : "Приватний";
  const phone     = (s.phone||"").replace(/\D/g,"");
  const ini       = s.name.split(" ").map(w=>w[0]).slice(0,2).join("");
  const barColor  = s.blocked ? RED : typeColor;

  const _close = () => setClosing(true);
  useBackClose(true, _close);

  return (
    <>
      <style>{`
        @keyframes _sd-up{from{transform:translateY(100%)}to{transform:translateY(0)}}
        @keyframes _sd-down{from{transform:translateY(0);opacity:1}to{transform:translateY(100%);opacity:0}}
        @keyframes _sd-bg-in{from{opacity:0}to{opacity:1}}
        @keyframes _sd-bg-out{from{opacity:1}to{opacity:0}}
      `}</style>
      <div
        onClick={closing ? undefined : _close}
        style={{
          position:"fixed",inset:0,zIndex:200,
          background:shade(0.55),backdropFilter:"blur(8px)",
          display:"flex",alignItems:"flex-end",justifyContent:"center",
          animation:closing ? `_sd-bg-out 0.26s ease-in forwards` : `_sd-bg-in 0.2s ease-out`,
        }}
      >
        <div
          onClick={e=>e.stopPropagation()}
          onAnimationEnd={closing ? ()=>{
            setClosing(false);
            if (pendingDelete) onDelete(s.id);
            onClose();
          } : undefined}
          style={{
            width:"100%",maxWidth:480,
            background:`linear-gradient(165deg,color-mix(in srgb,${barColor} 24%,${BG_DEEP}) 0%,${BG_DEEP} 60%)`,
            borderRadius:"24px 24px 0 0",
            boxShadow:`0 -2px 0 ${glow(0.08)},0 -16px 60px ${shade(0.8)}`,
            display:"flex",flexDirection:"column",
            maxHeight:"92vh",overflow:"hidden",
            pointerEvents:closing?"none":undefined,
            animation:closing ? `_sd-down 0.26s ease-in forwards` : `_sd-up 0.38s cubic-bezier(0.34,1.56,0.64,1)`,
          }}
        >
          {/* Handle */}
          <div style={{width:36,height:4,borderRadius:2,background:glow(0.15),margin:"10px auto 0",flexShrink:0}} />

          {/* Header */}
          <div style={{
            display:"flex",alignItems:"center",gap:10,padding:"14px 16px 12px",
            borderBottom:`1px solid ${BORDER}`,flexShrink:0,
          }}>
            <div className="icon3d" style={{
              width:42,height:42,borderRadius:RAD.md,flexShrink:0,
              background:`linear-gradient(145deg,${barColor}44,${barColor}18)`,
              fontSize:15,fontWeight:900,color:barColor,
            }}>{ini}</div>
            <div style={{flex:1,minWidth:0}}>
              <div style={{fontSize:15,fontWeight:800,color:s.blocked?DIM:TEXT,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
                {s.name}{s.blocked && <span style={{fontSize:10,color:RED,marginLeft:6}}>🚫</span>}
              </div>
              <div style={{fontSize:11,color:typeColor,fontWeight:700,marginTop:2}}>{typeLabel}</div>
            </div>
            <div onClick={_close} style={{
              width:28,height:28,borderRadius:RAD.sm,background:"rgba(239,68,68,0.18)",
              display:"flex",alignItems:"center",justifyContent:"center",
              cursor:"pointer",color:"#ef4444",fontSize:14,fontWeight:800,userSelect:"none",flexShrink:0,
            }}>✕</div>
          </div>

          {/* Body (scrollable) */}
          <div style={{flex:1,overflowY:"auto",padding:"14px 16px calc(28px + env(safe-area-inset-bottom))",display:"flex",flexDirection:"column",gap:10}}>

            {editMode ? (
              <StudentForm students={students} selfId={s.id}
                initial={{name:s.name,phone:s.phone,email:s.email||"",discount:s.discount??0,customPrice:s.customPrice??"",notes:s.notes||"",type:s.type,isVip:s.isVip||false,noIntervalLimit:s.noIntervalLimit||false}}
                onSave={patch=>{
                  onUpdate(s.id,{...patch, discount:Number(patch.discount)||0, customPrice:patch.customPrice?Number(patch.customPrice):null});
                  setEditMode(false);
                }}
                onCancel={()=>setEditMode(false)}
              />
            ) : confirmDel ? (
              <div style={{background:"rgba(239,68,68,0.08)",border:"1px solid rgba(239,68,68,0.25)",borderRadius:RAD.md,padding:"14px 14px",display:"flex",flexDirection:"column",gap:9}}>
                <div style={{fontSize:13,fontWeight:800,color:"#fca5a5"}}>Видалити учня назавжди?</div>
                <div style={{fontSize:12,color:DIM}}>Майбутні уроки учня буде скасовано. Цю дію не можна скасувати.</div>
                <div style={{display:"flex",gap:7}}>
                  <button onClick={()=>{setPendingDelete(true);_close();}} style={{flex:1,padding:"10px",borderRadius:RAD.sm,border:"none",cursor:"pointer",background:"linear-gradient(145deg,rgba(239,68,68,.5),rgba(185,28,28,.4))",color:"#fff",fontSize:13,fontWeight:700,boxShadow:SO,fontFamily:"inherit"}}>Так, видалити</button>
                  <button onClick={()=>setConfirmDel(false)} style={{flex:1,padding:"10px",borderRadius:RAD.sm,border:"none",cursor:"pointer",background:`linear-gradient(145deg,${SURF_HI},${SURFACE})`,color:DIM,fontSize:13,fontWeight:700,boxShadow:SO,fontFamily:"inherit"}}>Скасувати</button>
                </div>
              </div>
            ) : pushOpen ? (
              <div style={{display:"flex",flexDirection:"column",gap:10}}>
                <div style={{fontSize:13,fontWeight:800,color:GOLD}}>📢 Повідомлення учню: {s.name}</div>
                {!s.registered && <div style={{fontSize:12,color:"#fca5a5",lineHeight:1.4}}>В учня ще немає акаунта — повідомлення він не отримає. Зателефонуйте або надішліть запрошення.</div>}
                <input value={pushTitle} onChange={e=>{setPushTitle(e.target.value);setPushSent(false);}} placeholder="Заголовок"
                  style={{background:glow(0.04),border:`1px solid ${BORDER}`,outline:"none",color:TEXT,fontSize:13,padding:"9px 12px",borderRadius:RAD.sm,boxShadow:SI,width:"100%",boxSizing:"border-box",fontFamily:"inherit"}}/>
                <textarea value={pushBody} onChange={e=>{setPushBody(e.target.value);setPushSent(false);}} placeholder="Текст сповіщення" rows={3}
                  style={{background:glow(0.04),border:`1px solid ${BORDER}`,outline:"none",color:TEXT,fontSize:13,padding:"9px 12px",borderRadius:RAD.sm,boxShadow:SI,width:"100%",boxSizing:"border-box",fontFamily:"inherit",resize:"vertical"}}/>
                {pushError && <div style={{fontSize:12,color:"#fca5a5"}}>{pushError}</div>}
                {pushSent && <div style={{fontSize:12,fontWeight:700,color:GREEN}}>✓ Надіслано</div>}
                <div style={{display:"flex",gap:7}}>
                  <button disabled={!s.registered||!pushBody.trim()||pushSending} onClick={sendPushToStudent}
                    style={{flex:1,padding:"10px",borderRadius:RAD.sm,border:"none",cursor:(!s.registered||!pushBody.trim()||pushSending)?"default":"pointer",opacity:(!s.registered||!pushBody.trim()||pushSending)?0.5:1,background:`linear-gradient(145deg,${GOLD}cc,${GOLD}88)`,color:"#1a1a1a",fontSize:13,fontWeight:800,boxShadow:SO,fontFamily:"inherit"}}>{pushSending?"…":"Надіслати"}</button>
                  <button onClick={()=>{setPushOpen(false);setPushSent(false);setPushError(null);}}
                    style={{flex:1,padding:"10px",borderRadius:RAD.sm,border:"none",cursor:"pointer",background:`linear-gradient(145deg,${SURF_HI},${SURFACE})`,color:DIM,fontSize:13,fontWeight:700,boxShadow:SO,fontFamily:"inherit"}}>Назад</button>
                </div>
              </div>
            ) : inviteOpen ? (
              <div style={{display:"flex",flexDirection:"column",gap:10}}>
                <div style={{fontSize:13,fontWeight:800,color:GOLD}}>🔗 Запросити: {s.name}</div>
                <div style={{fontSize:11,color:DIM,lineHeight:1.5}}>Учень переходить за посиланням, сам реєструється — знижка/фікс.ціна/нотатки з цієї картки автоматично перенесуться на його акаунт.</div>
                <div style={{background:glow(0.04),border:`1px solid ${BORDER}`,borderRadius:RAD.sm,padding:"9px 12px",fontSize:12,color:TEXT,wordBreak:"break-all"}}>{inviteLink}</div>
                {inviteError && <div style={{fontSize:12,color:"#fca5a5"}}>{inviteError}</div>}
                <div style={{display:"flex",gap:7}}>
                  <button onClick={()=>navigator.clipboard?.writeText(inviteLink).catch(()=>{})}
                    style={{flex:1,padding:"10px",borderRadius:RAD.sm,border:"none",cursor:"pointer",background:`linear-gradient(145deg,${GOLD}cc,${GOLD}88)`,color:"#1a1a1a",fontSize:13,fontWeight:800,boxShadow:SO,fontFamily:"inherit"}}>Копіювати</button>
                  <button onClick={()=>{window.open(`viber://forward?text=${encodeURIComponent(inviteLink)}`,"_blank");}}
                    style={{flex:1,padding:"10px",borderRadius:RAD.sm,border:"none",cursor:"pointer",background:`linear-gradient(145deg,${SURF_HI},${SURFACE})`,color:TEXT,fontSize:13,fontWeight:700,boxShadow:SO,fontFamily:"inherit"}}>Вайбер</button>
                  <button onClick={()=>{window.open(`https://t.me/share/url?url=${encodeURIComponent(inviteLink)}`,"_blank");}}
                    style={{flex:1,padding:"10px",borderRadius:RAD.sm,border:"none",cursor:"pointer",background:`linear-gradient(145deg,${SURF_HI},${SURFACE})`,color:TEXT,fontSize:13,fontWeight:700,boxShadow:SO,fontFamily:"inherit"}}>Телеграм</button>
                </div>
                <button onClick={()=>{setInviteOpen(false);setInviteError(null);}}
                  style={{padding:"10px",borderRadius:RAD.sm,border:"none",cursor:"pointer",background:`linear-gradient(145deg,${SURF_HI},${SURFACE})`,color:DIM,fontSize:13,fontWeight:700,boxShadow:SO,fontFamily:"inherit"}}>Назад</button>
              </div>
            ) : (
              <>
                {/* Phone + discount */}
                <div style={{display:"flex",gap:8}}>
                  <div style={{flex:1,background:glow(0.04),borderRadius:RAD.sm,padding:"9px 12px",border:`1px solid ${BORDER}`}}>
                    <div style={{fontSize:9,color:FAINT,letterSpacing:1,textTransform:"uppercase",marginBottom:3}}>Телефон</div>
                    <div style={{fontSize:14,fontWeight:700,color:TEXT}}>{s.phone||"—"}</div>
                  </div>
                  <div style={{width:88,background:glow(0.04),borderRadius:RAD.sm,padding:"9px 12px",border:`1px solid ${BORDER}`,textAlign:"center"}}>
                    <div style={{fontSize:9,color:FAINT,letterSpacing:1,textTransform:"uppercase",marginBottom:3}}>Знижка/год</div>
                    <div style={{fontSize:18,fontWeight:900,color:s.discount>0?GOLD:DIM}}>{s.discount||0}₴</div>
                  </div>
                </div>

                {/* Колір слота учня (діє, коли автокольори вимкнено в Налаштуваннях → Сітка) */}
                <div style={{background:glow(0.04),borderRadius:RAD.sm,padding:"10px 12px",border:`1px solid ${BORDER}`}}>
                  <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10}}>
                    <div style={{fontSize:9,color:FAINT,letterSpacing:1,textTransform:"uppercase"}}>Колір слота</div>
                    <button onClick={()=>setColorOpen(true)} style={{
                      display:"flex",alignItems:"center",gap:8,padding:"5px 10px 5px 6px",borderRadius:RAD.lg,cursor:"pointer",
                      background:glow(0.06),border:`1px solid ${BORDER}`,color:TEXT,fontSize:12,fontWeight:700,fontFamily:"inherit",
                    }}>
                      <span style={{
                        width:20,height:20,borderRadius:"50%",display:"inline-flex",alignItems:"center",justifyContent:"center",
                        background:slotColor||"transparent",border:slotColor?"none":`1.5px dashed ${DIM}`,color:DIM,fontSize:11,
                      }}>{slotColor?"":"∅"}</span>
                      {slotColor?"Змінити":"Обрати"}
                    </button>
                  </div>
                  {autoColors && (
                    <div style={{fontSize:10,color:FAINT,marginTop:8,lineHeight:1.4}}>
                      Зараз кольори розподіляються автоматично. Обраний колір діятиме після вимкнення «Автокольори учнів» в Налаштуваннях → Сітка.
                    </div>
                  )}
                </div>
                {colorOpen && createPortal(
                  <div onClick={()=>setColorOpen(false)} style={{
                    position:"fixed",inset:0,zIndex:400,background:"rgba(0,0,0,0.6)",
                    display:"flex",alignItems:"center",justifyContent:"center",padding:16,
                  }}>
                    <div onClick={e=>e.stopPropagation()} style={{
                      width:"100%",maxWidth:340,padding:14,borderRadius:RAD.md,
                      background:SHEET || `linear-gradient(145deg,${SURF_HI},${SURFACE})`,border:`1px solid ${BORDER}`,boxShadow:SO,
                    }}>
                      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10}}>
                        <div style={{fontSize:14,fontWeight:800,color:TEXT}}>Колір слота</div>
                        <button onClick={()=>setColorOpen(false)} style={{background:"none",border:"none",color:DIM,fontSize:22,lineHeight:1,cursor:"pointer"}}>×</button>
                      </div>
                      <div style={{display:"grid",gridTemplateColumns:"repeat(10,1fr)",gap:6}}>
                        {STUDENT_COLOR_CHOICES.map(c=>(
                          <button key={c} onClick={()=>{onColorChange(c);setColorOpen(false);}} style={{
                            aspectRatio:"1",borderRadius:"50%",cursor:"pointer",padding:0,background:c,
                            border:slotColor===c?`2.5px solid ${TEXT}`:"2px solid transparent",
                            boxShadow:slotColor===c?`0 0 8px ${c}`:"none",
                          }}/>
                        ))}
                      </div>
                      <button onClick={()=>{onColorChange(null);setColorOpen(false);}} style={{
                        width:"100%",marginTop:12,padding:"9px",borderRadius:RAD.sm,cursor:"pointer",fontFamily:"inherit",
                        background:"transparent",border:`1px dashed ${BORDER}`,color:DIM,fontSize:12,fontWeight:700,
                      }}>∅ Без кольору</button>
                    </div>
                  </div>,
                  document.body
                )}

                {/* Individual fixed price — показуємо тільки якщо задана */}
                {s.customPrice > 0 && (
                  <div style={{background:"rgba(234,179,8,0.10)",border:"1px solid rgba(234,179,8,0.35)",borderRadius:RAD.sm,padding:"9px 12px",display:"flex",alignItems:"center",justifyContent:"space-between"}}>
                    <div style={{fontSize:11,fontWeight:700,color:"#eab308"}}>💰 Індивідуальна ціна</div>
                    <div style={{fontSize:14,fontWeight:900,color:"#eab308"}}>{s.customPrice}₴/год</div>
                  </div>
                )}

                {/* Registration date */}
                {s.createdAt && (() => {
                  const d = new Date(s.createdAt);
                  return (
                    <div style={{fontSize:11,color:"rgba(255,255,255,0.6)",display:"flex",alignItems:"center",gap:5,padding:"0 2px"}}>
                      <span>📅</span>
                      <span>Реєстрація: {d.getDate()} {M[d.getMonth()+1]} {d.getFullYear()}</span>
                    </div>
                  );
                })()}

                {/* Type + progress */}
                <div style={{background:glow(0.04),borderRadius:RAD.sm,padding:"10px 12px",border:`1px solid ${BORDER}`}}>
                  <div style={{display:"flex",alignItems:"center",gap:7,marginBottom:s.type==="school"?9:0}}>
                    <span style={{fontSize:11,fontWeight:800,color:typeColor}}>{typeLabel}</span>
                    {s.type==="school" && <span style={{fontSize:10,color:FAINT}}>· {s.hours+(s.hoursOffset||0)}/40 год</span>}
                  </div>
                  {s.type==="school" && <Progress hours={s.hours} offset={s.hoursOffset||0}/>}
                </div>

                {/* 3D-тренажер: результати спроб (пише клієнтський застосунок) */}
                <TrainerRuns runs={s.trainerRuns}/>

                {/* Driving experience — заповнюється учнем в анкеті реєстрації */}
                {s.experience && (
                  <div style={{background:glow(0.04),borderRadius:RAD.sm,padding:"9px 12px",border:`1px solid ${BORDER}`}}>
                    <div style={{fontSize:9,color:FAINT,letterSpacing:1,textTransform:"uppercase",marginBottom:3}}>Досвід водіння</div>
                    <div style={{fontSize:13,fontWeight:700,color:TEXT}}>{EXPERIENCE_LABELS[s.experience]||s.experience}</div>
                  </div>
                )}

                {/* Hours offset (school only) */}
                {s.type==="school" && (
                  <div style={{background:glow(0.04),borderRadius:RAD.sm,padding:"10px 12px",border:`1px solid ${BORDER}`}}>
                    <div style={{fontSize:9,color:FAINT,letterSpacing:1,textTransform:"uppercase",marginBottom:7}}>Додати години</div>
                    <div style={{display:"flex",alignItems:"center",gap:8}}>
                      <button onClick={()=>onUpdate(s.id,{hoursOffset:Math.max(0,(s.hoursOffset||0)-1)})}
                        style={{width:32,height:32,borderRadius:RAD.sm,border:"none",cursor:"pointer",flexShrink:0,background:`linear-gradient(145deg,${SURF_HI},${SURFACE})`,color:TEXT,fontSize:20,fontWeight:700,boxShadow:SO,display:"flex",alignItems:"center",justifyContent:"center",lineHeight:1,fontFamily:"inherit"}}>−</button>
                      <div style={{flex:1,textAlign:"center"}}>
                        <span style={{fontSize:22,fontWeight:900,color:(s.hoursOffset||0)>0?GREEN:FAINT}}>{s.hoursOffset||0}</span>
                        <span style={{fontSize:11,color:FAINT,marginLeft:5}}>год</span>
                      </div>
                      <button onClick={()=>onUpdate(s.id,{hoursOffset:Math.min(39,(s.hoursOffset||0)+1)})}
                        style={{width:32,height:32,borderRadius:RAD.sm,border:"none",cursor:"pointer",flexShrink:0,background:`linear-gradient(145deg,${SURF_HI},${SURFACE})`,color:TEXT,fontSize:20,fontWeight:700,boxShadow:SO,display:"flex",alignItems:"center",justifyContent:"center",lineHeight:1,fontFamily:"inherit"}}>+</button>
                    </div>
                  </div>
                )}

                {/* Action buttons — 10 кнопок: 2 рівні колонки, щоб остання не стояла сама (правило: симетрично) */}
                <div style={{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:7}}>
                  <ActBtn icon={ICONS.repeat}   label="Як минулого" onClick={()=>{window.dispatchEvent(new CustomEvent("id4drive-repeat-booking",{detail:{student:{id:s.id,name:s.name,phone:s.phone}}}));_close();}} color={GREEN}/>
                  <ActBtn icon={ICONS.phone} off={!phone}    label="Дзвонити"   onClick={()=>{window.location.href=`tel:${s.phone}`;}}                    color={GREEN}/>
                  <ActBtn icon={ICONS.viber} off={!phone}    label="Вайбер"     onClick={()=>{window.open(`viber://chat?number=%2B${phone}`,"_blank");}}    color={BLUE}/>
                  <ActBtn icon={ICONS.telegram} off={!phone} label="Телеграм"   onClick={()=>{window.open(`https://t.me/+${phone}`,"_blank");}}            color="#5b9bff"/>
                  <ActBtn icon={ICONS.chat}     label="Чат"        onClick={()=>{window.__openChatUid=s.id;navTo("chats");_close();}}                                   color={BLUE}/>
                  <ActBtn icon={ICONS.bell}     label="Повідомлення" onClick={()=>{setPushOpen(true);setPushSent(false);setPushError(null);}} color={GOLD}/>
                  <ActBtn icon={ICONS.link}     label="Запросити"  onClick={generateInvite} color={GOLD}/>
                  <ActBtn icon={ICONS.history}  label="Історія"    onClick={toggleHistory} color={BLUE}/>
                  <ActBtn icon={ICONS.edit}     label="Редагувати" onClick={()=>setEditMode(true)}/>
                  <ActBtn icon={s.blocked?ICONS.unban:ICONS.ban} label={s.blocked?"Розблок.":"Заблок."} onClick={()=>onBlock(s.id)} danger={!s.blocked}/>
                </div>

                {/* VIP toggle */}
                <div onClick={()=>onUpdate(s.id,{isVip:!s.isVip})} style={{
                  display:"flex",alignItems:"center",gap:10,cursor:"pointer",borderRadius:RAD.sm,padding:"10px 13px",
                  background:s.isVip?"rgba(168,85,247,0.12)":glow(0.04),
                  border:s.isVip?"1px solid rgba(168,85,247,0.35)":`1px solid ${BORDER}`,
                }}>
                  <span style={{fontSize:16,lineHeight:1}}>👑</span>
                  <div style={{flex:1}}>
                    <div style={{fontSize:12,fontWeight:700,color:s.isVip?"#c084fc":TEXT}}>VIP учень</div>
                    <div style={{fontSize:10,color:FAINT,marginTop:2}}>{s.isVip?"Має доступ до VIP слотів":"Без доступу до VIP слотів"}</div>
                  </div>
                  <div style={{width:36,height:20,borderRadius:RAD.full,position:"relative",background:s.isVip?"linear-gradient(145deg,#a855f7,#7c3aed)":ink(0.08),transition:"background .2s",flexShrink:0}}>
                    <div style={{position:"absolute",top:2,left:s.isVip?18:2,width:16,height:16,borderRadius:RAD.full,background:"#fff",transition:"left .2s"}}/>
                  </div>
                </div>

                {/* Онлайн-оплата обов'язкова саме для цього учня (незалежно від загального режиму в Налаштуваннях) */}
                <div data-testid="student-pay-required" onClick={()=>onUpdate(s.id,{payRequired:!s.payRequired||null,payRequiredAt:!s.payRequired?Date.now():null})} style={{
                  display:"flex",alignItems:"center",gap:10,cursor:"pointer",borderRadius:RAD.sm,padding:"10px 13px",
                  background:s.payRequired?"rgba(251,191,36,0.12)":glow(0.04),
                  border:s.payRequired?"1px solid rgba(251,191,36,0.4)":`1px solid ${BORDER}`,
                }}>
                  <span style={{fontSize:16,lineHeight:1}}>💳</span>
                  <div style={{flex:1}}>
                    <div style={{fontSize:12,fontWeight:700,color:s.payRequired?"#fbbf24":TEXT}}>Онлайн-оплата обов'язкова</div>
                    <div style={{fontSize:10,color:FAINT,marginTop:2}}>{s.payRequired?"Неоплачений урок скасовується (нові записи)":"Як у загальному режимі в Налаштуваннях"}</div>
                  </div>
                  <div style={{width:36,height:20,borderRadius:RAD.full,position:"relative",background:s.payRequired?"linear-gradient(145deg,#fbbf24,#d97706)":ink(0.08),transition:"background .2s",flexShrink:0}}>
                    <div style={{position:"absolute",top:2,left:s.payRequired?18:2,width:16,height:16,borderRadius:RAD.full,background:"#fff",transition:"left .2s"}}/>
                  </div>
                </div>

                {/* Filming/video consent */}
                <div style={{display:"flex",alignItems:"center",gap:10,borderRadius:RAD.sm,padding:"10px 13px",background:glow(0.04),border:`1px solid ${BORDER}`}}>
                  <span style={{fontSize:16,lineHeight:1}}>🎬</span>
                  <div style={{flex:1}}>
                    <div style={{fontSize:12,fontWeight:700,color:TEXT}}>Згода на зйомку відео/аудіо</div>
                    <div style={{fontSize:10,color:FAINT,marginTop:2}}>Вказано учнем при реєстрації</div>
                  </div>
                  <span style={{
                    fontSize:11,fontWeight:800,padding:"3px 9px",borderRadius:RAD.xs,
                    color:s.filmingConsent===undefined?FAINT:(s.filmingConsent?GREEN:RED),
                    background:s.filmingConsent===undefined?glow(0.06):(s.filmingConsent?`${GREEN}1a`:`${RED}1a`),
                  }}>{s.filmingConsent===undefined?"Не вказано":(s.filmingConsent?"Так":"Ні")}</span>
                </div>

                {s.mergeWith && <MergeRow key={s.mergeWith.key} uid={s.id} cand={s.mergeWith}/>}

                {/* Підписка на календар уроків: calFetchedAt пише функція calendarFeed, коли календар телефону забирає уроки */}
                {(()=>{
                  const m=s.calAgeMin, at=m!=null;
                  const ago=m<60?`${m} хв тому`:m<1440?`${Math.round(m/60)} год тому`:`${Math.round(m/1440)} дн тому`;
                  const st=!at?"Ні":m<7*1440?"Так":"Давно";
                  const c=st==="Так"?GREEN:st==="Давно"?GOLD:FAINT;
                  return (
                    <div style={{display:"flex",alignItems:"center",gap:10,borderRadius:RAD.sm,padding:"10px 13px",background:glow(0.04),border:`1px solid ${BORDER}`}}>
                      <span style={{fontSize:16,lineHeight:1}}>📅</span>
                      <div style={{flex:1}}>
                        <div style={{fontSize:12,fontWeight:700,color:TEXT}}>Уроки в календарі телефону</div>
                        <div style={{fontSize:10,color:FAINT,marginTop:2}}>{at?`Календар учня оновлювався ${ago}`:"Можна підказати: Профіль → «Синхронізувати з календарем»"}</div>
                      </div>
                      <span style={{fontSize:11,fontWeight:800,padding:"3px 9px",borderRadius:RAD.xs,color:c,background:at?`${c}1a`:glow(0.06)}}>{st}</span>
                    </div>
                  );
                })()}

                {/* Маневри — статистика спроб/успіху */}
                {Object.keys(s.maneuverCounts||{}).length > 0 && (
                  <div style={{background:glow(0.04),borderRadius:RAD.sm,padding:"10px 12px",border:`1px solid ${BORDER}`}}>
                    <div style={{fontSize:9,color:FAINT,letterSpacing:1,textTransform:"uppercase",marginBottom:8}}>🚗 Маневри</div>
                    <div style={{display:"flex",flexDirection:"column",gap:6}}>
                      {Object.entries(MANEUVER_LABELS).filter(([key])=>s.maneuverCounts[key]).map(([key,label])=>{
                        const attempts = s.maneuverCounts[key] || 0;
                        const success = s.maneuverSuccessCounts?.[key] || 0;
                        const pct = attempts ? Math.round(success/attempts*100) : 0;
                        return (
                          <div key={key} style={{display:"flex",alignItems:"center",gap:8}}>
                            <div style={{flex:1,fontSize:12,fontWeight:700,color:TEXT}}>{label}</div>
                            <div style={{fontSize:11,fontWeight:800,color: pct>=70?GREEN:pct>=40?GOLD:RED}}>{success}/{attempts} ({pct}%)</div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Медалі — видаються за конкретний урок у модалці бронювання */}
                <div style={{background:glow(0.04),borderRadius:RAD.sm,padding:"10px 12px",border:`1px solid ${BORDER}`}}>
                  <div style={{fontSize:9,color:FAINT,letterSpacing:1,textTransform:"uppercase",marginBottom:8}}>🏅 Заохочення</div>
                  {Object.keys(s.badges||{}).length === 0 ? (
                    <div style={{fontSize:11,color:FAINT}}>Ще немає заохочень</div>
                  ) : (
                    <div style={{display:"flex",flexWrap:"wrap",gap:7}}>
                      {Object.entries(s.badges).sort((a,b)=>(b[1].awardedAt||0)-(a[1].awardedAt||0)).map(([bid,b])=>(
                        <div key={bid} onClick={()=>{ if (window.confirm(`Прибрати заохочення «${b.label}» в учня?`)) onRemoveBadge(s.id,bid); }} title="Тап — прибрати" style={{
                          display:"flex",alignItems:"center",gap:5,padding:"5px 9px",borderRadius:RAD.lg,
                          background:`${GOLD}18`,border:`1px solid ${GOLD}44`,cursor:"pointer",
                        }}>
                          <span style={{fontSize:14}}>{b.icon}</span>
                          <span style={{fontSize:11,fontWeight:700,color:TEXT}}>{b.label}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Notes */}
                {s.notes && (
                  <div style={{background:glow(0.04),borderRadius:RAD.sm,padding:"9px 12px",border:`1px solid ${BORDER}`,fontSize:12,color:DIM,lineHeight:1.5}}>📝 {s.notes}</div>
                )}

                {/* Delete */}
                <button onClick={()=>setConfirmDel(true)} style={{
                  width:"100%",padding:"11px",borderRadius:RAD.sm,border:"1px solid rgba(239,68,68,0.25)",
                  cursor:"pointer",background:"rgba(239,68,68,0.08)",color:"#fca5a5",
                  fontSize:13,fontWeight:700,fontFamily:"inherit",marginTop:4,
                }}>Видалити учня</button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Історія занять — окрема модалка (таймлайн з тривалістю і сумою годин) */}
      {historyOpen && createPortal(
        <div onClick={()=>setHistoryOpen(false)} style={{
          position:"fixed",inset:0,zIndex:260,
          background:shade(0.55),backdropFilter:"blur(8px)",
          display:"flex",alignItems:"flex-end",justifyContent:"center",
        }}>
          <div className="sheet" onClick={e=>e.stopPropagation()} style={{
            width:"100%",maxWidth:480,
            background:BG_DEEP,
            borderRadius:"24px 24px 0 0",
            boxShadow:`0 -2px 0 ${glow(0.08)},0 -16px 60px ${shade(0.8)}`,
            maxHeight:"85vh",overflowY:"auto",
            padding:"12px 16px calc(20px + env(safe-area-inset-bottom))",
            boxSizing:"border-box",
          }}>
            <div style={{width:36,height:4,borderRadius:2,background:glow(0.15),margin:"0 auto 14px"}}/>
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:14}}>
              <div style={{fontSize:14,fontWeight:800,color:TEXT}}>Історія занять</div>
              <div onClick={()=>setHistoryOpen(false)} style={{
                width:26,height:26,borderRadius:RAD.sm,background:"rgba(239,68,68,0.18)",
                display:"flex",alignItems:"center",justifyContent:"center",
                cursor:"pointer",color:"#ef4444",fontSize:13,fontWeight:800,flexShrink:0,
              }}>✕</div>
            </div>

            {historyLoading ? (
              <div style={{textAlign:"center",padding:"30px 0",color:FAINT,fontSize:12}}>Завантаження…</div>
            ) : (history||[]).length > 0 ? (
              <>
                <div style={{display:"flex",gap:8,marginBottom:16}}>
                  <div style={{flex:1,borderRadius:RAD.md,padding:"10px 8px",textAlign:"center",background:`linear-gradient(155deg,color-mix(in srgb,${GREEN} 30%,${BG_DEEP}),${BG_DEEP})`}}>
                    <div style={{fontSize:19,fontWeight:900,color:GREEN}}>{Number.isInteger(historyStats.hours)?historyStats.hours:historyStats.hours.toFixed(1)}</div>
                    <div style={{fontSize:8.5,color:DIM,fontWeight:700,marginTop:2}}>годин пройдено</div>
                  </div>
                  <div style={{flex:1,borderRadius:RAD.md,padding:"10px 8px",textAlign:"center",background:`linear-gradient(155deg,color-mix(in srgb,${BLUE} 30%,${BG_DEEP}),${BG_DEEP})`}}>
                    <div style={{fontSize:19,fontWeight:900,color:BLUE}}>{historyStats.count}</div>
                    <div style={{fontSize:8.5,color:DIM,fontWeight:700,marginTop:2}}>занять відвідано</div>
                  </div>
                </div>

                <div style={{position:"relative",paddingLeft:20}}>
                  <div style={{position:"absolute",left:5,top:4,bottom:4,width:2,background:`linear-gradient(${GREEN},${GREEN} 75%,${RED})`}}/>
                  {history.map((b,i)=>{
                    const cancelled = b.status==="cancelled"||b.status==="noshow";
                    const dotColor = cancelled?RED:GREEN;
                    const statusLabel = b.status==="cancelled"?"скасовано":b.status==="noshow"?"неявка":lessonDone(b)?"відвідано":"не підтверджено";
                    return (
                      <div key={b.id||i} style={{position:"relative",paddingBottom:i===history.length-1?0:16}}>
                        <div style={{position:"absolute",left:-20,top:2,width:11,height:11,borderRadius:"50%",background:dotColor,boxShadow:`0 0 0 3px ${BG_DEEP}`}}/>
                        <div style={{display:"flex",alignItems:"baseline",justifyContent:"space-between",gap:8}}>
                          <span style={{fontSize:12,fontWeight:800,color:TEXT}}>{fmtS(b.date)}{b.time?`, ${b.time}`:""}</span>
                          <span style={{fontSize:9.5,fontWeight:800,padding:"2px 8px",borderRadius:RAD.lg,flexShrink:0,background:`${dotColor}22`,color:dotColor}}>{fmtHours(getDurMin(b))}</span>
                        </div>
                        <div style={{fontSize:10.5,color:DIM,marginTop:2}}>{b.serviceName||b.svc||"—"} · {statusLabel}</div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <div style={{textAlign:"center",padding:"30px 0",color:FAINT,fontSize:12}}>Записів ще немає</div>
            )}
          </div>
        </div>,
        document.body
      )}
    </>
  );
}

// ─── MAIN ────────────────────────────────────────────────────────
export default function StudentsView({ studentJump, onStudentJumpHandled, bookings=[], settings, newStudentReq, onNewStudentHandled } = {}) {
  const { BG_DEEP, SURFACE, SURF_HI, BORDER, TEXT, DIM, FAINT, ACCENT, ACC_HI, SO, SI } = useContext(ThemeContext);
  const { ink } = useFX();

  const css = `
@keyframes ex{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:translateY(0)}}
.ex{animation:ex .16s ease both}
.act-btn{border:none;cursor:pointer;border-radius:var(--r-sm);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;padding:9px 4px;transition:transform .1s,filter .1s;font-family:inherit}
.act-btn:active{transform:scale(.92);filter:brightness(.8)}
.act-btn span{font-size:9px;font-weight:700;letter-spacing:.2px}
@keyframes spin{to{transform:rotate(360deg)}}
@keyframes sheetUp{from{transform:translateY(100%)}to{transform:translateY(0)}}
.sheet{animation:sheetUp .24s cubic-bezier(.32,.72,0,1) both}
`;

  const [students,     setStudents]     = useState([]);
  const [privNotes, setPrivNotes] = useState({});
  const [detailStudent,setDetailStudent] = useState(null);
  const [search,       setSearch]       = useState("");
  const [filterType,   setFilterType]   = useState("all");
  const [sortMode,     setSortMode]     = useState("name");
  const [loading,      setLoading]      = useState(true);
  const [showNew,      setShowNew]      = useState(false);
  const [prefill,      setPrefill]      = useState(null);
  // Довге натискання «+» у нижній панелі — одразу вікно нового учня
  // (одноразовий міст «подія з батька → відкрити вікно», тому setState в ефекті свідомий)
  useEffect(() => {
    if (!newStudentReq) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPrefill(null); // без контакту, вибраного минулого разу
    setShowNew(true);
    onNewStudentHandled?.();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newStudentReq]);
  const [autoOpenHistory, setAutoOpenHistory] = useState(false);
  useBackClose(showNew, () => setShowNew(false));

  // Перехід із модалки запису в розкладі ("Профіль"/"Історія") — відкриваємо
  // картку учня, щойно список учнів завантажений
  useEffect(() => {
    if (!studentJump) return;
    const stu = students.find(x => x.id === studentJump.uid);
    if (!stu) return;
    setDetailStudent(stu);
    setAutoOpenHistory(!!studentJump.openHistory);
    onStudentJumpHandled?.();
  }, [studentJump, students]);

  useEffect(() => {
    // Нотатки інструктора — у закритій частині бази (admin_data): вузол users/{uid} учень може прочитати
    const unNotes = onValue(ref(db, "admin_data/studentNotes"), s => setPrivNotes(s.val() || {}), dbFail("students:notes"));
    const unsub = onValue(ref(db, "users"), snap => {
      const data = snap.val() || {};
      // Вузол без анкети, імені й телефону — не учень (людина лише відкрила застосунок або картку щойно видалено)
      setStudents(Object.entries(data).filter(([, u]) => u && (u.profile || u.name || u.phone)).map(([uid, u]) => {
        const p = u.profile || {};
        return {
          id:uid, name:p.name||u.name||"Учень", phone:p.phone||u.phone||"", email:p.email||u.email||"",
          type:p.studentType||p.type||u.type||"private",
          registered:!!u.profile, guest:p.guest===true, hours:0, hoursOffset:u.hoursOffset||0,
          discount:u.discount||0, customPrice:u.customPrice??null, notes:u.notes||"", blocked:u.blocked||false, isVip:u.isVip||false, payRequired:u.payRequired===true,
          noIntervalLimit:u.noIntervalLimit||false,
          filmingConsent:p.filmingConsent,
          // хвилин від останнього оновлення календаря учня (рахуємо тут, а не під час рендеру)
          // кандидат на обʼєднання з «заглушкою» (пише onNewStudentRegistered) — лише якщо заглушка ще існує
          mergeWith:(()=>{ const k=u.mergeCandidate?.key, o=k&&data[k]; if (o&&!o.profile) return { key:k, by:u.mergeCandidate.by, name:o.name||o.phone||"Учень" };
            // Картка без акаунта з тим самим номером зʼявилась уже після реєстрації
            const n9=last9(p.phone); const e=u.profile&&n9.length===9&&Object.entries(data).find(([x,c])=>c&&!c.profile&&x!==uid&&!u.mergeDismissed?.[x]&&last9(c.phone)===n9);
            return e ? { key:e[0], by:"phone", name:e[1].name||e[1].phone||"Учень" } : null; })(),
          calAgeMin:Number(u.calFetchedAt)>0?Math.max(1,Math.round((Date.now()-Number(u.calFetchedAt))/60000)):null,
          experience:p.experience||u.experience||null,
          createdAt:p.createdAt||u.createdAt||null,
          maneuverCounts:u.maneuverCounts||{}, maneuverSuccessCounts:u.maneuverSuccessCounts||{},
          badges:u.badges||{}, slotColor:u.slotColor||null, trainerRuns:u.trainerRuns||{},
        };
      }));
      setLoading(false);
    });
    return () => { unNotes(); unsub(); };
  }, []);

  // Майбутні уроки учня скасовуємо; те, що вже почалось чи пройшло, не чіпаємо. Слоти звільняє сервер (onBookingChanged)
  const guestOf = id => { const d = String(students.find(x=>x.id===id)?.phone||"").replace(/\D/g,""); const k = `guest_${d}`;
    // Уроки гостя чіпаємо, лише якщо в нього немає власної картки; без повного номера гостя не шукаємо
    return d.length >= 9 && !students.some(x => x.id === k) ? k : id; };
  const futureOf = id => (bookings||[])
    .filter(b => (b.userId === id || b.userId === guestOf(id)) && b.status !== "cancelled" && b.date && new Date(`${b.date}T${b.time || "23:59"}:00`) > new Date());
  const cancelFuture = id => futureOf(id)
    .forEach(b => [...new Set([b._fbKey, b.id].filter(Boolean))].forEach(k => update(ref(db, `bookings/${b.userId}/${k}`),
      { status:"cancelled", cancelledAt:Date.now(), cancelledBy:"admin" }).catch(dbFail("students:cancelFuture"))));

  // Прибрати учня з усіх черг разом із запрошеннями
  const leaveQueues = id => get(ref(db,"queue")).then(snap => {
    const upd = { [`userQueue/${id}`]: null, [`users/${id}/queueOffers`]: null };
    Object.entries(snap.val() || {}).forEach(([slotKey, sq]) => { if (sq?.entries?.[id]) upd[`queue/${slotKey}/entries/${id}`] = null; });
    return update(ref(db), upd);
  }).catch(dbFail("students:leaveQueues"));

  const block = id => {
    const s=students.find(x=>x.id===id); if(!s) return;
    const next=!s.blocked;
    const cnt = next ? futureOf(id).length : 0;
    if (next && !window.confirm(`Заблокувати «${s.name}»? ${cnt ? `Майбутні уроки (${cnt}) буде скасовано, і розблокування їх не поверне.` : "Учень не зможе записуватись."}`)) return;
    setStudents(ss=>ss.map(x=>x.id===id?{...x,blocked:next}:x));
    update(ref(db,`users/${id}`),{blocked:next}).catch(dbFail("students:854"));
    if (next) {
      // Блокування — скасовуємо всі майбутні незавершені записи учня і
      // прибираємо його з активних черг, щоб він не отримав слот в обхід.
      cancelFuture(id);
      leaveQueues(id);
    }
  };
  const updateStudent = (id,patch) => {
    setStudents(ss=>ss.map(x=>x.id===id?{...x,...patch}:x));
    // Зареєстрований учень: імʼя, телефон, email і тип живуть у profile (звідти їх і читаємо)
    const reg = students.find(x=>x.id===id)?.registered;
    if ("notes" in patch) {
      const was = withHours.find(x=>x.id===id)?.notes || "", txt = String(patch.notes || "").trim();
      if (txt !== was) update(ref(db), { [`admin_data/studentNotes/${id}`]: txt || null, [`users/${id}/notes`]: null }).catch(dbFail("students:notes-save"));
    }
    const upd = Object.fromEntries(Object.entries(patch).filter(([k]) => k !== "notes").map(([k,v]) => [reg && ["name","phone","email","type"].includes(k) ? `profile/${k === "type" ? "studentType" : k}` : k, v]));
    if (Object.keys(upd).length) update(ref(db,`users/${id}`),upd).catch(dbFail("students:886"));
  };
  const deleteStudent = async id => {
    const had = futureOf(id).length > 0;
    cancelFuture(id);
    setStudents(ss=>ss.filter(x=>x.id!==id));
    await leaveQueues(id);
    update(ref(db), { [`chatMeta/${id}`]: null, [`admin_data/studentNotes/${id}`]: null }).catch(dbFail("students:chatMeta"));
    const fail = dbFail("students:delete");
    if (!had) { remove(ref(db,`users/${id}`)).catch(fail); return; }
    // Сервер ще шле учню «урок скасовано» — адреси пушів лишаємо на пів хвилини, решту картки стираємо одразу
    const cur = (await get(ref(db,`users/${id}`)).catch(() => null))?.val() || {};
    await update(ref(db,`users/${id}`), Object.fromEntries(Object.keys(cur).filter(k => k !== "fcmTokens").map(k => [k, null]))).catch(fail);
    setTimeout(() => remove(ref(db,`users/${id}`)).catch(fail), 30000);
  };
  const removeBadge = (id, badgeId) => {
    remove(ref(db,`users/${id}/badges/${badgeId}`)).catch(dbFail("students:893"));
  };
  // Вибір учня з записної книги (Contact Picker API — лише Android Chrome)
  const pickContact = async () => {
    try {
      const [c] = await navigator.contacts.select(["name","tel"],{multiple:false});
      if (!c) return;
      setPrefill({name:(c.name?.[0]||"").trim(), phone:normalizePhoneUA(c.tel?.[0]||"")||"+380"});
      setShowNew(true);
    } catch(e) { /* скасовано користувачем */ }
  };
  const createStudent = async (data) => {
    const newRef = await push(ref(db,"users"),{
      name:data.name.trim(), phone:data.phone.trim(), type:data.type,
      ...(data.email ? {email:data.email} : {}),
      discount:Number(data.discount)||0, blocked:false,
      isVip:data.isVip||false, noIntervalLimit:data.noIntervalLimit||false, hours:0,
      ...(data.customPrice ? {customPrice:Number(data.customPrice)} : {}),
      createdAt:Date.now(),
    });
    if (data.notes?.trim()) set(ref(db, `admin_data/studentNotes/${newRef.key}`), data.notes.trim()).catch(dbFail("students:notes-save"));
    setShowNew(false);
  };

  const studentStats = useMemo(() => {
    const map = {};
    (bookings || []).forEach(b => {
      if (b.status === "cancelled" || !b.userId) return;
      const cur = map[b.userId] || { lastKey: "", lessons: 0, schoolHours: 0 };
      cur.lessons += 1;
      // Проведені години автошколи — як у кабінеті учня (getConfirmedSchoolHours)
      if ((b.serviceType || b.type) === "school" && lessonDone(b)) cur.schoolHours += b.durationHours || (b.durMin ? b.durMin / 60 : 1);
      const key = `${b.date || ""} ${b.time || ""}`;
      if (key > cur.lastKey) cur.lastKey = key;
      map[b.userId] = cur;
    });
    return map;
  }, [bookings]);

  const q    = search.trim().toLowerCase();
  // «067 123 45 67» і «+38 (067)…» — шукаємо за самими цифрами
  const qDigits = /^[\d\s()+-]+$/.test(q) ? q.replace(/\D/g,"") : "";
  // Записи, зроблені до реєстрації (guest_<телефон>), — теж години учня, як і в «Історії»
  const guestKey = s => { const d = String(s.phone || "").replace(/\D/g, ""), k = `guest_${d}`; return d.length >= 9 && k !== s.id ? k : null; };
  const withHours = students.map(s => ({ ...s, notes: s.notes || privNotes[s.id] || "", hours: (studentStats[s.id]?.schoolHours || 0) + (studentStats[guestKey(s)]?.schoolHours || 0) }));
  const list = withHours
    .filter(s=>(!q||(s.name||"").toLowerCase().includes(q)||(s.phone||"").includes(q)||(qDigits && String(s.phone||"").replace(/\D/g,"").includes(qDigits)))&&(filterType==="all"||s.type===filterType))
    .sort((a,b)=>{
      if (sortMode === "lastBooking") {
        const ka = studentStats[a.id]?.lastKey || "";
        const kb = studentStats[b.id]?.lastKey || "";
        return kb.localeCompare(ka);
      }
      if (sortMode === "createdAt") return (b.createdAt||0) - (a.createdAt||0);
      if (sortMode === "lessons") {
        const la = studentStats[a.id]?.lessons || 0;
        const lb = studentStats[b.id]?.lessons || 0;
        return lb - la;
      }
      return (a.name||"").localeCompare(b.name||"");
    });

  const liveDetail = detailStudent ? withHours.find(x=>x.id===detailStudent.id) : null;

  return (
    <>
      <UICss/>
      <style>{css}</style>
      <div style={{display:"flex",flexDirection:"column",gap:8,fontFamily:"ui-sans-serif,-apple-system,system-ui,sans-serif",color:TEXT}}>

        <div style={{display:"flex",alignItems:"center",marginBottom:2}}>
          <div style={{fontSize:15,fontWeight:800,color:TEXT}}>Учні</div>
        </div>

        <div style={{background:BG_DEEP,borderRadius:RAD.sm,boxShadow:SI,padding:"3px 11px",display:"flex",alignItems:"center",gap:7}}>
          {ICONS.search}
          <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Ім'я або телефон…"
            style={{flex:1,background:"transparent",border:"none",outline:"none",color:TEXT,padding:"9px 0",fontSize:13,minWidth:0,fontFamily:"inherit"}}/>
          {search && <button onClick={()=>setSearch("")} style={{background:"none",border:"none",cursor:"pointer",color:FAINT,fontSize:16,padding:0,lineHeight:1}}>×</button>}
        </div>

        <div style={{display:"flex",gap:7}}>
          {[["all","Всі"],["school","Автошкола"],["private","Приватний"]].map(([k,l])=>(
            <button key={k} onClick={()=>setFilterType(k)} style={{
              flex:1,padding:"9px 4px",borderRadius:RAD.sm,border:"none",cursor:"pointer",fontSize:11,fontWeight:700,fontFamily:"inherit",
              background:filterType===k?`linear-gradient(145deg,${ACC_HI},${ACCENT})`:`linear-gradient(145deg,${SURF_HI},${SURFACE})`,
              color:filterType===k?"#fff":DIM,boxShadow:SO,
            }}>{l}</button>
          ))}
        </div>

        <div style={{display:"flex",gap:6,overflowX:"auto",paddingBottom:2}}>
          {[["name","Алфавіт"],["lastBooking","Останні записи"],["createdAt","Реєстрація"],["lessons","К-сть уроків"]].map(([k,l])=>(
            <button key={k} onClick={()=>setSortMode(k)} style={{
              flexShrink:0,padding:"8px 12px",borderRadius:RAD.sm,border:"none",cursor:"pointer",fontSize:11,fontWeight:700,fontFamily:"inherit",whiteSpace:"nowrap",
              background:sortMode===k?`linear-gradient(145deg,${ACC_HI},${ACCENT})`:`linear-gradient(145deg,${SURF_HI},${SURFACE})`,
              color:sortMode===k?"#fff":DIM,boxShadow:SO,
            }}>{l}</button>
          ))}
        </div>

        {list.map(s=>(
          <StudentCard key={s.id} s={s} onSelect={s=>setDetailStudent(s)} settings={settings} />
        ))}

        {loading && (
          <div style={{textAlign:"center",padding:"40px 20px",color:FAINT,fontSize:13}}>
            <div style={{width:24,height:24,border:`2px solid ${ink(0.06)}`,borderTopColor:ACCENT,borderRadius:"50%",animation:"spin .8s linear infinite",margin:"0 auto 10px"}}/>
            Завантаження…
          </div>
        )}
        {!loading && list.length===0 && (
          <div style={{textAlign:"center",padding:"40px 20px"}}>
            <div style={{fontSize:36,opacity:.3,marginBottom:8}}>👥</div>
            <div style={{fontSize:14,fontWeight:700,color:DIM}}>{search?"Нікого не знайдено":"Ще немає учнів"}</div>
          </div>
        )}
      </div>

      {typeof navigator!=="undefined" && navigator.contacts?.select && createPortal(
        <button onClick={pickContact} aria-label="З контактів" style={{
          position:"fixed",right:122,bottom:104,zIndex:45,
          width:46,height:46,borderRadius:"50%",border:`1px solid ${BORDER}`,cursor:"pointer",
          background:BG_DEEP,fontSize:20,display:"flex",alignItems:"center",justifyContent:"center",
          boxShadow:"0 4px 14px rgba(0,0,0,0.4)",
        }}>📇</button>,
        document.body
      )}

      {createPortal(
        <button onClick={()=>{setPrefill(null);setShowNew(true);}} aria-label="Додати учня" style={{
          position:"fixed",right:18,bottom:104,zIndex:45,
          display:"flex",alignItems:"center",gap:6,
          background:`linear-gradient(145deg,#5b9bff,#2563eb)`,
          border:"none",borderRadius:RAD.full,padding:"13px 18px",cursor:"pointer",
          fontSize:14,fontWeight:800,color:"#fff",fontFamily:"inherit",
          boxShadow:`0 6px 20px rgba(37,99,235,0.55), 0 2px 8px rgba(0,0,0,0.4)`,
        }}>
          <span style={{fontSize:20,lineHeight:1,marginTop:-2}}>+</span>
          Учень
        </button>,
        document.body
      )}

      {/* New student wizard */}
      {showNew && createPortal(
        <NewStudentWizard
          initial={{name:prefill?.name||"",phone:prefill?.phone||"+380",discount:0,customPrice:"",notes:"",type:"private",isVip:false,noIntervalLimit:false}}
          onSave={createStudent} onClose={()=>setShowNew(false)} students={students}
        />,
        document.body
      )}

      {/* Student detail sheet */}
      {liveDetail && createPortal(
        <StudentDetailSheet
          s={liveDetail}
          onClose={()=>{setDetailStudent(null);setAutoOpenHistory(false);}}
          students={students}
          onUpdate={updateStudent}
          onDelete={deleteStudent}
          onBlock={block}
          onRemoveBadge={removeBadge}
          autoOpenHistory={autoOpenHistory}
          slotColor={liveDetail.slotColor || null}
          autoColors={settings?.autoStudentColors !== false}
          onColorChange={c=>updateStudent(liveDetail.id,{slotColor:c||null})}
        />,
        document.body
      )}
    </>
  );
}
