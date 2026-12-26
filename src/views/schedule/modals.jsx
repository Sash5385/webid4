import { RAD } from "../../radius.js";
import { plural } from "../../lessonMerge.js";
// Винесено з id4drive-admin-v5.jsx без змін логіки.
import { useState, useRef, useEffect, useMemo, useContext } from "react";
import PhoneField from "../../PhoneField.jsx";
import { ref, update, onValue, off, remove, push as fbPush, increment } from "firebase/database";
import { db } from "../../firebase";
import { cacheGet, cacheSet, isDbConnected } from "../../offline";
import { dbFail } from "../../errorReporter.js";
import { ThemeContext, GREEN, BLUE, PURPLE, GOLD, RED } from "../../theme.js";
import { useFX } from "../../ui";
import { useWizardKit, WizardHeader } from "../../wizardKit.jsx";
import { TAG_PRESETS, BADGE_PRESETS, _DLABELS, _DLABELS_FULL, _MLABELS, getDayInfo, fmtTime, colorOf } from "./common.jsx";
import { effectivePrice, computeBookingPrice } from "./bookingPrice.js";
import { studentRates, newLessonPrice } from "../../lessonPrice.js";
import { isClosedDay, dayWindow, dayEndMin, buildBusyByDate, overlapsBusy, dayHasFreeWindow } from "../../availability.js";
import { parseVoiceBooking, matchStudents, isFullMatch } from "../../shared/voiceBooking.js";
import { useVoiceCommand } from "../../shared/useVoiceCommand.js";
import { BookingPaymentBox } from "../lessonPayment.jsx";


// ═══════════════════════════════════════════════════════════════
// BROADCAST MODAL — ручна розсилка повідомлень учням
// ═══════════════════════════════════════════════════════════════
function BroadcastModal({ initialDate, initialSlot, onClose }) {
  const { BG_DEEP, SURF_LO, BORDER, TEXT, DIM, SI, GLOW, SHADE, INK } = useContext(ThemeContext);
  const glow = a => `rgba(${GLOW},${a})`, shade = a => `rgba(${SHADE},${a})`, ink = a => `rgba(${INK},${a})`;
  const SHADOW_IN = SI;

  const [date, setDate]       = useState(initialDate || "");
  const [slot1, setSlot1]     = useState(initialSlot || "");
  const [slot2, setSlot2]     = useState("");
  const [comment, setComment] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent]       = useState(false);
  const [sendError, setSendError] = useState(null);
  const [closing, setClosing] = useState(false);

  const slotsArr = [slot1, slot2].filter(Boolean);
  const canSend  = !!(date && slot1 && !sending);
  const _close   = () => setClosing(true);

  const preview = (() => {
    if (!date || !slot1) return null;
    try {
      const fmt = new Date(date + "T00:00:00").toLocaleDateString("uk", { day: "numeric", month: "long", weekday: "short" });
      return `${fmt} о ${slotsArr.join(" та ")}${comment ? " — " + comment : ""}`;
    } catch { return null; }
  })();

  const handleSend = async () => {
    if (!canSend) return;
    setSending(true);
    try {
      await fbPush(ref(db, "push_tasks"), { date, slots: slotsArr, comment: comment || null, createdAt: Date.now(), status: "pending" });
      setSent(true);
    } catch (e) { setSendError("Помилка: " + e.message); }
    finally { setSending(false); }
  };

  const inp = { background: `linear-gradient(135deg,${BG_DEEP},${SURF_LO})`, border: `1px solid ${BORDER}`, outline: "none", color: TEXT, fontSize: 13, padding: "9px 12px", borderRadius: RAD.sm, boxShadow: SHADOW_IN, width: "100%", boxSizing: "border-box" };

  return (
    <>
      <style>{`
        @keyframes _br-up{from{transform:translateY(100%)}to{transform:translateY(0)}}
        @keyframes _br-down{from{transform:translateY(0);opacity:1}to{transform:translateY(100%);opacity:0}}
        @keyframes _br-bg-in{from{opacity:0}to{opacity:1}}
        @keyframes _br-bg-out{from{opacity:1}to{opacity:0}}
      `}</style>
      <div onClick={closing ? undefined : _close} style={{
        position:"fixed",inset:0,zIndex:9999,
        background:shade(0.55),
        display:"flex",alignItems:"flex-end",justifyContent:"center",
        backdropFilter:"blur(8px)",
        animation: closing ? `_br-bg-out 0.26s ease-in forwards` : `_br-bg-in 0.2s ease-out`,
      }}>
        <div onClick={e=>e.stopPropagation()}
          onAnimationEnd={closing ? ()=>{ setClosing(false); onClose(); } : undefined}
          style={{
            position:"relative",
            width:"100%",maxWidth:480,background:BG_DEEP,
            borderRadius:"24px 24px 0 0",
            boxShadow:`0 -2px 0 rgba(192,132,252,0.3), 0 -16px 60px ${shade(0.6)}`,
            maxHeight:"85vh",overflowY:"auto",
            WebkitOverflowScrolling:"touch",scrollbarWidth:"none",
            pointerEvents: closing ? "none" : undefined,
            animation: closing
              ? `_br-down 0.26s ease-in forwards`
              : `_br-up 0.38s cubic-bezier(0.34,1.56,0.64,1)`,
          }}>
          <button onClick={_close} style={{
            position:"absolute", top:10, right:12, zIndex:5,
            width:26, height:26, borderRadius:RAD.sm, border:"none", cursor:"pointer",
            background:"rgba(239,68,68,0.18)", color:"#ef4444",
            display:"flex", alignItems:"center", justifyContent:"center",
            fontSize:13, fontWeight:800, lineHeight:1,
          }}>✕</button>

          {/* Header */}
          <div style={{
            padding:"10px 18px 14px",
            background:"linear-gradient(145deg,rgba(192,132,252,0.12),rgba(168,85,247,0.05))",
            borderBottom:"1px solid rgba(192,132,252,0.15)",
            borderRadius:"24px 24px 0 0",
          }}>
            <div style={{width:36,height:4,borderRadius:2,background:"rgba(192,132,252,0.4)",margin:"0 auto 12px"}}/>
            <div style={{fontSize:17,fontWeight:800,color:"#c084fc"}}>📣 Розсилка учням</div>
          </div>

          <div style={{padding:"16px 18px 32px"}}>
            {sent ? (
              <div style={{ textAlign:"center", padding:"20px 0" }}>
                <div style={{ fontSize:40, marginBottom:8 }}>✅</div>
                <div style={{ fontSize:16, fontWeight:800, color:TEXT }}>Надіслано!</div>
                <div style={{ fontSize:12, color:DIM, marginTop:6 }}>Сповіщення отримають активні учні</div>
                <button onClick={_close} style={{ marginTop:20, background:"rgba(192,132,252,0.15)", color:"#c084fc", border:"none", borderRadius:RAD.md, padding:"10px 28px", fontSize:13, fontWeight:700, cursor:"pointer" }}>Закрити</button>
              </div>
            ) : (
              <>
                <div style={{ marginBottom:10 }}>
                  <div style={{ fontSize:11, color:DIM, marginBottom:4, fontWeight:600 }}>Дата</div>
                  <input type="date" value={date} onChange={e => setDate(e.target.value)} style={inp}/>
                </div>
                <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:8, marginBottom:10 }}>
                  <div>
                    <div style={{ fontSize:11, color:DIM, marginBottom:4, fontWeight:600 }}>Слот 1 *</div>
                    <input type="time" value={slot1} onChange={e => setSlot1(e.target.value)} style={inp}/>
                  </div>
                  <div>
                    <div style={{ fontSize:11, color:DIM, marginBottom:4, fontWeight:600 }}>Слот 2 (необов.)</div>
                    <input type="time" value={slot2} onChange={e => setSlot2(e.target.value)} style={inp}/>
                  </div>
                </div>
                <div style={{ marginBottom:14 }}>
                  <div style={{ fontSize:11, color:DIM, marginBottom:4, fontWeight:600 }}>Коментар (необов.)</div>
                  <input value={comment} onChange={e => setComment(e.target.value)} placeholder="напр. «записуйся поки є місце»" style={{ ...inp, fontSize:12 }} maxLength={60}/>
                </div>
                {preview && (
                  <div style={{ background:"rgba(192,132,252,0.07)", border:"1px solid rgba(192,132,252,0.2)", borderRadius:RAD.sm, padding:"10px 12px", marginBottom:14 }}>
                    <div style={{ fontSize:10, color:DIM, marginBottom:4, fontWeight:700, letterSpacing:0.5 }}>ПРЕВ'Ю ПУШУ</div>
                    <div style={{ fontSize:12, color:TEXT, fontWeight:700 }}>🚗 Є вільний слот!</div>
                    <div style={{ fontSize:11, color:DIM, marginTop:3 }}>{preview}</div>
                  </div>
                )}
                {sendError && (
                  <div style={{ fontSize:12, color:"#ef4444", background:"rgba(239,68,68,0.1)", border:"1px solid rgba(239,68,68,0.25)", borderRadius:RAD.sm, padding:"8px 12px", marginBottom:10 }}>{sendError}</div>
                )}
                <div style={{ display:"flex", gap:8 }}>
                  <button onClick={_close} style={{ flex:1, background:"transparent", color:DIM, border:`1px solid ${BORDER}`, borderRadius:RAD.md, padding:"11px 0", fontSize:13, cursor:"pointer" }}>Скасувати</button>
                  <button onClick={handleSend} disabled={!canSend} style={{ flex:2, background:canSend?"rgba(192,132,252,0.18)":"rgba(192,132,252,0.06)", color:canSend?"#c084fc":DIM, border:"none", borderRadius:RAD.md, padding:"11px 0", fontSize:13, fontWeight:700, cursor:canSend?"pointer":"default", transition:"all 0.2s" }}>
                    {sending ? "Надсилаємо…" : "📣 Надіслати"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}


// ═══════════════════════════════════════════════════════════════
// DAY NOTES MODAL — нотатка дня: вибір годин + текст
// ═══════════════════════════════════════════════════════════════
const _fmtHM = (min) => `${String(Math.floor(min/60)).padStart(2,"0")}:${String(min%60).padStart(2,"0")}`;

function DayNotesModal({ dateStr, dayLabel, dayNum, dayMonth, note, settings, onClose }) {
  const { BG_DEEP, SURFACE, SURF_HI, SURF_LO, BORDER, TEXT, DIM, FAINT, SO, SI } = useContext(ThemeContext);
  const { glow, shade } = useFX();
  const [closing, setClosing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingHour, setEditingHour] = useState(null);
  const _close = () => setClosing(true);

  // Цілі години дня + години, де вже є нотатки (графік могли скоротити — нотатка не має зникнути)
  const [hours] = useState(() => {
    const set = new Set(Object.entries(note?.notes || {}).filter(([, s]) => s).map(([h]) => Number(h)));
    for (let h = Math.floor(settings.workStart); h < settings.workEnd; h++) set.add(h);
    return [...set].sort((a, b) => a - b);
  });

  const [rows, setRows] = useState(() => {
    const saved = note?.notes || {};
    const init = {};
    hours.forEach(h => {
      const s = saved[h];
      init[h] = s ? { startMin: s.startMin, text: s.text || "", notify: !!s.notify } : { startMin: h*60, text: "", notify: false };
    });
    return init;
  });

  const clampMin = (m) => Math.max(Math.min(settings.workStart, ...hours)*60, Math.min(Math.max(settings.workEnd, ...hours.map(h => h + 1))*60 - 1, m));
  const setRow = (h, patch) => setRows(rs => ({ ...rs, [h]: { ...rs[h], ...patch } }));

  const handleSave = async () => {
    setSaving(true);
    try {
      const notesOut = {};
      hours.forEach(h => {
        const r = rows[h];
        if (r.text.trim() || r.notify) {
          // Нагадування вже приходило на цей час — позначку лишаємо, щоб не надіслати вдруге
          const old = note?.notes?.[h];
          notesOut[h] = { startMin: r.startMin, text: r.text.trim(), notify: r.notify, ...(old?.notified && old.startMin === r.startMin && r.notify && { notified: old.notified }) };
        }
      });
      if (!Object.keys(notesOut).length) {
        await remove(ref(db, `dayNotes/${dateStr}`));
      } else {
        await update(ref(db, `dayNotes/${dateStr}`), { notes: notesOut, updatedAt: Date.now() });
      }
      _close();
    } catch (e) { dbFail("dayNotes")(e); } finally { setSaving(false); }
  };

  const handleDelete = async () => {
    setSaving(true);
    try { await remove(ref(db, `dayNotes/${dateStr}`)); _close(); }
    catch (e) { dbFail("dayNotes")(e); } finally { setSaving(false); }
  };

  const hasAnyNote = !!note;

  return (
    <>
      <style>{`
        @keyframes _dn-up{from{transform:translateY(100%)}to{transform:translateY(0)}}
        @keyframes _dn-down{from{transform:translateY(0);opacity:1}to{transform:translateY(100%);opacity:0}}
        @keyframes _dn-bg-in{from{opacity:0}to{opacity:1}}
        @keyframes _dn-bg-out{from{opacity:1}to{opacity:0}}
      `}</style>
      <div onClick={closing ? undefined : _close} style={{
        position:"fixed", inset:0, zIndex:9999,
        background:shade(0.55), backdropFilter:"blur(8px)",
        display:"flex", alignItems:"flex-end", justifyContent:"center",
        animation: closing ? `_dn-bg-out 0.26s ease-in forwards` : `_dn-bg-in 0.2s ease-out`,
      }}>
        <div onClick={e=>e.stopPropagation()}
          onAnimationEnd={closing ? ()=>{ setClosing(false); onClose(); } : undefined}
          style={{
            width:"100%", maxWidth:480, background:BG_DEEP,
            borderRadius:"24px 24px 0 0",
            boxShadow:`0 -2px 0 ${GOLD}33, 0 -16px 60px ${shade(0.6)}`,
            maxHeight:"85vh", overflowY:"auto",
            padding:"12px 16px calc(20px + env(safe-area-inset-bottom))",
            boxSizing:"border-box",
            animation: closing ? `_dn-down 0.26s ease-in forwards` : `_dn-up 0.38s cubic-bezier(0.34,1.56,0.64,1)`,
          }}>
          <div style={{width:36,height:4,borderRadius:2,background:glow(0.15),margin:"0 auto 12px"}}/>
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:12}}>
            <div style={{fontSize:14,fontWeight:800,color:TEXT}}>📝 Нотатки — {dayLabel}, {dayNum} {dayMonth}</div>
            <div onClick={_close} style={{
              width:26,height:26,borderRadius:RAD.sm,background:"rgba(239,68,68,0.18)",
              display:"flex",alignItems:"center",justifyContent:"center",
              cursor:"pointer",color:"#ef4444",fontSize:13,fontWeight:800,flexShrink:0,
            }}>✕</div>
          </div>
          <div style={{fontSize:10.5,color:DIM,marginBottom:12,lineHeight:1.4}}>
            Тап на час — обрати точний інтервал у межах години. Дзвіночок — увімкнути сповіщення-нагадування.
          </div>

          <div style={{display:"flex",flexDirection:"column",gap:7,marginBottom:16}}>
            {hours.map(h=>{
              const r = rows[h];
              const isEditing = editingHour === h;
              return (
                <div key={h} style={{display:"flex",alignItems:"center",gap:8}}>
                  {isEditing ? (
                    <div style={{display:"flex",alignItems:"center",gap:3,flexShrink:0}}>
                      <button onClick={()=>setRow(h,{startMin:clampMin(r.startMin-60)})} style={{
                        width:18,height:22,borderRadius:RAD.xs,border:"none",cursor:"pointer",fontFamily:"inherit",
                        background:`linear-gradient(145deg,${SURF_HI},${SURFACE})`,color:DIM,fontSize:12,fontWeight:800,
                        display:"flex",alignItems:"center",justifyContent:"center",padding:0,
                      }}>−</button>
                      <div style={{width:24,textAlign:"center",fontSize:11,fontWeight:800,color:TEXT,fontVariantNumeric:"tabular-nums"}}>
                        {String(Math.floor(r.startMin/60)).padStart(2,"0")}
                      </div>
                      <button onClick={()=>setRow(h,{startMin:clampMin(r.startMin+60)})} style={{
                        width:18,height:22,borderRadius:RAD.xs,border:"none",cursor:"pointer",fontFamily:"inherit",
                        background:`linear-gradient(145deg,${SURF_HI},${SURFACE})`,color:DIM,fontSize:12,fontWeight:800,
                        display:"flex",alignItems:"center",justifyContent:"center",padding:0,
                      }}>+</button>
                      <span style={{color:FAINT,fontSize:10}}>:</span>
                      <button onClick={()=>setRow(h,{startMin:clampMin(r.startMin-1)})} style={{
                        width:18,height:22,borderRadius:RAD.xs,border:"none",cursor:"pointer",fontFamily:"inherit",
                        background:`linear-gradient(145deg,${SURF_HI},${SURFACE})`,color:DIM,fontSize:12,fontWeight:800,
                        display:"flex",alignItems:"center",justifyContent:"center",padding:0,
                      }}>−</button>
                      <div style={{width:24,textAlign:"center",fontSize:11,fontWeight:800,color:TEXT,fontVariantNumeric:"tabular-nums"}}>
                        {String(r.startMin%60).padStart(2,"0")}
                      </div>
                      <button onClick={()=>setRow(h,{startMin:clampMin(r.startMin+1)})} style={{
                        width:18,height:22,borderRadius:RAD.xs,border:"none",cursor:"pointer",fontFamily:"inherit",
                        background:`linear-gradient(145deg,${SURF_HI},${SURFACE})`,color:DIM,fontSize:12,fontWeight:800,
                        display:"flex",alignItems:"center",justifyContent:"center",padding:0,
                      }}>+</button>
                      <div onClick={()=>setEditingHour(null)} style={{
                        width:22,height:22,borderRadius:RAD.xs,background:`${GOLD}33`,color:GOLD,
                        display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer",fontSize:11,fontWeight:800,flexShrink:0,marginLeft:2,
                      }}>✓</div>
                    </div>
                  ) : (
                    <div onClick={()=>setEditingHour(h)} style={{
                      width:44, flexShrink:0, cursor:"pointer", fontSize:10.5, fontWeight:800, color:GOLD,
                      fontVariantNumeric:"tabular-nums", overflow:"hidden", whiteSpace:"nowrap", textOverflow:"ellipsis",
                    }}>{_fmtHM(r.startMin)}</div>
                  )}
                  <input value={r.text} onChange={e=>setRow(h,{text:e.target.value})} placeholder="—"
                    style={{
                      flex:1, minWidth:0, boxSizing:"border-box",
                      background:`linear-gradient(135deg,${BG_DEEP},${SURF_LO})`,
                      border:`1px solid ${BORDER}`, outline:"none", color:TEXT, fontSize:12,
                      padding:"7px 9px", borderRadius:RAD.sm, boxShadow:SI, fontFamily:"inherit",
                    }}/>
                  <div onClick={()=>setRow(h,{notify:!r.notify})} title={r.notify?"Нагадування увімкнено":"Нагадування вимкнено"} style={{
                    width:26, height:26, borderRadius:RAD.sm, flexShrink:0, cursor:"pointer",
                    background: r.notify ? `${GOLD}2a` : `linear-gradient(145deg,${SURF_HI},${SURFACE})`,
                    display:"flex",alignItems:"center",justifyContent:"center",fontSize:12,
                    boxShadow: r.notify ? "none" : SO,
                  }}>{r.notify ? "🔔" : "🔕"}</div>
                </div>
              );
            })}
          </div>

          <div style={{display:"flex",gap:8}}>
            {hasAnyNote && (
              <button onClick={handleDelete} disabled={saving} style={{
                flex:1, padding:"11px", borderRadius:RAD.md, border:"1px solid rgba(239,68,68,0.25)",
                cursor:"pointer", background:"rgba(239,68,68,0.08)", color:"#fca5a5",
                fontSize:13, fontWeight:700, fontFamily:"inherit",
              }}>Видалити всі</button>
            )}
            <button onClick={handleSave} disabled={saving} style={{
              flex:2, padding:"11px", borderRadius:RAD.md, border:"none", cursor:"pointer",
              background:`linear-gradient(145deg,${GOLD}cc,${GOLD}88)`, color:"#1a1a1a",
              fontSize:13, fontWeight:800, fontFamily:"inherit", boxShadow:SO,
            }}>{saving ? "Збереження…" : "Зберегти"}</button>
          </div>
        </div>
      </div>
    </>
  );
}


// ═══════════════════════════════════════════════════════════════
// CREATE SLOT SHEET — вільний слот з вибором часу і тривалості
// ═══════════════════════════════════════════════════════════════
function CreateSlotSheet({ data, settings, onClose }) {
  const { BG_DEEP, TEXT, DIM, FAINT, GLOW, SHADE } = useContext(ThemeContext);
  const glow=a=>`rgba(${GLOW},${a})`,shade=a=>`rgba(${SHADE},${a})`;
  const TEXT_DIM = DIM, TEXT_FAINT = FAINT;
  const slotStep = settings.slotCreateStep || 30;
  const timeItems = useMemo(() => {
    const arr = [];
    for (let m = settings.workStart * 60; m < settings.workEnd * 60; m += slotStep)
      arr.push({ label: fmtTime(m), value: m });
    return arr;
  }, [settings.workStart, settings.workEnd, slotStep]);

  const durItems = [
    { label:"1 год",  value:60  },
    { label:"2 год",  value:120 },
    { label:"3 год",  value:180 },
    { label:"4 год",  value:240 },
  ];

  const initTimeIdx = Math.max(0, timeItems.findIndex(t => t.value >= (data.startMin || 0)));
  const [timeIdx, setTimeIdx] = useState(initTimeIdx);
  const [durIdx,  setDurIdx]  = useState(1);
  const [saving,  setSaving]  = useState(false);
  const [closing, setClosing] = useState(false);

  const day = getDayInfo(data.day);
  const _close = () => setClosing(true);

  const handleCreate = async () => {
    setSaving(true);
    const startMin = timeItems[timeIdx]?.value ?? data.startMin;
    const dur = durItems[durIdx].value;
    const d = new Date(); d.setHours(0,0,0,0); d.setDate(d.getDate() + data.day);
    const dateStr = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    const updates = {};
    for (let m = startMin; m < startMin + dur; m += 60) {
      const h = String(Math.floor(m / 60)).padStart(2, '0');
      const mn = String(m % 60).padStart(2, '0');
      const id = `slot${h}${mn}`;
      updates[`timeslots/${dateStr}/${id}/time`] = `${h}:${mn}`;
      updates[`timeslots/${dateStr}/${id}/available`] = true;
    }
    await update(ref(db, '/'), updates).catch(dbFail("admin-v5:5668"));
    setSaving(false);
    _close();
  };

  return (
    <>
      <style>{`
        @keyframes _cs-up{from{transform:translateY(100%)}to{transform:translateY(0)}}
        @keyframes _cs-down{from{transform:translateY(0);opacity:1}to{transform:translateY(100%);opacity:0}}
        @keyframes _cs-bg-in{from{opacity:0}to{opacity:1}}
        @keyframes _cs-bg-out{from{opacity:1}to{opacity:0}}
      `}</style>
      <div onClick={closing ? undefined : _close} style={{
        position:"fixed",inset:0,zIndex:200,background:shade(0.55),
        display:"flex",alignItems:"flex-end",justifyContent:"center",
        backdropFilter:"blur(8px)",
        animation: closing ? `_cs-bg-out 0.26s ease-in forwards` : `_cs-bg-in 0.2s ease-out`,
      }}>
        <div onClick={e=>e.stopPropagation()}
          onAnimationEnd={closing ? ()=>{ setClosing(false); onClose(); } : undefined}
          style={{
            position:"relative",
            width:"100%",maxWidth:480,background:BG_DEEP,
            borderRadius:"24px 24px 0 0",
            boxShadow:`0 -2px 0 ${glow(0.12)}, 0 -16px 60px ${shade(0.6)}`,
            overflow:"hidden",
            pointerEvents: closing ? "none" : undefined,
            animation: closing ? `_cs-down 0.26s ease-in forwards` : `_cs-up 0.38s cubic-bezier(0.34,1.56,0.64,1)`,
          }}>
          <button onClick={_close} style={{
            position:"absolute", top:10, right:12, zIndex:5,
            width:26, height:26, borderRadius:RAD.sm, border:"none", cursor:"pointer",
            background:"rgba(239,68,68,0.18)", color:"#ef4444",
            display:"flex", alignItems:"center", justifyContent:"center",
            fontSize:13, fontWeight:800, lineHeight:1,
          }}>✕</button>
          <div style={{
            padding:"10px 20px 14px",
            background:shade(0.04),
            borderBottom:`1px solid ${glow(0.08)}`,
          }}>
            <div style={{width:36,height:4,borderRadius:2,background:glow(0.2),margin:"0 auto 12px"}}/>
            <div style={{fontSize:15,fontWeight:700,color:TEXT}}>
              Вільний слот · {day.fullLabel} {day.num}
            </div>
          </div>
          <div style={{padding:"16px 20px"}}>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:12,marginBottom:14}}>
              <div>
                <div style={{fontSize:10,fontWeight:700,color:TEXT_DIM,letterSpacing:1,marginBottom:6,textAlign:"center"}}>ПОЧАТОК</div>
                <DrumRoll items={timeItems} currentIdx={timeIdx} onChange={setTimeIdx} itemH={40} visible={3}/>
              </div>
              <div>
                <div style={{fontSize:10,fontWeight:700,color:TEXT_DIM,letterSpacing:1,marginBottom:6,textAlign:"center"}}>ТРИВАЛІСТЬ</div>
                <DrumRoll items={durItems} currentIdx={durIdx} onChange={setDurIdx} itemH={40} visible={3}/>
              </div>
            </div>
            <div style={{textAlign:"center",fontSize:12,color:TEXT_DIM,marginBottom:14}}>
              {fmtTime(timeItems[timeIdx]?.value ?? 0)} — {fmtTime((timeItems[timeIdx]?.value ?? 0) + durItems[durIdx].value)}
            </div>
            <button onClick={handleCreate} disabled={saving} style={{
              width:"100%",padding:14,borderRadius:RAD.md,border:"none",cursor:"pointer",fontFamily:"inherit",
              background:saving?shade(0.06):`linear-gradient(165deg,${GREEN},#16a34a)`,
              color:saving?TEXT_FAINT:"#fff",fontSize:14,fontWeight:800,
              boxShadow:saving?"none":`0 4px 16px rgba(99,211,120,0.4),inset 1px 1px 0 ${glow(0.25)}`,
              marginBottom:16,
            }}>{saving ? "Створюємо..." : "✓ Створити слот"}</button>
          </div>
        </div>
      </div>
    </>
  );
}

// ═══════════════════════════════════════════════════════════════
// BOOKING DETAIL MODAL
// ═══════════════════════════════════════════════════════════════
// Вибір тривалості: пігулки + «−/+» (крок 15 хв) для довільного значення
function DurPicker({ value, onChange, dark, min = 15, max = 480 }) {
  const { SURF_LO, DIM, SO } = useContext(ThemeContext);
  const PRESETS = [30, 45, 60, 90, 120];
  const set = (v) => onChange(Math.min(max, Math.max(min, v)));
  const pill = (active) => ({
    flex:"1 1 auto", minWidth:44, padding:"9px 6px", borderRadius:RAD.sm, border:"none", cursor:"pointer", fontFamily:"inherit",
    textAlign:"center", fontSize:13, fontWeight:active?800:500, transition:"all .12s",
    background: active ? (dark ? GREEN : "linear-gradient(165deg,#2f6fe0,#1d4ed8)") : (dark ? "rgba(0,0,0,0.22)" : SURF_LO),
    color: active ? (dark ? "#0a0d0a" : "#fff") : (dark ? "rgba(255,255,255,.75)" : DIM),
    boxShadow: active ? (dark ? "none" : `0 4px 12px ${BLUE}55`) : (dark ? "none" : SO),
  });
  return (
    <div style={{display:"flex",flexWrap:"wrap",gap:6}}>
      <button type="button" onClick={()=>set(value - 15)} style={{...pill(false),flex:"0 0 auto",minWidth:40,fontSize:16,fontWeight:800}}>−</button>
      {PRESETS.map(m => (
        <button type="button" key={m} onClick={()=>set(m)} style={pill(value === m)}>{m}</button>
      ))}
      <button type="button" onClick={()=>set(value + 15)} style={{...pill(false),flex:"0 0 auto",minWidth:40,fontSize:16,fontWeight:800}}>+</button>
      {!PRESETS.includes(value) && (
        <div style={{...pill(true),flex:"0 0 auto",cursor:"default"}}>{value} {"хв"}</div>
      )}
    </div>
  );
}

// ─── Підтвердження присутності учнем (bookings/…/studentConfirmed) ───
// Майбутній урок реального учня: «✅ підтвердив» або «⏳ ще ні» + повторне нагадування
// (push_tasks kind:"confirmReminder" → onPushTask шле push лише тим, хто досі не підтвердив).
const bookingDateStr = (b) => b.date || (() => {
  const d = new Date(); d.setHours(0,0,0,0); d.setDate(d.getDate() + (b.day || 0));
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
})();
const isStudentLesson = (b) => !!b && !!b.userId && b.userId !== "personal" && b.userId !== "admin"
  && !String(b.userId).startsWith("guest_") && b.status !== "cancelled" && b.type !== "vip-slot" && b.status !== "personal";
function AttendanceRow({ booking, bookings = [] }) {
  const { TEXT, DIM, GREEN, GOLD } = useContext(ThemeContext);
  const [sent, setSent] = useState(""); // "one" | "all" — уже надіслано в цьому вікні
  if (!isStudentLesson(booking)) return null;
  const ds = bookingDateStr(booking);
  const start = new Date(`${ds}T00:00:00`); start.setMinutes(booking.startMin || 0);
  if (start.getTime() < Date.now()) return null; // минулий урок — не актуально
  const sameDayUnconfirmed = bookings.filter(x => isStudentLesson(x) && !x.studentConfirmed && bookingDateStr(x) === ds);
  const remind = async (list, kind) => {
    if (!list.length || sent) return;
    try {
      await fbPush(ref(db, "push_tasks"), { kind: "confirmReminder", targets: list.map(x => ({ uid: x.userId, bookingId: x.id })), createdAt: Date.now(), status: "pending" });
      setSent(kind);
    } catch (e) { dbFail("modals:confirmReminder")(e); }
  };
  const pill = { padding:"6px 10px", borderRadius:RAD.sm, border:"none", cursor:"pointer", fontFamily:"inherit", fontSize:12, fontWeight:800 };
  if (booking.studentConfirmed) return (
    <div data-testid="attendance-ok" style={{ margin:"12px 14px 0", padding:"9px 14px", borderRadius:RAD.md, background:`${GREEN}14`, border:`1px solid ${GREEN}40`, fontSize:13, fontWeight:700, color:TEXT }}>
      ✅ Учень підтвердив присутність
    </div>
  );
  return (
    <div data-testid="attendance-wait" style={{ margin:"12px 14px 0", padding:"9px 12px 9px 14px", borderRadius:RAD.md, background:`${GOLD}12`, border:`1px solid ${GOLD}40`, display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }}>
      <div style={{ flex:"1 1 140px", fontSize:13, fontWeight:700, color:TEXT }}>⏳ Ще не підтвердив</div>
      {sent ? <div style={{ fontSize:12, fontWeight:700, color:DIM }}>✓ Нагадування надіслано</div> : <>
        <button data-testid="attendance-remind" onClick={() => remind([booking], "one")} style={{ ...pill, background:`${GOLD}2a`, color:TEXT }}>🔔 Нагадати</button>
        {sameDayUnconfirmed.length > 1 && (
          <button data-testid="attendance-remind-all" onClick={() => remind(sameDayUnconfirmed, "all")} style={{ ...pill, background:"transparent", color:DIM, border:`1px solid ${GOLD}40` }}>Усім за день ({sameDayUnconfirmed.length})</button>
        )}
      </>}
    </div>
  );
}

// «Запізнююсь» — інструктор одним натиском пише учню в чат «Запізнююсь на N хв».
// Пуш учню шле наявна функція onInstructorMessage (chats/{uid}, from:"admin").
// Показується лише для учня з акаунтом і уроку сьогодні, що ще не закінчився.
const LATE_MINUTES = [5, 10, 15, 20];
function LateNotifyRow({ booking }) {
  const { TEXT, DIM, GLOW } = useContext(ThemeContext);
  const [sentMin, setSentMin] = useState(null);
  const [sending, setSending] = useState(false);
  useEffect(() => { setSentMin(null); setSending(false); }, [booking?.id]);
  if (!booking?.userId || booking.userId.startsWith("guest_")) return null; // гість без акаунта повідомлення не побачить
  const today = new Date(); today.setHours(0,0,0,0);
  const todayStr = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;
  const dateStr = booking.date || (typeof booking.day === "number" ? (() => {
    const d = new Date(today); d.setDate(d.getDate() + booking.day);
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  })() : null);
  if (dateStr !== todayStr) return null;
  const startAt = new Date(today); startAt.setHours(0, booking.startMin || 0);
  const endMs = startAt.getTime() + (booking.durMin || 60) * 60000;
  if (endMs <= Date.now()) return null;
  const hh = String(Math.floor((booking.startMin || 0) / 60)).padStart(2, "0");
  const mm = String((booking.startMin || 0) % 60).padStart(2, "0");
  const send = async (min) => {
    if (sending) return;
    setSending(true);
    const text = `⏱ Запізнююсь на ${min} хв на урок о ${hh}:${mm}. Вибачте!`;
    const ts = Date.now();
    const time = new Date(ts).toLocaleTimeString("uk", { hour: "2-digit", minute: "2-digit" });
    try {
      await fbPush(ref(db, `chats/${booking.userId}`), { from: "admin", text, time, ts, lateMin: min });
      await update(ref(db, `chatMeta/${booking.userId}`), { unreadForStudent: increment(1), lastMsg: text, lastTs: ts });
      setSentMin(min);
    } catch (e) {
      dbFail("modals:late")(e);
    } finally {
      setSending(false);
    }
  };
  return (
    <div data-testid="late-row" style={{ padding: "8px 10px 0" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <span style={{ fontSize: 12, fontWeight: 800, color: TEXT, marginRight: 2 }}>⏱ Запізнююсь</span>
        {LATE_MINUTES.map(min => (
          <button key={min} data-testid={`late-${min}`} disabled={sending} onClick={() => send(min)} style={{
            padding: "7px 11px", borderRadius: RAD.sm, border: "none", cursor: sending ? "default" : "pointer",
            fontFamily: "inherit", fontSize: 12, fontWeight: 800,
            background: sentMin === min ? `${GREEN}2e` : `rgba(${GLOW},0.1)`,
            color: sentMin === min ? GREEN : GOLD,
          }}>{min} хв</button>
        ))}
      </div>
      {sentMin != null && (
        <div style={{ fontSize: 11, color: DIM, marginTop: 5 }}>Учню надіслано: запізнююсь на {sentMin} хв</div>
      )}
    </div>
  );
}

function BookingModal({ booking, onClose, onAction, settings, bookings, onViewStudent, mergeInfo, autoTag }) {
  const { BG_DEEP, SURF_HI, SURF_LO, TEXT, DIM, FAINT, ACC_HI, SO, SI, GLOW, SHADE, INK } = useContext(ThemeContext);
  const glow=a=>`rgba(${GLOW},${a})`,shade=a=>`rgba(${SHADE},${a})`,ink=a=>`rgba(${INK},${a})`;
  const SURFACE_HI = SURF_HI, SURFACE_LO = SURF_LO, TEXT_DIM = DIM, TEXT_FAINT = FAINT, ACCENT_HI = ACC_HI, SHADOW_OUT = SO, SHADOW_IN = SI;
  const [queueEntries, setQueueEntries] = useState([]);
  const [closing, setClosing] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [draftPrice, setDraftPrice] = useState("");
  const [draftDur, setDraftDur] = useState("");
  const [editRate, setEditRate] = useState(0);
  const [maneuverState, setManeuverState] = useState({});
  const [maneuverCounts, setManeuverCounts] = useState({});
  const [maneuverResults, setManeuverResults] = useState({});
  const [allBadges, setAllBadges] = useState({});
  const [badgePickerOpen, setBadgePickerOpen] = useState(false);
  const [tagPickerOpen, setTagPickerOpen] = useState(false);
  const [debtInput, setDebtInput] = useState("");
  useEffect(() => { setDebtInput(booking?.debtAmount ? String(booking.debtAmount) : ""); }, [booking?.id]);
  const [filmingConsent, setFilmingConsent] = useState(null);
  useEffect(() => {
    if (!booking || !booking.userId) { setFilmingConsent(null); return; }
    const r = ref(db, `users/${booking.userId}/profile/filmingConsent`);
    const unsub = onValue(r, snap => setFilmingConsent(snap.exists() ? snap.val() : null));
    return () => unsub();
  }, [booking?.id, booking?.userId]);
  // Стан вікна скидаємо лише для ІНШОГО запису: сам обʼєкт booking оновлюється від будь-якої зміни в розкладі,
  // і раніше через це закривалась форма редагування й «оживало» вікно, що вже закривається
  useEffect(() => {
    setClosing(false); setEditOpen(false); setTagPickerOpen(false); setBadgePickerOpen(false);
  }, [booking?.id]);
  useEffect(() => {
    if (!booking) return;
    const dateStr = booking.date || (() => {
      const d = new Date(); d.setHours(0,0,0,0);
      d.setDate(d.getDate() + booking.day);
      return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    })();
    const hh = String(Math.floor(booking.startMin/60)).padStart(2,'0');
    const mm = String(booking.startMin%60).padStart(2,'0');
    const slotKey = `${dateStr}_${hh}:${mm}`;
    const r = ref(db, `queue/${slotKey}/entries`);
    const unsub = onValue(r, snap => {
      if (!snap.exists()) { setQueueEntries([]); return; }
      const entries = Object.values(snap.val())
        .filter(e => e.status === 'waiting')
        .sort((a,b) => (a.order ?? a.addedAt ?? 0) - (b.order ?? b.addedAt ?? 0));
      setQueueEntries(entries);
    });
    return () => unsub();
  }, [booking?.id, booking?.date, booking?.day, booking?.startMin]);

  // Маневри: залипаюча відмітка "відпрацьовано в цьому уроці" (на бронюванні) +
  // накопичувальний лічильник за весь час (на профілі учня).
  useEffect(() => {
    if (!booking) return;
    setManeuverState(booking.maneuvers || {});
    setManeuverResults(booking.maneuverResults || {});
    if (!booking.userId) { setManeuverCounts({}); setAllBadges({}); return; }
    const r = ref(db, `users/${booking.userId}/maneuverCounts`);
    const unsub = onValue(r, snap => setManeuverCounts(snap.val() || {}));
    const rb = ref(db, `users/${booking.userId}/badges`);
    const unsubB = onValue(rb, snap => setAllBadges(snap.val() || {}));
    return () => { unsub(); unsubB(); };
  }, [booking]);

  // Поки вікно відкрите, урок могли скасувати (учень або з іншого пристрою) — показуємо це й нічого вже не міняємо
  const gone = !!booking && !(bookings || []).some(x => x.id === booking.id);
  useEffect(() => {
    if (!gone) return;
    const tm = setTimeout(() => setClosing(true), 3500);
    return () => clearTimeout(tm);
  }, [gone]);

  const toggleManeuver = (key) => {
    if (!booking || gone || maneuverState[key]) return;
    setManeuverState(s => ({ ...s, [key]: true }));
    setManeuverResults(s => ({ ...s, [key]: "success" }));
    update(ref(db, `bookings/${booking.userId}/${booking.id}/maneuvers`), { [key]: true }).catch(dbFail("admin-v5:5881"));
    update(ref(db, `bookings/${booking.userId}/${booking.id}/maneuverResults`), { [key]: "success" }).catch(dbFail("admin-v5:5882"));
    update(ref(db, `users/${booking.userId}/maneuverCounts`), { [key]: increment(1) }).catch(dbFail("admin-v5:5883"));
    update(ref(db, `users/${booking.userId}/maneuverSuccessCounts`), { [key]: increment(1) }).catch(dbFail("admin-v5:5884"));
  };

  // Перемикач "вдало/невдало" — доступний лише для вже відпрацьованого в
  // цьому уроці маневру. За замовчуванням маневр рахується вдалим (щоб не
  // додавати зайвий тап на типовий кейс); адмін може позначити невдалу спробу.
  const toggleManeuverResult = (key) => {
    if (!booking || !maneuverState[key]) return;
    const next = (maneuverResults[key] || "success") === "success" ? "fail" : "success";
    setManeuverResults(s => ({ ...s, [key]: next }));
    update(ref(db, `bookings/${booking.userId}/${booking.id}/maneuverResults`), { [key]: next }).catch(dbFail("admin-v5:5894"));
    update(ref(db, `users/${booking.userId}/maneuverSuccessCounts`), { [key]: increment(next === "success" ? 1 : -1) }).catch(dbFail("admin-v5:5895"));
  };

  // Медаль за конкретний урок — прив'язана до booking.id, тому клієнт може
  // показати її саме біля цього завершеного запису, а не загальним списком.
  const awardBookingBadge = (icon, label) => {
    if (!booking) return;
    fbPush(ref(db, `users/${booking.userId}/badges`), { icon, label, awardedAt: Date.now(), bookingId: booking.id }).catch(dbFail("modals:613"));
    setBadgePickerOpen(false);
  };
  const removeBookingBadge = (badgeId) => {
    if (!booking) return;
    remove(ref(db, `users/${booking.userId}/badges/${badgeId}`)).catch(dbFail("admin-v5:5907"));
  };

  // booking може стати null синхронно (напр. cancel обнуляє вибір), поки closing=true.
  // Guard "!booking && !closing" пропускав такий кадр далі й падав на booking.serviceId
  // (сірий екран). Достатньо: немає booking — нічого не рендеримо. Анімацію закриття це
  // не ламає — при звичайному закритті booking лишається до кінця анімації (onClose на animationEnd).
  if (!booking) return null;
  const act = (action, b) => { if (!gone) onAction(action, b); };

  // Минулий запис при увімкненому settings.lockPastBookings — заборонено
  // редагувати ціну/тривалість і скасовувати (перенос теж заблокований —
  // окремо, на рівні drag у ScheduleView).
  const isPastLocked = (() => {
    if (!settings.lockPastBookings) return false;
    const dateStr = booking.date || (() => {
      const d = new Date(); d.setHours(0,0,0,0);
      d.setDate(d.getDate() + booking.day);
      return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    })();
    const endMs = new Date(`${dateStr}T${_fmtHM(booking.startMin)}:00`).getTime() + (booking.durMin||60) * 60000; // від часу початку: так і в день переведення годинника
    return endMs <= Date.now();
  })();

  const bSvcs = settings.services || [];
  const bType = booking.serviceType || booking.type;
  const svc   = bSvcs.find(s => s.id === booking.serviceId)
             || bSvcs.find(s => s.active && s.type===bType && Number(s.duration)===booking.durMin)
             || bSvcs.find(s => s.type===bType && Number(s.duration)===booking.durMin)
             || bSvcs.find(s => s.active && s.type===bType)
             || bSvcs.find(s => s.type===bType);
  const c     = colorOf(svc?.colorId);
  const day = booking.date
    ? (() => { const d = new Date(booking.date + "T12:00:00"); const dow = (d.getDay()+6)%7; return { num:d.getDate(), month:_MLABELS[d.getMonth()], label:_DLABELS[dow], fullLabel:_DLABELS_FULL[dow], wk:dow>=5 }; })()
    : getDayInfo(booking.day);
  // Сусідні записи цього учня об'єднані на картці розкладу — тут показуємо
  // сумарну ціну й тривалість (booking сам лишається одним "чесним" записом
  // для дій: скасувати/неявка/повтор/редагування діють лише на нього).
  const durMinDisplay = mergeInfo ? mergeInfo.durMin : booking.durMin;
  const discountAmtDisplay = (booking.discount && booking.customPrice == null) ? Math.round(booking.discount * booking.durMin / 60) : 0;
  const price = mergeInfo ? mergeInfo.price : computeBookingPrice(booking, settings.services);
  const ini   = booking.name.trim().split(" ").slice(0, 2).map(w => w[0]).join("");
  // Порядковий номер цього уроку серед усіх уроків учня (без особистих подій
  // і скасованих) — бейдж у шапці картки запису.
  const lessonNumber = (() => {
    if (booking.type === "personal") return null;
    const studentLessons = (bookings || [])
      .filter(x => x.userId === booking.userId && x.status !== "cancelled" && x.type !== "personal")
      .sort((a, b) => (a.date || "").localeCompare(b.date || "") || (a.startMin - b.startMin));
    const idx = studentLessons.findIndex(x => x.id === booking.id);
    return idx >= 0 ? idx + 1 : studentLessons.length + 1;
  })();
  const typeLabel = booking.type === "school" ? "🎓 Автошкола" : "🚗 Приватний";

  const sameDayBookings = (bookings || []).filter(x =>
    x.id !== booking.id && x.status !== "cancelled" &&
    (booking.date ? x.date === booking.date : x.day === booking.day)
  );
  const otherDayTotal = sameDayBookings.reduce((sum, x) => sum + computeBookingPrice(x, settings.services), 0);
  const nextStart = sameDayBookings
    .filter(x => x.startMin > booking.startMin)
    .reduce((min, x) => Math.min(min, x.startMin), Infinity);
  const maxDurMin = nextStart === Infinity ? 360 : Math.max(15, nextStart - booking.startMin);
  // Конфлікт нової тривалості: перетин з наступним записом або вихід за робочі години
  const _wantDur = parseInt(draftDur, 10) || booking.durMin;
  const durConflict = !editOpen ? null
    : (nextStart !== Infinity && booking.startMin + _wantDur > nextStart) ? "Час зайнятий"
    : (settings.workEnd != null && booking.startMin + _wantDur > settings.workEnd * 60 && _wantDur > booking.durMin) ? "Поза робочим часом"
    : null;

  const openEdit = () => {
    // Редагування завжди діє лише на цей окремий запис — навіть якщо картка
    // об'єднана, стартуємо від його власної (не сумарної) ціни.
    const ownPrice = mergeInfo ? computeBookingPrice(booking, settings.services) : price;
    setDraftPrice(String(ownPrice));
    setDraftDur(String(booking.durMin));
    setEditRate(booking.durMin > 0 ? ownPrice / booking.durMin : 0);
    setEditOpen(true);
  };
  const onDurChange = (v) => {
    setDraftDur(v);
    const n = parseInt(v, 10);
    if (isNaN(n)) return;
    // Ціна не ручна — рахуємо за тарифом (з надбавкою і знижкою), щоб після збереження вона лишилась автоматичною
    if (booking.manualPrice == null) setDraftPrice(String(computeBookingPrice({ ...booking, durMin: n }, settings.services)));
    else if (editRate) setDraftPrice(String(Math.round(editRate * n)));
  };
  const saveEdit = () => {
    if (gone) return;
    if (durConflict || draftPrice.trim() === "") return; // порожня ціна — не «0 ₴»: безкоштовний урок вводять нулем
    const p = Math.max(0, parseInt(draftPrice, 10) || 0);
    const d = Math.min(maxDurMin, Math.max(15, parseInt(draftDur, 10) || booking.durMin));
    // Ручну ціну фіксуємо лише якщо інструктор справді змінив суму; збіглася з розрахунковою (тариф, надбавка, знижка) — лишаємо авто,
    // щоб ціна далі сама відстежувала знижку/зміну тарифу.
    const autoP = computeBookingPrice({ ...booking, manualPrice: null, durMin: d }, settings.services);
    onAction("editBooking", { ...booking, manualPrice: p === autoP ? null : p, durMin: d, durationHours: d / 60 });
    setEditOpen(false);
  };

  const IcoPhone = <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2A19.79 19.79 0 0 1 4.14 6.18 2 2 0 0 1 6.12 4h3a2 2 0 0 1 2 1.72c.13 1 .37 1.98.72 2.91a2 2 0 0 1-.45 2.11L10 12a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.93.35 1.91.59 2.91.72A2 2 0 0 1 22 16.92z"/></svg>;
  const IcoChat  = <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>;
  const IcoProfile = <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/></svg>;
  const IcoHistory = <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg>;

  const _close = () => setClosing(true);

  return (
    <>
      <style>{`
        @keyframes _bm-up{from{transform:translateY(100%)}to{transform:translateY(0)}}
        @keyframes _bm-down{from{transform:translateY(0);opacity:1}to{transform:translateY(100%);opacity:0}}
        @keyframes _bm-bg-in{from{opacity:0}to{opacity:1}}
        @keyframes _bm-bg-out{from{opacity:1}to{opacity:0}}
        ._bm-press{transition:transform .12s ease,opacity .12s ease}
        ._bm-press:active{transform:scale(0.94);opacity:0.85}
      `}</style>
      <div onClick={closing ? undefined : _close} style={{
        position:"fixed",inset:0,zIndex:200,
        background:shade(0.55),
        display:"flex",alignItems:"flex-end",justifyContent:"center",
        backdropFilter:"blur(8px)",
        animation: closing ? `_bm-bg-out 0.26s ease-in forwards` : `_bm-bg-in 0.2s ease-out`,
      }}>
        <div onClick={e=>e.stopPropagation()}
          onAnimationEnd={closing ? ()=>{ setClosing(false); onClose(); } : undefined}
          style={{
            position:"relative",
            width:"100%",maxWidth:480,background:BG_DEEP,
            borderRadius:"24px 24px 0 0",
            boxShadow:`0 -2px 0 ${c}66, 0 -16px 60px ${shade(0.6)}`,
            maxHeight:"85vh",overflowY:"auto",
            WebkitOverflowScrolling:"touch",scrollbarWidth:"none",
            pointerEvents: closing ? "none" : undefined,
            animation: closing
              ? `_bm-down 0.26s ease-in forwards`
              : `_bm-up 0.38s cubic-bezier(0.34,1.56,0.64,1)`,
          }}>
          <button onClick={_close} style={{
            position:"absolute", top:10, right:12, zIndex:5,
            width:26, height:26, borderRadius:RAD.sm, border:"none", cursor:"pointer",
            background:"rgba(239,68,68,0.18)", color:"#ef4444",
            display:"flex", alignItems:"center", justifyContent:"center",
            fontSize:13, fontWeight:800, lineHeight:1,
          }}>✕</button>

          {/* Header: handle + student info */}
          <div style={{
            padding:"10px 16px 14px",
            background:`linear-gradient(145deg,${c}22,${c}0d)`,
            borderBottom:`1px solid ${c}28`,
            borderRadius:"24px 24px 0 0",
          }}>
            <div style={{width:36,height:4,borderRadius:2,background:`${c}66`,margin:"0 auto 12px"}}/>
            <div style={{display:"flex",alignItems:"center",gap:10}}>
              <div style={{
                width:40,height:40,borderRadius:RAD.md,flexShrink:0,
                background:`linear-gradient(145deg,${c},color-mix(in srgb,${c} 55%,#000))`,
                boxShadow:`0 0 0 2px ${c}44`,
                display:"flex",alignItems:"center",justifyContent:"center",
                fontSize:15,fontWeight:900,color:"#fff",
              }}>{ini}</div>
              <div style={{flex:1,minWidth:0}}>
                <div style={{display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}>
                  <div style={{fontSize:15,fontWeight:800,color:TEXT,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{booking.name}</div>
                  {lessonNumber != null && (
                    <span style={{
                      fontSize:11,fontWeight:800,padding:"2px 7px",borderRadius:RAD.full,flexShrink:0,
                      background:`${BLUE}1f`,color:BLUE,
                    }}>🚗 {lessonNumber}-й урок</span>
                  )}
                </div>
                <div style={{fontSize:10,color:c,fontWeight:700,marginTop:1}}>{typeLabel}</div>
              </div>
            </div>
            {filmingConsent != null && (
              <div style={{
                display:"flex", alignItems:"center", gap:6, marginTop:8,
                background:`${filmingConsent ? GREEN : RED}1f`,
                border:`1px solid ${filmingConsent ? GREEN : RED}44`,
                borderRadius:RAD.sm, padding:"5px 9px",
              }}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke={filmingConsent ? GREEN : RED} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 8a2 2 0 0 1 2-2h2l1.5-2h7L17 6h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>
                  <circle cx="12" cy="13" r="3.2"/>
                  {!filmingConsent && <line x1="2" y1="2" x2="22" y2="22"/>}
                </svg>
                <span style={{fontSize:10.5,fontWeight:700,color:filmingConsent ? GREEN : RED}}>{filmingConsent ? "Дозвіл на зйомку відео/аудіо" : "Зйомка заборонена"}</span>
              </div>
            )}
          </div>

          {gone && !closing && (
            <div data-testid="booking-gone" style={{margin:"10px 10px 0",padding:"10px 12px",borderRadius:RAD.md,textAlign:"center",fontSize:13,fontWeight:800,background:"rgba(239,68,68,0.14)",color:"#ef4444"}}>
              Цей урок уже скасовано
            </div>
          )}
          {/* Action buttons */}
          <div style={{padding:"10px 10px 0",display:"flex",gap:8}}>
            <button disabled={!String(booking.phone || "").replace(/\D/g, "")} onClick={() => onAction("call", booking)} style={{ ...(!String(booking.phone || "").replace(/\D/g, "") && { opacity:0.4 }),
              flex:1,display:"flex",alignItems:"center",justifyContent:"center",gap:7,
              padding:"11px",borderRadius:RAD.md,border:"none",cursor:"pointer",fontFamily:"inherit",
              background:`${GREEN}1f`,color:GREEN,fontSize:13,fontWeight:800,
            }}>{IcoPhone} Дзвонити</button>
            <button onClick={() => onAction("chat", booking)} style={{
              flex:1,display:"flex",alignItems:"center",justifyContent:"center",gap:7,
              padding:"11px",borderRadius:RAD.md,border:"none",cursor:"pointer",fontFamily:"inherit",
              background:`rgba(${GLOW},0.1)`,color:BLUE,fontSize:13,fontWeight:800,
            }}>{IcoChat} Чат</button>
          </div>
          <div style={{padding:"8px 10px 4px",display:"flex",gap:8}}>
            <button onClick={() => onViewStudent?.(booking.userId, false)} style={{
              flex:1,display:"flex",alignItems:"center",justifyContent:"center",gap:7,
              padding:"11px",borderRadius:RAD.md,border:"none",cursor:"pointer",fontFamily:"inherit",
              background:`${PURPLE}1f`,color:PURPLE,fontSize:13,fontWeight:800,
            }}>{IcoProfile} Профіль</button>
            <button onClick={() => onViewStudent?.(booking.userId, true)} style={{
              flex:1,display:"flex",alignItems:"center",justifyContent:"center",gap:7,
              padding:"11px",borderRadius:RAD.md,border:"none",cursor:"pointer",fontFamily:"inherit",
              background:`${GOLD}1f`,color:GOLD,fontSize:13,fontWeight:800,
            }}>{IcoHistory} Історія</button>
          </div>

          {!isPastLocked && <LateNotifyRow booking={booking}/>}

          <AttendanceRow booking={booking} bookings={bookings}/>

          {/* Ціна/час — синя колірна картка (редагувати + дата/час/ціна разом) */}
          {(Number(booking.rating) >= 1 || booking.ratingComment) && (
            <div data-testid="student-rating" style={{
              margin:"12px 14px 0",padding:"10px 14px",borderRadius:RAD.md,
              background:`${GOLD}14`,border:`1px solid ${GOLD}4d`,
            }}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom: booking.ratingComment ? 3 : 0}}>
                <div style={{fontSize:10,fontWeight:700,letterSpacing:.5,color:GOLD}}>⭐ Оцінка уроку від учня (бачите лише ви)</div>
                {Number(booking.rating) >= 1 && <div style={{color:GOLD,fontSize:13,letterSpacing:1}}>{"★".repeat(Math.min(5, Number(booking.rating)))}{"☆".repeat(5 - Math.min(5, Number(booking.rating)))}</div>}
              </div>
              {booking.ratingComment && <div style={{fontSize:13,color:TEXT,lineHeight:1.4,whiteSpace:"pre-wrap",wordBreak:"break-word"}}>{booking.ratingComment}</div>}
            </div>
          )}
          {booking.studentNote && (
            <div style={{
              margin:"12px 14px 0",padding:"10px 14px",borderRadius:RAD.md,
              background:`${GOLD}14`,border:`1px solid ${GOLD}4d`,
            }}>
              <div style={{fontSize:10,fontWeight:700,letterSpacing:.5,color:GOLD,marginBottom:3}}>💬 Коментар учня</div>
              <div style={{fontSize:13,color:TEXT,lineHeight:1.4,whiteSpace:"pre-wrap",wordBreak:"break-word"}}>{booking.studentNote}</div>
            </div>
          )}
          <div style={{
            margin:"12px 14px 0",padding:"12px 14px",borderRadius:RAD.md,
            background:`linear-gradient(155deg,color-mix(in srgb,${BLUE} 40%,${BG_DEEP}) 0%,${BG_DEEP} 100%)`,
            border:`1px solid color-mix(in srgb,${BLUE} 38%,transparent)`,
          }}>
            {!editOpen && !isPastLocked && (
              <button onClick={openEdit} style={{
                width:"100%",padding:"10px",borderRadius:RAD.md,border:"none",cursor:"pointer",fontFamily:"inherit",
                background:"rgba(0,0,0,0.22)",color:"#fff",fontSize:13,fontWeight:800,
                display:"flex",alignItems:"center",justifyContent:"center",gap:7,marginBottom:12,
              }}>✎ Редагувати ціну і час</button>
            )}

            {/* Edit sheet: ціна/тривалість */}
            {editOpen && (
              <div style={{marginBottom:12}}>
                <div style={{textAlign:"center",fontSize:10,fontWeight:700,color:GOLD,marginBottom:10}}>
                  Разом за день: {otherDayTotal + (parseInt(draftPrice,10)||0)}₴
                </div>
                <div style={{display:"flex",gap:10,marginBottom:8}}>
                  <div style={{flex:1}}>
                    <div style={{fontSize:11,fontWeight:700,letterSpacing:1,color:"rgba(255,255,255,.7)",textTransform:"uppercase",marginBottom:5,textAlign:"center"}}>Тривалість, хв</div>
                    <input type="number" min={15} max={maxDurMin} step={5} value={draftDur}
                      onChange={e=>onDurChange(e.target.value)}
                      style={{width:"100%",textAlign:"center",padding:"9px 6px",borderRadius:RAD.sm,border:"1px solid rgba(255,255,255,0.18)",background:"rgba(0,0,0,0.22)",color:"#fff",fontSize:14,fontWeight:800,fontFamily:"inherit"}}/>
                  </div>
                  <div style={{flex:1}}>
                    <div style={{fontSize:11,fontWeight:700,letterSpacing:1,color:"rgba(255,255,255,.7)",textTransform:"uppercase",marginBottom:5,textAlign:"center"}}>Ціна, ₴</div>
                    <input type="number" min={0} step={50} value={draftPrice}
                      onChange={e=>setDraftPrice(e.target.value)}
                      style={{width:"100%",textAlign:"center",padding:"9px 6px",borderRadius:RAD.sm,border:"1px solid rgba(255,255,255,0.18)",background:"rgba(0,0,0,0.22)",color:"#fff",fontSize:14,fontWeight:800,fontFamily:"inherit"}}/>
                  </div>
                </div>
                <div style={{marginBottom:8}}>
                  <DurPicker dark max={maxDurMin} value={parseInt(draftDur,10)||booking.durMin} onChange={v=>onDurChange(String(v))}/>
                </div>
                {durConflict && (
                  <div style={{fontSize:12,color:"#ef4444",textAlign:"center",marginBottom:8,fontWeight:700}}>{durConflict}</div>
                )}
                <div style={{fontSize:11,color:"rgba(255,255,255,.65)",textAlign:"center",marginBottom:10}}>
                  Макс. тривалість зараз: {maxDurMin}хв · ціна перераховується автоматично при зміні тривалості
                </div>
                <div style={{display:"flex",gap:8}}>
                  <button onClick={()=>setEditOpen(false)} style={{flex:1,padding:"9px",borderRadius:RAD.sm,border:"none",cursor:"pointer",fontFamily:"inherit",background:"rgba(0,0,0,0.22)",color:"rgba(255,255,255,.75)",fontSize:12.5,fontWeight:700}}>Скасувати</button>
                  <button onClick={saveEdit} disabled={!!durConflict} style={{flex:1,padding:"9px",borderRadius:RAD.sm,border:"none",cursor:"pointer",fontFamily:"inherit",opacity:durConflict?0.45:1,background:GREEN,color:"#0a0d0a",fontSize:12.5,fontWeight:800}}>Зберегти</button>
                </div>
              </div>
            )}

            {/* Info grid */}
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr"}}>
              {[
                { label:"Дата",  val:`${day.num} ${day.month}`, sub:day.label },
                { label:"Час",   val:`${fmtTime(booking.startMin)}`, sub:`–${fmtTime(booking.startMin+durMinDisplay)}` },
                { label:"Ціна",  val:`${price}₴`, sub: mergeInfo ? `${mergeInfo.count} ${plural(mergeInfo.count, "запис", "записи", "записів")}, ${durMinDisplay}хв` : booking.surcharge && discountAmtDisplay ? `+${booking.surcharge}₴ / −${discountAmtDisplay}₴` : booking.surcharge ? `+${booking.surcharge}₴` : discountAmtDisplay ? `−${discountAmtDisplay}₴ знижка` : (svc ? `${svc.duration}хв` : "—"), gold: !!booking.surcharge && !mergeInfo },
              ].map(({ label, val, sub, gold }, i) => (
                <div key={i} style={{
                  padding:"4px 6px",
                  display:"flex",flexDirection:"column",alignItems:"center",textAlign:"center",
                  borderRight: i < 2 ? "1px solid rgba(255,255,255,0.18)" : "none",
                }}>
                  <div style={{fontSize:11,fontWeight:700,letterSpacing:1,color:"rgba(255,255,255,.7)",textTransform:"uppercase",marginBottom:5}}>{label}</div>
                  <div style={{fontSize:15,fontWeight:900,color: gold ? GOLD : "#fff",lineHeight:1}}>{val}</div>
                  <div style={{fontSize:11,color: gold ? `${GOLD}cc` : "rgba(255,255,255,.65)",marginTop:3,fontWeight:600}}>{sub}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Перевірка ціни сервером (functions/enforceBookingPrice): виправлена або неперевірена ціна */}
          {(booking.priceClientSent != null || booking.priceCheck === "mismatch") && booking.manualPrice == null && (
            <div style={{margin:"10px 14px 0",padding:"9px 12px",borderRadius:RAD.md,fontSize:12,fontWeight:700,lineHeight:1.4,
              background:`${GOLD}1f`,border:`1px solid ${GOLD}55`,color:GOLD}}>
              {booking.priceClientSent != null
                ? `⚠️ Ціну виправлено сервером: застосунок учня передав ${booking.priceClientSent === "none" ? "без ціни" : `${booking.priceClientSent}₴`}, за тарифом — ${booking.price}₴.`
                : `⚠️ Ціну не вдалося перевірити автоматично (${booking.priceCheckReason || "?"}) — перевірте вручну.`}
            </div>
          )}

          {/* Онлайн-оплата уроку (Monobank): стан, повернення, звільнення від оплати */}
          <BookingPaymentBox booking={booking} settings={settings}/>

          {/* Мітка — booking.tag/tagManual, якщо ручна; інакше показуємо автотег
              (за порядком уроку/сумою боргу), рахований у батьківському компоненті. */}
          {(() => {
            const displayTag = booking.tagManual ? (booking.tag || null) : (booking.tag || autoTag || null);
            const isAuto = !booking.tagManual && !booking.tag && !!autoTag;
            return (
              <div style={{
                margin:"10px 14px",padding:"12px 14px",borderRadius:RAD.md,
                background:`linear-gradient(155deg,color-mix(in srgb,${GOLD} 38%,${BG_DEEP}) 0%,${BG_DEEP} 100%)`,
                border:`1px solid color-mix(in srgb,${GOLD} 36%,transparent)`,
              }}>
                <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:6}}>
                  <div style={{fontSize:11,fontWeight:700,letterSpacing:1,color:"rgba(255,255,255,.8)",textTransform:"uppercase"}}>
                    🏷️ Мітка {isAuto && <span style={{color:"rgba(255,255,255,.6)",textTransform:"none",letterSpacing:0}}>(авто)</span>}
                  </div>
                  <div onClick={() => setTagPickerOpen(o => !o)} style={{
                    fontSize:11,fontWeight:800,color:"#fff",cursor:"pointer",padding:"2px 8px",
                    borderRadius:RAD.sm,background:"rgba(0,0,0,0.25)",
                  }}>{tagPickerOpen ? "Закрити" : (displayTag ? "Змінити" : "+ Додати")}</div>
                </div>
                {displayTag && !tagPickerOpen && (() => {
                  const tp = TAG_PRESETS.find(t=>t.id===displayTag);
                  if (!tp) return null;
                  const label = displayTag === "debt" && booking.debtAmount > 0 ? `${tp.label} ${booking.debtAmount}₴` : tp.label;
                  return (
                    <div onClick={()=>act("setTag",{...booking,tag:null})} title="Тап — прибрати" style={{
                      display:"inline-flex",alignItems:"center",gap:5,padding:"5px 9px",borderRadius:RAD.lg,
                      background:"rgba(0,0,0,0.22)",border:"1px solid rgba(255,255,255,0.25)",cursor:"pointer",
                    }}>
                      <span style={{fontSize:14}}>{tp.icon}</span>
                      <span style={{fontSize:11,fontWeight:700,color:"#fff"}}>{label}</span>
                    </div>
                  );
                })()}
                {displayTag === "debt" && !tagPickerOpen && (
                  <div style={{display:"flex",alignItems:"center",gap:6,marginTop:7}}>
                    <input
                      type="number" inputMode="decimal" min="0"
                      placeholder="Сума боргу, ₴"
                      value={debtInput}
                      onChange={e=>setDebtInput(e.target.value)}
                      onKeyDown={e=>{ if(e.key==="Enter") act("setTag",{...booking,tag:"debt",debtAmount:Number(debtInput)||0}); }}
                      style={{
                        flex:1,padding:"7px 10px",borderRadius:RAD.sm,
                        border:"1px solid rgba(255,255,255,0.18)",background:"rgba(0,0,0,0.22)",color:"#fff",
                        fontSize:12,outline:"none",boxSizing:"border-box",
                      }}
                    />
                    <button onClick={()=>act("setTag",{...booking,tag:"debt",debtAmount:Number(debtInput)||0})} style={{
                      padding:"7px 12px",borderRadius:RAD.sm,border:"none",cursor:"pointer",fontFamily:"inherit",
                      background:"rgba(0,0,0,0.25)",color:"#fff",fontSize:12,fontWeight:800,
                    }}>Зберегти</button>
                  </div>
                )}
                {tagPickerOpen && (
                  <div style={{display:"grid",gridTemplateColumns:"repeat(2,1fr)",gap:7,paddingTop:displayTag?8:0}}>
                    {TAG_PRESETS.map(tp=>(
                      <button key={tp.id} onClick={()=>{ act("setTag",{...booking,tag: displayTag===tp.id?null:tp.id}); setTagPickerOpen(false); }} style={{
                        display:"flex",alignItems:"center",justifyContent:"center",gap:6,
                        padding:"9px 4px",borderRadius:RAD.md,cursor:"pointer",fontFamily:"inherit",
                        border: displayTag===tp.id ? "1.5px solid rgba(255,255,255,0.6)" : "1px solid rgba(255,255,255,0.18)",
                        background: displayTag===tp.id ? "rgba(0,0,0,0.3)" : "rgba(0,0,0,0.22)",
                      }}>
                        <span style={{fontSize:15}}>{tp.icon}</span>
                        <span style={{fontSize:11,fontWeight:700,color:"rgba(255,255,255,.85)"}}>{tp.label}</span>
                      </button>
                    ))}
                  </div>
                )}
                <div style={{marginTop:8,fontSize:10.5,lineHeight:1.4,color:"rgba(255,255,255,.55)"}}>
                  Позначка на картці запису в розкладі (1-й урок, іспит, борг тощо). Перший урок ставиться автоматично, решту — вручну («Змінити»).
                </div>
              </div>
            );
          })()}

          {/* Маневри — фіолетова колірна картка */}
          <div data-maneuvers="1" style={{
            margin:"10px 14px 0",padding:"12px 14px",borderRadius:RAD.md,
            background:`linear-gradient(155deg,color-mix(in srgb,${PURPLE} 38%,${BG_DEEP}) 0%,${BG_DEEP} 100%)`,
            border:`1px solid color-mix(in srgb,${PURPLE} 36%,transparent)`,
          }}>
            <div style={{fontSize:11,fontWeight:700,letterSpacing:1,color:"rgba(255,255,255,.75)",textTransform:"uppercase",marginBottom:8}}>
              🚗 Маневри
            </div>
            <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:8}}>
              {[
                { key:"rozvorot",   label:"Розворот" },
                { key:"parking90",  label:"Паркування 90" },
                { key:"parking45",  label:"Паркування 45" },
              ].map(m => {
                const active = !!maneuverState[m.key];
                const count = maneuverCounts[m.key] || 0;
                const isSuccess = (maneuverResults[m.key] || "success") === "success";
                return (
                  <div key={m.key} style={{position:"relative"}}>
                    <button onClick={() => toggleManeuver(m.key)} style={{
                      width:"100%", fontFamily:"inherit",
                      background: active ? "linear-gradient(155deg,#fff3,rgba(0,0,0,0.15))" : "rgba(0,0,0,0.22)",
                      border: active ? "1.5px solid rgba(255,255,255,0.55)" : "1.5px solid rgba(255,255,255,0.15)",
                      borderRadius:RAD.md, padding:"10px 4px",
                      textAlign:"center", fontSize:10.5, fontWeight:700,
                      color: "#fff",
                      cursor: active ? "default" : "pointer",
                      boxShadow: active ? "0 3px 12px rgba(0,0,0,0.3)" : "none",
                    }}>
                      {m.label}
                    </button>
                    <div style={{
                      position:"absolute", top:-7, right:-6,
                      background:GOLD, color:"#1a1200", fontSize:10, fontWeight:900,
                      width:18, height:18, borderRadius:"50%",
                      display:"flex", alignItems:"center", justifyContent:"center",
                      border:"2px solid rgba(0,0,0,0.4)", pointerEvents:"none",
                    }}>{count}</div>
                    {active && (
                      <div onClick={() => toggleManeuverResult(m.key)} style={{
                        position:"absolute", bottom:-7, right:-6,
                        background: isSuccess ? GREEN : RED, color:"#fff", fontSize:10, fontWeight:900,
                        width:18, height:18, borderRadius:"50%",
                        display:"flex", alignItems:"center", justifyContent:"center",
                        border:"2px solid rgba(0,0,0,0.4)", cursor:"pointer",
                      }} title={isSuccess ? "Вдало (тап — позначити невдало)" : "Невдало (тап — позначити вдало)"}>
                        {isSuccess ? "✓" : "✕"}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <div style={{marginTop:8,fontSize:10.5,lineHeight:1.4,color:"rgba(255,255,255,.55)"}}>
              Тап по маневру — відмітити, що його відпрацювали на цьому уроці. Золотий кружок — скільки разів учень відпрацював його за весь час. ✓ / ✕ — вдало чи невдало (тап — змінити).
            </div>
          </div>

          {/* Медаль за урок — золота колірна картка (прив'язана до цього booking, видно учню біля завершеного запису) */}
          <div style={{
            margin:"10px 14px 0",padding:"12px 14px",borderRadius:RAD.md,
            background:`linear-gradient(155deg,color-mix(in srgb,${GOLD} 38%,${BG_DEEP}) 0%,${BG_DEEP} 100%)`,
            border:`1px solid color-mix(in srgb,${GOLD} 36%,transparent)`,
          }}>
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:6}}>
              <div style={{fontSize:11,fontWeight:700,letterSpacing:1,color:"rgba(255,255,255,.8)",textTransform:"uppercase"}}>
                🏅 Заохочення за урок
              </div>
              <div onClick={() => setBadgePickerOpen(o => !o)} style={{
                fontSize:11,fontWeight:800,color:"#fff",cursor:"pointer",padding:"2px 8px",
                borderRadius:RAD.sm,background:"rgba(0,0,0,0.25)",
              }}>{badgePickerOpen ? "Закрити" : "+ Додати"}</div>
            </div>
            {Object.entries(allBadges).filter(([,b])=>b.bookingId===booking.id).length > 0 && (
              <div style={{display:"flex",flexWrap:"wrap",gap:6,marginBottom:badgePickerOpen?8:0}}>
                {Object.entries(allBadges).filter(([,b])=>b.bookingId===booking.id).map(([bid,b])=>(
                  <div key={bid} onClick={()=>removeBookingBadge(bid)} title="Тап — прибрати" style={{
                    display:"flex",alignItems:"center",gap:5,padding:"5px 9px",borderRadius:RAD.lg,
                    background:"rgba(0,0,0,0.22)",border:"1px solid rgba(255,255,255,0.25)",cursor:"pointer",
                  }}>
                    <span style={{fontSize:14}}>{b.icon}</span>
                    <span style={{fontSize:11,fontWeight:700,color:"#fff"}}>{b.label}</span>
                  </div>
                ))}
              </div>
            )}
            {badgePickerOpen && (
              <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:7,paddingBottom:4}}>
                {BADGE_PRESETS.map((bp,i)=>(
                  <button key={i} onClick={()=>awardBookingBadge(bp.icon,bp.label)} style={{
                    display:"flex",flexDirection:"column",alignItems:"center",gap:4,
                    padding:"9px 4px",borderRadius:RAD.md,border:"1px solid rgba(255,255,255,0.18)",cursor:"pointer",
                    background:"rgba(0,0,0,0.22)",fontFamily:"inherit",
                  }}>
                    <span style={{fontSize:18}}>{bp.icon}</span>
                    <span style={{fontSize:11,fontWeight:700,color:"rgba(255,255,255,.85)",textAlign:"center",lineHeight:1.2}}>{bp.label}</span>
                  </button>
                ))}
              </div>
            )}
            <div style={{marginTop:8,fontSize:10.5,lineHeight:1.4,color:"rgba(255,255,255,.55)"}}>
              Нагорода учню за цей урок. Учень побачить її біля цього уроку в «Моїх записах». Тап по значку — прибрати.
            </div>
          </div>


          {/* Queue */}
          {queueEntries.length > 0 && (
            <div style={{padding:"10px 14px",borderBottom:`1px solid ${ink(0.06)}`}}>
              <div style={{fontSize:11,fontWeight:700,letterSpacing:1,color:GOLD,textTransform:"uppercase",marginBottom:6}}>
                ⏳ Черга ({queueEntries.length})
              </div>
              {queueEntries.map((e, i) => (
                <div key={e.uid||i} style={{display:"flex",alignItems:"center",gap:8,padding:"4px 0",borderBottom: i < queueEntries.length-1 ? `1px solid ${ink(0.04)}` : "none"}}>
                  <div style={{width:16,height:16,borderRadius:RAD.xs,background:ink(0.07),display:"flex",alignItems:"center",justifyContent:"center",fontSize:10,fontWeight:800,color:GOLD,flexShrink:0}}>{i+1}</div>
                  <div style={{flex:1,minWidth:0}}>
                    <div style={{fontSize:12,fontWeight:700,color:TEXT,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{e.name || "—"}</div>
                    {e.phone && <div style={{fontSize:10,color:DIM}}>{e.phone}</div>}
                  </div>
                  {e.uid && (() => {
                    const dateStr = booking.date || (() => {
                      const d = new Date(); d.setHours(0,0,0,0);
                      d.setDate(d.getDate() + (booking.day || 0));
                      return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
                    })();
                    const hh = String(Math.floor(booking.startMin/60)).padStart(2,'0');
                    const mm = String(booking.startMin%60).padStart(2,'0');
                    const slotKey = `${dateStr}_${hh}:${mm}`;
                    return (
                      <button onClick={() => update(ref(db, '/'), {
                        [`queue/${slotKey}/entries/${e.uid}`]: null,
                        [`userQueue/${e.uid}/${slotKey}`]: null,
                      }).catch(dbFail("modals:1128"))}
                        style={{width:22,height:22,borderRadius:RAD.xs,border:"none",cursor:"pointer",flexShrink:0,
                          background:"rgba(239,68,68,0.15)",color:"rgba(248,113,113,0.9)",fontSize:11,fontWeight:800,
                          display:"flex",alignItems:"center",justifyContent:"center"}}>✕</button>
                    );
                  })()}
                </div>
              ))}
            </div>
          )}

          {/* Cancel link */}
          {isPastLocked ? (
            <div style={{
              width:"100%",padding:"10px",textAlign:"center",
              borderTop:`1px solid ${ink(0.05)}`,
              color:TEXT_FAINT,fontSize:10.5,fontWeight:600,
              marginTop:4,marginBottom:20,
            }}>🔒 Минулий запис — редагування й скасування заблоковано</div>
          ) : (
            <button onClick={() => { act("cancel", booking); _close(); }} style={{
              width:"100%",padding:"10px",border:"none",cursor:"pointer",
              background:"none",borderTop:`1px solid ${ink(0.05)}`,
              color:"rgba(248,113,113,0.7)",fontSize:11,fontWeight:600,
              marginTop:4,marginBottom:20,
            }}>Скасувати запис</button>
          )}

        </div>
      </div>
    </>
  );
}

// ═══════════════════════════════════════════════════════════════
// DRUM ROLL PICKER (iOS-style scroll wheel)
// ═══════════════════════════════════════════════════════════════
function DrumRoll({ items, currentIdx, onChange, label, itemH=42, visible=4 }) {
  const { BG_DEEP, SURF_LO, DIM, FAINT, SI , GLOW, SHADE, INK } = useContext(ThemeContext);
  const glow=a=>`rgba(${GLOW},${a})`,shade=a=>`rgba(${SHADE},${a})`,ink=a=>`rgba(${INK},${a})`;
  const SURFACE_LO = SURF_LO, TEXT_DIM = DIM, TEXT_FAINT = FAINT, SHADOW_IN = SI;
  const ref = useRef(null);
  const timerRef = useRef(null);
  const containerH = itemH * visible;
  const padV = Math.floor(visible / 2) * itemH;

  useEffect(() => {
    if (ref.current) ref.current.scrollTop = currentIdx * itemH;
  }, [currentIdx, itemH]);

  const handleScroll = () => {
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      if (!ref.current) return;
      const idx = Math.max(0, Math.min(items.length - 1, Math.round(ref.current.scrollTop / itemH)));
      onChange(idx);
    }, 80);
  };

  return (
    <div style={{flex:1,display:"flex",flexDirection:"column",alignItems:"stretch"}}>
      {label && <div style={{fontSize:11,color:TEXT_FAINT,letterSpacing:1.5,textTransform:"uppercase",fontWeight:700,textAlign:"center",marginBottom:5}}>{label}</div>}
      <div style={{position:"relative",height:containerH,borderRadius:RAD.md,overflow:"hidden",
        background:`linear-gradient(135deg,${BG_DEEP},${SURFACE_LO})`,boxShadow:SHADOW_IN}}>
        {/* Center green highlight */}
        <div style={{
          position:"absolute",zIndex:2,pointerEvents:"none",
          top:Math.floor(visible/2)*itemH, left:4, right:4, height:itemH,
          borderRadius:RAD.sm,
          background:"rgba(126,217,87,0.13)",
          border:"1.5px solid rgba(126,217,87,0.4)"
        }}/>
        {/* Top/bottom fade */}
        <div style={{
          position:"absolute",zIndex:3,inset:0,pointerEvents:"none",
          background:`linear-gradient(to bottom,${BG_DEEP}EE 0%,transparent 36%,transparent 64%,${BG_DEEP}EE 100%)`
        }}/>
        {/* Scrollable list */}
        <div ref={ref} className="drum-scroll" onScroll={handleScroll} style={{
          position:"absolute",inset:0,
          overflowY:"scroll",overflowX:"hidden",
          scrollSnapType:"y mandatory",
          WebkitOverflowScrolling:"touch",
          scrollbarWidth:"none",
          paddingTop:padV, paddingBottom:padV,
        }}>
          {items.map((item,i)=>{
            const dist = Math.abs(i - currentIdx);
            return (
              <div key={i} onClick={()=>{
                ref.current?.scrollTo({top:i*itemH,behavior:"smooth"});
                onChange(i);
              }} style={{
                height:itemH, flexShrink:0,
                display:"flex",alignItems:"center",justifyContent:"center",
                scrollSnapAlign:"center",
                fontSize:dist===0?14:11,
                fontWeight:dist===0?800:500,
                color:dist===0?GREEN:TEXT_DIM,
                opacity:dist===0?1:Math.max(0.2,1-dist*0.3),
                userSelect:"none",cursor:"pointer",
                textAlign:"center",padding:"0 4px",lineHeight:1.3,
              }}>{item.label}</div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// PERSONAL EVENT MODAL — bottom sheet для особистих подій
// ═══════════════════════════════════════════════════════════════
function PersonalEventModal({ data, onClose, onConfirm, lessonAt }) {
  const { BG_DEEP, SURF_HI, SURF_LO, BORDER, TEXT, DIM, FAINT } = useContext(ThemeContext);
  const { shade, ink } = useFX();

  const [title,          setTitle]          = useState("");
  const [durMin,         setDurMin]         = useState(60);
  const [note,           setNote]           = useState("");
  const [peDate,         setPeDate]         = useState("");
  const [peTime,         setPeTime]         = useState("");
  const [reminderHours,  setReminderHours]  = useState(null);
  const [closing,        setClosing]        = useState(false);
  const [pendingEvent,   setPendingEvent]   = useState(null);

  useEffect(() => {
    if (data) { setTitle(""); setDurMin(60); setNote(""); setPeDate(data.dateStr); setPeTime(data.time); setReminderHours(null); }
  }, [!!data]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data && !closing) return null;

  const [hh, mm] = peTime.split(":").map(Number);
  const startMin = hh * 60 + mm;
  const today = new Date(); today.setHours(0,0,0,0);
  const slotDate = new Date(peDate + "T00:00:00");
  const day = Math.round((slotDate - today) / 86400000);
  const busyLesson = lessonAt?.(peDate, startMin, durMin); // на цей час уже є урок
  const canSave = title.trim().length > 0 && !busyLesson && !!peDate && !!peTime;

  const _close = () => setClosing(true);

  return (
    <>
      <style>{`
        @keyframes _pe-up{from{transform:translateY(100%)}to{transform:translateY(0)}}
        @keyframes _pe-down{from{transform:translateY(0);opacity:1}to{transform:translateY(100%);opacity:0}}
        @keyframes _pe-bg-in{from{opacity:0}to{opacity:1}}
        @keyframes _pe-bg-out{from{opacity:1}to{opacity:0}}
      `}</style>
      <div onClick={closing ? undefined : _close} style={{
        position:"fixed",inset:0,background:shade(0.55),zIndex:200,
        display:"flex",alignItems:"flex-end",justifyContent:"center",
        backdropFilter:"blur(8px)",
        animation: closing ? `_pe-bg-out 0.26s ease-in forwards` : `_pe-bg-in 0.2s ease-out`,
      }}>
        <div onClick={e=>e.stopPropagation()}
          onAnimationEnd={closing ? ()=>{
            setClosing(false);
            setPendingEvent(null);
            if (pendingEvent) onConfirm(pendingEvent);
            else onClose();
          } : undefined}
          style={{
            position:"relative",
            width:"100%",maxWidth:480,background:BG_DEEP,
            borderRadius:"24px 24px 0 0",
            boxShadow:`0 -2px 0 rgba(45,212,191,0.3), 0 -16px 60px ${shade(0.6)}`,
            maxHeight:"85vh",overflowY:"auto",
            WebkitOverflowScrolling:"touch",scrollbarWidth:"none",
            pointerEvents: closing ? "none" : undefined,
            animation: closing ? `_pe-down 0.26s ease-in forwards` : `_pe-up 0.38s cubic-bezier(0.34,1.56,0.64,1)`,
          }}>
          <button onClick={_close} style={{
            position:"absolute", top:10, right:12, zIndex:5,
            width:26, height:26, borderRadius:RAD.sm, border:"none", cursor:"pointer",
            background:"rgba(239,68,68,0.18)", color:"#ef4444",
            display:"flex", alignItems:"center", justifyContent:"center",
            fontSize:13, fontWeight:800, lineHeight:1,
          }}>✕</button>
          <div style={{
            padding:"10px 18px 14px",
            background:"linear-gradient(145deg,rgba(45,212,191,0.12),rgba(20,184,166,0.05))",
            borderBottom:"1px solid rgba(45,212,191,0.15)",
            borderRadius:"24px 24px 0 0",
          }}>
            <div style={{width:36,height:4,borderRadius:2,background:"rgba(45,212,191,0.35)",margin:"0 auto 12px"}}/>
            <div style={{fontSize:18,fontWeight:800,color:"#2dd4bf",marginBottom:2}}>📌 Особиста подія</div>
            <div style={{fontSize:12,color:DIM}}>{peDate} · {peTime}</div>
          </div>

          <div style={{padding:"16px 18px 32px",display:"flex",flexDirection:"column",gap:16}}>
            <div style={{display:"flex",alignItems:"flex-start",gap:8}}>
              <div style={{width:26,height:26,borderRadius:RAD.sm,flexShrink:0,marginTop:18,background:"rgba(45,212,191,0.15)",color:"#2dd4bf",display:"flex",alignItems:"center",justifyContent:"center",fontSize:12}}>✎</div>
              <div style={{flex:1,minWidth:0}}>
                <div style={{fontSize:10,fontWeight:700,letterSpacing:1.2,color:FAINT,textTransform:"uppercase",marginBottom:7}}>Назва</div>
                <input
                  value={title}
                  onChange={e=>setTitle(e.target.value)}
                  placeholder="Наприклад: Лікар, Справи..."
                  style={{
                    width:"100%",padding:"10px 12px",borderRadius:RAD.md,
                    background:SURF_LO,border:`1px solid ${BORDER}`,
                    color:TEXT,fontSize:14,outline:"none",boxSizing:"border-box",fontFamily:"inherit",
                  }}
                />
              </div>
            </div>

            <div style={{display:"flex",alignItems:"flex-start",gap:8}}>
              <div style={{width:26,height:26,borderRadius:RAD.sm,flexShrink:0,marginTop:18,background:"rgba(45,212,191,0.15)",color:"#2dd4bf",display:"flex",alignItems:"center",justifyContent:"center",fontSize:12}}>📅</div>
              <div style={{flex:1,minWidth:0}}>
                <div style={{fontSize:10,fontWeight:700,letterSpacing:1.2,color:FAINT,textTransform:"uppercase",marginBottom:7}}>Дата</div>
                <input
                  type="date"
                  value={peDate}
                  onChange={e=>setPeDate(e.target.value)}
                  style={{
                    width:"100%",padding:"10px 12px",borderRadius:RAD.md,
                    background:SURF_LO,border:`1px solid ${BORDER}`,
                    color:TEXT,fontSize:13,outline:"none",boxSizing:"border-box",fontFamily:"inherit",
                  }}
                />
              </div>
            </div>

            <div style={{display:"flex",alignItems:"flex-start",gap:8}}>
              <div style={{width:26,height:26,borderRadius:RAD.sm,flexShrink:0,marginTop:18,background:"rgba(45,212,191,0.15)",color:"#2dd4bf",display:"flex",alignItems:"center",justifyContent:"center",fontSize:12}}>🕐</div>
              <div style={{flex:1,minWidth:0}}>
                <div style={{fontSize:10,fontWeight:700,letterSpacing:1.2,color:FAINT,textTransform:"uppercase",marginBottom:7}}>Час</div>
                <div style={{display:"flex",gap:6}}>
                  <select
                    value={peTime.split(":")[0] || "09"}
                    onChange={e=>setPeTime(`${e.target.value}:${peTime.split(":")[1] || "00"}`)}
                    style={{flex:1,padding:"9px 4px",borderRadius:RAD.sm,background:SURF_LO,border:`1px solid ${BORDER}`,color:TEXT,fontSize:13,outline:"none",boxSizing:"border-box",fontFamily:"inherit"}}
                  >
                    {Array.from({length:24},(_,h)=>String(h).padStart(2,"0")).map(h=>(
                      <option key={h} value={h}>{h}</option>
                    ))}
                  </select>
                  <select
                    value={peTime.split(":")[1] || "00"}
                    onChange={e=>setPeTime(`${peTime.split(":")[0] || "09"}:${e.target.value}`)}
                    style={{flex:1,padding:"9px 4px",borderRadius:RAD.sm,background:SURF_LO,border:`1px solid ${BORDER}`,color:TEXT,fontSize:13,outline:"none",boxSizing:"border-box",fontFamily:"inherit"}}
                  >
                    {["00","05","10","15","20","25","30","35","40","45","50","55"].map(m=>(
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div style={{display:"flex",alignItems:"flex-start",gap:8}}>
              <div style={{width:26,height:26,borderRadius:RAD.sm,flexShrink:0,marginTop:18,background:"rgba(45,212,191,0.15)",color:"#2dd4bf",display:"flex",alignItems:"center",justifyContent:"center",fontSize:12}}>⏱</div>
              <div style={{flex:1,minWidth:0}}>
                <div style={{fontSize:10,fontWeight:700,letterSpacing:1.2,color:FAINT,textTransform:"uppercase",marginBottom:7}}>Тривалість</div>
                <div style={{display:"flex",gap:6}}>
                  <select
                    value={String(Math.floor(durMin/60))}
                    onChange={e=>setDurMin(Math.max(15, Number(e.target.value)*60 + (durMin%60)))}
                    style={{
                      flex:1,padding:"9px 4px",borderRadius:RAD.sm,
                      background:SURF_LO,border:`1px solid ${BORDER}`,
                      color:TEXT,fontSize:13,outline:"none",boxSizing:"border-box",fontFamily:"inherit",
                    }}
                  >
                    {[0,1,2,3,4,5].map(h=>(
                      <option key={h} value={h}>{h} год</option>
                    ))}
                  </select>
                  <select
                    value={String(durMin%60).padStart(2,"0")}
                    onChange={e=>setDurMin(Math.max(15, Math.floor(durMin/60)*60 + Number(e.target.value)))}
                    style={{
                      flex:1,padding:"9px 4px",borderRadius:RAD.sm,
                      background:SURF_LO,border:`1px solid ${BORDER}`,
                      color:TEXT,fontSize:13,outline:"none",boxSizing:"border-box",fontFamily:"inherit",
                    }}
                  >
                    {["00","15","30","45"].map(m=>(
                      <option key={m} value={m}>{m} хв</option>
                    ))}
                  </select>
                </div>
                <div style={{display:"flex",gap:4,marginTop:6}}>
                  {[1,2,3,4,5].map(h=>(
                    <button key={h} onClick={()=>setDurMin(h*60)} style={{
                      flex:1,padding:"5px 0",borderRadius:RAD.sm,border:"none",cursor:"pointer",fontSize:11,fontWeight:700,fontFamily:"inherit",
                      background: durMin===h*60 ? "rgba(45,212,191,0.2)" : SURF_HI,
                      color: durMin===h*60 ? "#2dd4bf" : DIM,
                    }}>{h}г</button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <div style={{fontSize:10,fontWeight:700,letterSpacing:1.2,color:FAINT,textTransform:"uppercase",marginBottom:7}}>Нотатка (необов'язково)</div>
              <textarea
                value={note}
                onChange={e=>setNote(e.target.value)}
                rows={2}
                placeholder="Деталі..."
                style={{
                  width:"100%",padding:"10px 12px",borderRadius:RAD.md,resize:"none",
                  background:SURF_LO,border:`1px solid ${BORDER}`,
                  color:TEXT,fontSize:13,outline:"none",boxSizing:"border-box",fontFamily:"inherit",
                }}
              />
            </div>

            <div style={{display:"flex",alignItems:"flex-start",gap:8}}>
              <div style={{width:26,height:26,borderRadius:RAD.sm,flexShrink:0,marginTop:18,background:"rgba(45,212,191,0.15)",color:"#2dd4bf",display:"flex",alignItems:"center",justifyContent:"center",fontSize:12}}>⏰</div>
              <div style={{flex:1,minWidth:0}}>
                <div style={{fontSize:10,fontWeight:700,letterSpacing:1.2,color:FAINT,textTransform:"uppercase",marginBottom:7}}>Нагадування з будильником</div>
                <select
                  value={reminderHours ?? ""}
                  onChange={e=>setReminderHours(e.target.value === "" ? null : Number(e.target.value))}
                  style={{
                    width:"100%",padding:"10px 12px",borderRadius:RAD.md,
                    background:SURF_LO,border:`1px solid ${BORDER}`,
                    color:TEXT,fontSize:13,outline:"none",boxSizing:"border-box",fontFamily:"inherit",
                  }}
                >
                  <option value="">Без нагадування</option>
                  <option value="0.25">За 15 хв</option>
                  <option value="0.5">За 30 хв</option>
                  <option value="1">За 1 годину</option>
                  <option value="2">За 2 години</option>
                  <option value="4">За 4 години</option>
                  <option value="24">За 1 день</option>
                </select>
              </div>
            </div>

            {busyLesson && <div style={{fontSize:12,fontWeight:700,color:"#fca5a5",textAlign:"center"}}>На цей час уже є урок: {busyLesson.name || "учень"}. Оберіть інший час</div>}
            <button
              disabled={!canSave}
              onClick={()=>{
                if (!canSave) return;
                setPendingEvent({
                  id: `personal-${Date.now()}`,
                  day, date: peDate,
                  startMin, durMin: Math.min(durMin, 24 * 60 - startMin), // не далі опівночі
                  name: title.trim(),
                  note: note.trim(),
                  type: "personal",
                  status: "personal",
                  reminderHours,
                  wasAdminBlocked: (peDate === data.dateStr && peTime === data.time) ? !!data.slot?.adminBlocked : false,
                  createdAt: Date.now(),
                  createdBy: "admin",
                });
                _close();
              }}
              style={{
                width:"100%",padding:"13px",borderRadius:RAD.md,border:"none",cursor:"pointer",fontFamily:"inherit",
                background: canSave ? "linear-gradient(145deg,#2dd4bf,#14b8a6)" : ink(0.07),
                color: canSave ? "#fff" : FAINT,
                fontSize:14,fontWeight:800,
                boxShadow: canSave ? "0 4px 16px rgba(45,212,191,0.35)" : "none",
              }}
            >Зберегти</button>
          </div>
        </div>
      </div>
    </>
  );
}

// ═══════════════════════════════════════════════════════════════
// NEW BOOKING MODAL — compact bottom sheet
// ═══════════════════════════════════════════════════════════════
function NewBookingModal({ data, onClose, onConfirm, settings, bookings = [], blockedSlots }) {
  const { SURFACE, SURF_LO, BORDER, TEXT, DIM, FAINT, ACCENT, SO, SI } = useContext(ThemeContext);
  // Кольори/кнопки/шапка — спільні з майстром нового учня (wizardKit.jsx)
  const { OKC, SELC, TIMEC, SEL_BG, SEL_TX, BTN, INP, btnSecondary, btnPrimary, card, chip, shade, ink } = useWizardKit();
  const SURFACE_LO = SURF_LO, TEXT_DIM = DIM, TEXT_FAINT = FAINT, SHADOW_OUT = SO, SHADOW_IN = SI;
  const timeStep = data?.freeSnap ? 5 : (settings.snapMin || 30);
  const timeItems = useMemo(()=>{
    const arr=[];
    for(let m=Math.round(settings.workStart*60); m<Math.round(settings.workEnd*60); m+=timeStep)
      arr.push({label:fmtTime(m), value:m});
    return arr;
  },[settings.workStart, settings.workEnd, timeStep]);

  const activeServices = useMemo(()=>
    settings.services.filter(s=>s.active)
  ,[settings.services]);

  const [search,     setSearch]     = useState("");
  const [selStudent, setSelStudent] = useState(null);
  const [phone,      setPhone]      = useState("");
  const [newName,    setNewName]    = useState("");
  const [newPhone,   setNewPhone]   = useState("");
  const [dateOffset, setDateOffset] = useState(0);
  const [timeVal,    setTimeVal]    = useState(null);
  const [svcId,      setSvcId]      = useState(null);
  const [durSel,     setDurSel]     = useState(null); // null = тривалість послуги
  const [note,       setNote]       = useState("");
  const [debtAmount, setDebtAmount] = useState("");
  const [newTag,     setNewTag]     = useState(null); // ручна мітка запису
  const [debtOn,     setDebtOn]     = useState(false);
  const [students,   setStudents]   = useState([]);
  const [rates,      setRates]      = useState({}); // знижки й індивідуальні ціни учнів
  // «Сьогодні» на момент відкриття: майстер, залишений через північ, не має зсунути обрану дату
  const [today0,     setToday0]     = useState(() => { const t = new Date(); t.setHours(0,0,0,0); return t; });
  const [askPhone,   setAskPhone]   = useState(false); // на останній крок прийшли без повного номера — поле лишається, поки його вводять
  const [closing,    setClosing]    = useState(false);
  const [step,       setStep]       = useState(0);     // крок майстра запису
  const [leaving,    setLeaving]    = useState(false); // анімація зникнення кроку
  const [calMonth,   setCalMonth]   = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [skipDT,     setSkipDT]     = useState(false); // відкрито з конкретного слота — дата й час уже відомі
  const [dragY,      setDragY]      = useState(0);     // свайп вниз для закриття
  const dragRef = useRef(null);
  const [numPad,     setNumPad]     = useState(false); // пошук цифровою клавіатурою (останні цифри телефону)
  const searchRef = useRef(null);
  // Голосова команда: { dayOffset, startMin, heard } — що вже розібрали; voiceMatches — кілька учнів з таким ім'ям
  const [voiceIntent, setVoiceIntent] = useState(null);
  const [voiceMatches, setVoiceMatches] = useState(null);
  const [voiceMsg, setVoiceMsg] = useState("");
  const voiceAutoRef = useRef(false);
  // Хуки голосу — до раннього return; самі обробники призначаються нижче, коли відомі всі значення
  const onVoiceTextRef = useRef(null);
  const voiceTickRef = useRef(null);
  const voice = useVoiceCommand(text => onVoiceTextRef.current?.(text));
  useEffect(() => { voiceTickRef.current?.(); });

  useEffect(()=>{
    const r = ref(db, "users");
    let gotLive = false;
    // Без мережі — список учнів із збереженої копії (лише ім'я і телефон)
    cacheGet("students").then(c => { if (!gotLive && Array.isArray(c)) setStudents(c); });
    const handler = onValue(r, snap => {
      gotLive = true;
      const d = snap.val() || {};
      const list = Object.entries(d).map(([uid, u]) => {
        const p = u.profile || {};
        return { id:uid, name:p.name||u.name||"Учень", phone:p.phone||u.phone||"" };
      }).filter(s=>s.name!=="Учень"||s.phone);
      if (isDbConnected()) cacheSet("students", list);
      setStudents(list);
      setRates(studentRates(d));
    });
    return () => off(r, "value", handler);
  }, []);

  useEffect(()=>{
    if(data){
      // Час беремо рівно той, що обрано в розкладі, навіть якщо його немає в сітці кроку; поза годинами — питаємо
      const inHours = data.startMin == null || (data.startMin >= settings.workStart * 60 && data.startMin < settings.workEnd * 60);
      setTimeVal(data.full || !inHours ? null : (data.startMin ?? timeItems[0]?.value ?? null));
      const t0 = new Date(); t0.setHours(0,0,0,0); setToday0(t0); setAskPhone(false);
      setDateOffset(Math.max(0, data.day??0));
      setSearch(""); setSelStudent(null); setPhone("");
      setVoiceIntent(null); setVoiceMatches(null); setVoiceMsg(""); voiceAutoRef.current = false;
      setNewName(""); setNewPhone(""); setNote("");
      setDebtAmount(""); setNewTag(null); setDebtOn(false);
      setSvcId(null); setDurSel(null);
      setLeaving(false); setDragY(0);
      const d0 = new Date(); d0.setDate(d0.getDate() + Math.max(0, data.day ?? 0));
      setCalMonth(new Date(d0.getFullYear(), d0.getMonth(), 1));
      // «Як минулого»: учень, послуга і тривалість з попереднього уроку — одразу останній крок
      const pr = data.preset;
      if (pr?.student) { setSelStudent(pr.student); setPhone(pr.student.phone || ""); }
      const prSvc = pr?.svcId ? (settings.services || []).find(x => x.id === pr.svcId && x.active) : null;
      if (prSvc) {
        setSvcId(prSvc.id);
        if (pr.durMin && pr.durMin !== prSvc.duration) setDurSel(pr.durMin);
      } else if (pr?.durMin) setDurSel(pr.durMin);
      setSkipDT(!pr && !data.full && data.startMin != null && inHours);
      setStep(pr?.student ? (prSvc ? 4 : 3) : 0);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[!!data]);

  const sortedStudents = useMemo(() => {
    const lastBooked = {};
    bookings.forEach(b => {
      if (b.userId && b.createdAt && (!lastBooked[b.userId] || b.createdAt > lastBooked[b.userId]))
        lastBooked[b.userId] = b.createdAt;
    });
    return [...students].sort((a, b) => {
      const la = lastBooked[a.id] || 0;
      const lb = lastBooked[b.id] || 0;
      if (la || lb) return lb - la;
      return a.name.localeCompare(b.name, "uk");
    });
  }, [students, bookings]);

  if(!data && !closing) return null;

  const ymd = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  const offStr = (off) => { const t = new Date(today0); t.setDate(t.getDate() + (off || 0)); return ymd(t); };

  const isNewStudent = selStudent?.id === "new";
  // Дубль: новий учень з номером, що вже є серед учнів (останні 9 цифр)
  const last9 = p => (p || "").replace(/\D/g, "").slice(-9);
  const dupeKey = isNewStudent ? last9(newPhone) : "";
  const dupeStudent = dupeKey.length === 9 ? students.find(x => last9(x.phone) === dupeKey) : null;
  const dupeBanner = dupeStudent && (
    <div data-testid="nb-dupe" style={{display:"flex",alignItems:"center",gap:10,padding:"10px 13px",borderRadius:RAD.md,background:`${GOLD}14`,border:`1px solid ${GOLD}40`}}>
      <div style={{flex:1,minWidth:0,fontSize:12,color:TEXT}}>⚠️ Учень з цим номером уже є: <b>{dupeStudent.name}</b></div>
      <button onClick={()=>{ setSelStudent(dupeStudent); setPhone(dupeStudent.phone); setNewName(""); setNewPhone(""); }}
        style={{flexShrink:0,padding:"7px 12px",borderRadius:RAD.sm,border:"none",cursor:"pointer",fontFamily:"inherit",fontSize:12,fontWeight:800,background:`linear-gradient(165deg,${GOLD},#e6a800)`,color:"#1a1200"}}>Обрати</button>
    </div>
  );
  const selSvc    = activeServices.find(s=>s.id===svcId) ?? null;
  const finalName = isNewStudent ? newName.trim() : selStudent ? selStudent.name : search.trim();
  const finalPhone= isNewStudent ? newPhone.trim() : phone || (selStudent?.phone ?? "");
  const dur = durSel ?? (selSvc?.duration ?? 60);
  const nbDateStr = offStr(dateOffset);
  // Ціна уроку: тариф на цю дату, надбавка чи фіксована ціна слота, знижка або індивідуальна ціна учня
  const money = selSvc ? newLessonPrice({ perHour: effectivePrice(selSvc, nbDateStr) * 60 / (Number(selSvc.duration) || 60), startMin: timeVal ?? 0, durMin: Math.max(0, dur),
    slots: timeVal != null ? (blockedSlots || {})[nbDateStr] : null, rate: isNewStudent ? null : rates[selStudent?.id] }) : null;
  const nbPrice = money?.price ?? 0;

  const isClosed = (ds) => isClosedDay(settings, ds);
  // Робочі години ДАНОЇ дати: override → розклад дня → глобальні
  const dayWin = (ds) => dayWindow(settings, ds);
  // Активні записи + вручну заблоковані адміном слоти (timeslots/…/adminBlocked) по датах
  const byDate = buildBusyByDate(bookings, blockedSlots, x => offStr(x.day));
  // Кінець робочого дня обраної дати (у вихідний, де запис дозволено з попередженням, — глобальний)
  const weMin = dayEndMin(settings, nbDateStr);
  // Відкрили саме з цього (закритого вручну) слота — отже, запис туди свідомий
  const own = (ds, s) => data?.startMin === s && !data?.full && ds === offStr(Math.max(0, data?.day ?? 0));
  const overlaps = (ds, s, d) => overlapsBusy(own(ds, s) ? { [ds]: (byDate[ds] || []).filter(x => !x.blocked) } : byDate, ds, s, d);
  // Час поза графіком цього дня обрано свідомо — тоді межа загальна, а не кінець цього дня
  const offHours = timeVal != null && (timeVal >= weMin || timeVal < dayWin(nbDateStr).st);
  const endLimit = offHours ? Math.round(settings.workEnd * 60) : weMin;
  const durOutside = !!selSvc && timeVal != null && timeVal + dur > endLimit;
  const durBusy = !!selSvc && timeVal != null && overlaps(nbDateStr, timeVal, dur);
  const readyToConfirm = finalName.length > 1 && !!selSvc && timeVal != null && !durOutside && !durBusy;
  // Повний номер: для України рівно 12 цифр з кодом, для інших країн — щонайменше 9
  const phoneFull = (p) => { const d = (p || "").replace(/\D/g, ""); return d.startsWith("380") ? d.length === 12 : d.length >= 9; };
  const storedPhone = isNewStudent ? "" : selStudent?.phone || "";
  const canConfirm  = readyToConfirm && (storedPhone ? !!finalPhone : phoneFull(finalPhone));

  const realToday = ymd(new Date());
  const nowM = (() => { const n = new Date(); return n.getHours()*60 + n.getMinutes(); })();
  const slotState = (ds, m, isToday) => (isToday && m < nowM) ? "past"
    : (byDate[ds] || []).some(x => m >= x.startMin && m < x.startMin + x.durMin) ? "busy" : "free";
  const lunchOn = settings.lunchEnabled ?? true;
  const lS = (settings.lunchStart ?? 12) * 60, lE = (settings.lunchEnd ?? 13) * 60;
  // Чи є на дату вільне вікно під найкоротшу послугу (години ЦЬОГО дня, обід, записи, закриті слоти, поточний час)
  const minSvcDur = activeServices.length ? Math.min(...activeServices.map(x => x.duration || 60)) : 60;
  const dayHasFree = (ds, isToday) => dayHasFreeWindow({ settings, byDate, ds, minDur: minSvcDur, step: timeStep, isToday, nowMin: nowM });
  const fits = (d) => timeVal != null && timeVal + d <= endLimit && !overlaps(nbDateStr, timeVal, d);
  const selDate = new Date(today0); selDate.setDate(selDate.getDate() + dateOffset);
  const dayLbl = `${_DLABELS[(selDate.getDay()+6)%7]}, ${selDate.getDate()} ${_MLABELS[selDate.getMonth()]}`;
  const MONTHS = ["Січень","Лютий","Березень","Квітень","Травень","Червень","Липень","Серпень","Вересень","Жовтень","Листопад","Грудень"];

  const q        = search.toLowerCase().trim();
  // Цифри шукаємо в телефоні без пробілів/дужок; спершу ті, чий номер закінчується на ці цифри
  const qDigits = /^[\d\s+()-]+$/.test(q) ? q.replace(/\D/g, "") : "";
  const filtered = !q ? sortedStudents : qDigits
    ? sortedStudents.filter(s => s.phone.replace(/\D/g, "").includes(qDigits))
        .sort((a, b) => b.phone.replace(/\D/g, "").endsWith(qDigits) - a.phone.replace(/\D/g, "").endsWith(qDigits))
    : sortedStudents.filter(s=>s.name.toLowerCase().includes(q)||s.phone.includes(q));

  const SL = ({children})=>(
    <div style={{fontSize:11,fontWeight:700,letterSpacing:1.2,color:TEXT_FAINT,
      textTransform:"uppercase",marginBottom:7}}>{children}</div>
  );

  const _close = () => setClosing(true);
  const debtTagOn = debtOn || Number(debtAmount) > 0;

  const handleConfirm = () => {
    if(!canConfirm) return;
    const tag = debtTagOn ? "debt" : newTag;
    onConfirm({
      id:`b-${Date.now()}`,
      day:dateOffset, date:nbDateStr, startMin:timeVal, durMin:dur,
      name:finalName, phone:finalPhone, serviceId:selSvc.id, serviceName:selSvc.name || "", money,
      type:selSvc.type||"private", status:"confirmed",
      hoursDone:0, categoryId:null, isVipOnly:false,
      userId: (!isNewStudent && selStudent?.id) ? selStudent.id : null,
      ...(note.trim() && { note:note.trim() }),
      ...(Number(debtAmount) > 0 && { debtAmount: Number(debtAmount) }),
      ...(tag && { tag, tagManual: true }),
    });
    _close();
  };

  // ── Голосовий запис ──
  // Застосувати розібрану команду до обраного учня: дата, час, послуга з останнього уроку
  const applyVoice = (st, intent, auto) => {
    setSelStudent(st); setPhone(st.phone || ""); setSearch(""); setVoiceMatches(null);
    let tVal = timeVal;
    if (intent.dayOffset != null) { const dOff = Math.max(0, intent.dayOffset); setDateOffset(dOff);
      const d = new Date(today0); d.setDate(d.getDate() + dOff); setCalMonth(new Date(d.getFullYear(), d.getMonth(), 1)); }
    if (intent.startMin != null) {
      const exact = timeItems.find(t => t.value === intent.startMin);
      tVal = exact ? exact.value : null; // такого часу в сітці немає — питаємо, а не підставляємо сусідній
      setTimeVal(tVal);
    }
    const last = bookings
      .filter(x => x.userId === st.id && x.status !== "cancelled" && x.type !== "vip-slot" && x.startMin != null && activeServices.some(sv => sv.id === x.serviceId))
      .sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.createdAt || 0) - (a.createdAt || 0))[0];
    const lsv = last ? activeServices.find(x => x.id === last.serviceId) : null;
    if (lsv) { setSvcId(lsv.id); setDurSel(last.durMin && last.durMin !== lsv.duration ? last.durMin : null); }
    const target = intent.dayOffset == null ? 1 : tVal == null ? 2 : !lsv ? 3 : 4;
    voiceAutoRef.current = !!auto && target === 4;
    setSkipDT(false);
    go(target);
    if (target !== 4) setVoiceMsg(target === 1 ? "Не почув дату — оберіть її" : target === 2 ? (intent.startMin != null ? `${fmtTime(intent.startMin)} немає в робочому дні — оберіть час` : "Не почув час — оберіть його") : "Оберіть послугу");
  };
  onVoiceTextRef.current = (text) => {
    const intent = parseVoiceBooking(text, new Date(), (settings.workStart ?? 9) * 60);
    const matches = matchStudents(intent.nameTokens, students);
    // Без питань записуємо лише коли збіглось кожне назване слово імені й час ще не минув
    const past = intent.dayOffset === 0 && intent.startMin != null && intent.startMin < nowM;
    setVoiceIntent({ ...intent, heard: text });
    if (matches.length === 1) {
      const sure = isFullMatch(intent.nameTokens, matches[0]) && !past;
      setVoiceMsg(sure ? "" : past ? "Цей час сьогодні вже минув — перевірте" : `Почув «${text}» — перевірте, чи це той учень`);
      applyVoice(matches[0], intent, sure && !!settings.voiceAutoBook); return;
    }
    if (matches.length > 1) { setVoiceMatches(matches); setVoiceMsg(`Знайшов кількох: оберіть, кого записати («${text}»)`); return; }
    setVoiceMatches(null);
    setSearch(intent.nameTokens.join(" "));
    setVoiceMsg(`Не знайшов учня за командою «${text}»`);
  };
  // Автоматичний запис: щойно майстер дійшов до останнього кроку і все сходиться — створюємо урок.
  // Час зайнятий / поза робочими годинами — лишаємо картку й пояснюємо. Викликається з useEffect вище.
  voiceTickRef.current = () => {
    if (!voiceAutoRef.current || step !== 4 || leaving) return;
    voiceAutoRef.current = false;
    if (canConfirm) handleConfirm();
    else setVoiceMsg(durBusy ? "Цей час зайнятий — оберіть інший" : durOutside ? "Урок виходить за робочі години" : !finalPhone ? "У учня немає телефону — перевірте дані" : "Перевірте дані й натисніть «Створити»");
  };

  // ── Майстер у 5 кроків: окремі вікна з пружинною анімацією ──
  const STEPS = [
    { k:"cl",  t:"Учень",           ic:"👤" },
    { k:"d",   t:"Дата",            ic:"📅" },
    { k:"t",   t:"Час початку",     ic:"🕐" },
    { k:"svc", t:"Послуга",         ic:"📋" },
    { k:"fin", t:"Мітки та деталі", ic:"🏷️" },
  ];
  const curStep = STEPS[Math.min(step, STEPS.length-1)];
  const go = (n) => { if (leaving || n === step) return; if (n === 4) setAskPhone(!phoneFull(finalPhone)); setLeaving(true); setTimeout(() => { setStep(n); setLeaving(false); }, 200); };
  // Відкрито зі слота: після учня одразу «Послуга», «Назад» з послуги — до учня
  const next = () => go(skipDT && step === 0 ? 3 : step + 1);
  const prev = () => go(skipDT && step === 3 ? 0 : step - 1);

  const GRID = (cols, gap = 8) => ({ display:"grid", gridTemplateColumns:`repeat(${cols},minmax(0,1fr))`, gap });
  const backBtn = <button data-testid="nb-back" onClick={prev} style={btnSecondary}><span>‹</span><span>Назад</span></button>;
  const nextBtn = (on) => <button data-testid="nb-next" disabled={!on} onClick={next} style={btnPrimary(on)}><span>Далі</span><span>›</span></button>;

  // Номер нового учня можна ввести й на останньому кроці, але недописаний далі не пускаємо
  const clientOk = isNewStudent ? newName.trim().length > 1 && (phoneFull(newPhone) || newPhone.replace(/\D/g, "").length <= 3) : !!selStudent;

  // «Повторити минулий запис»: остання послуга й час цього учня
  const lastB = (!isNewStudent && selStudent) ? bookings
    .filter(x => x.userId === selStudent.id && x.status !== "cancelled" && x.type !== "vip-slot" && x.startMin != null && activeServices.some(sv => sv.id === x.serviceId))
    .sort((a, b) => (b.date || "").localeCompare(a.date || "") || (b.createdAt || 0) - (a.createdAt || 0))[0] : null;
  const lastSvc = lastB ? activeServices.find(x => x.id === lastB.serviceId) : null;
  const repeatLast = () => {
    setSvcId(lastSvc.id); setDurSel(lastB.durMin && lastB.durMin !== lastSvc.duration ? lastB.durMin : null);
    if (!skipDT) {
      // найближчий такий самий день тижня (до 9 тижнів), де цей час вільний
      const wd = lastB.date ? new Date(lastB.date + "T12:00:00").getDay() : null;
      let found = null;
      for (let i = 0; i < 63 && found == null; i++) {
        const dt = new Date(today0); dt.setDate(dt.getDate() + i);
        if (wd != null && dt.getDay() !== wd) continue;
        const ds = ymd(dt), dm = lastB.durMin || lastSvc.duration;
        if (!isClosed(ds) && slotState(ds, lastB.startMin, i === 0) === "free" && !overlaps(ds, lastB.startMin, dm) && lastB.startMin + dm <= dayEndMin(settings, ds)) found = i;
      }
      if (found == null) { go(1); return; }
      const d = new Date(today0); d.setDate(d.getDate() + found);
      setDateOffset(found); setTimeVal(lastB.startMin); setCalMonth(new Date(d.getFullYear(), d.getMonth(), 1));
    }
    go(4);
  };
  const repeatCard = lastSvc && step === (skipDT ? 3 : 1) && (
    <button onClick={repeatLast} style={BTN({justifyContent:"flex-start",textAlign:"left",marginBottom:12,border:`1.5px solid ${SELC}66`,background:`${SELC}14`})}>
      <span style={{fontSize:20}}>🔁</span>
      <span style={{display:"flex",flexDirection:"column",minWidth:0}}>
        <span>Повторити минулий запис</span>
        <span style={{fontSize:12,color:TEXT_DIM,fontWeight:600,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
          {lastSvc.name} · {fmtTime(lastB.startMin)}{!skipDT && lastB.date && <> · {_DLABELS[(new Date(lastB.date + "T12:00:00").getDay() + 6) % 7]}</>}
        </span>
      </span>
    </button>
  );

  // Свайп вниз по шапці — закрити
  const swipe = {
    onTouchStart: e => { dragRef.current = e.touches[0].clientY; },
    onTouchMove: e => { if (dragRef.current != null) setDragY(Math.max(0, e.touches[0].clientY - dragRef.current)); },
    onTouchEnd: () => { dragRef.current = null; if (dragY > 90) _close(); else setDragY(0); },
  };

  const body = () => {
    if (curStep.k === "cl") {
      if (isNewStudent) return (
        <div style={{display:"flex",flexDirection:"column",gap:8}}>
          <SL>Новий учень</SL>
          <input type="text" placeholder="Ім'я та прізвище" value={newName} onChange={e=>setNewName(e.target.value)} style={INP}/>
          <PhoneField placeholder="+380..." value={newPhone} onChange={setNewPhone} inputStyle={INP}/>
          {dupeBanner}
        </div>
      );
      return (
        <>
          <div style={{display:"flex",alignItems:"center",gap:8,padding:"10px 13px",borderRadius:RAD.md,background:SURFACE_LO,border:`1.5px solid ${BORDER}`,boxShadow:SHADOW_IN}}>
            <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke={TEXT_FAINT} strokeWidth="2.5" strokeLinecap="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>
            <input ref={searchRef} type="text" inputMode={numPad ? "tel" : "text"}
              placeholder={numPad ? "Останні цифри телефону" : "Пошук за ім'ям або телефоном"} value={search} onChange={e=>setSearch(e.target.value)}
              style={{flex:1,minWidth:0,background:"none",border:"none",outline:"none",color:TEXT,fontSize:14,fontWeight:600,fontFamily:"inherit"}}/>
            {search && <button aria-label="Очистити пошук" onClick={()=>setSearch("")}
              style={{background:"none",border:"none",cursor:"pointer",color:TEXT_FAINT,fontSize:18,padding:0,lineHeight:1}}>×</button>}
            {voice.supported && (
              <button data-testid="nb-voice" aria-label={voice.listening ? "Зупинити" : "Записати голосом"} onClick={voice.toggle}
                style={{flexShrink:0,width:32,height:28,borderRadius:RAD.sm,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",
                  border:`1px solid ${voice.listening ? "#ef4444" : BORDER}`,background:voice.listening ? "rgba(239,68,68,0.18)" : "transparent",color:voice.listening ? "#ef4444" : TEXT_DIM}}>
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><line x1="12" y1="18" x2="12" y2="21"/>
                </svg>
              </button>
            )}
            {/* Перемикач клавіатури: цифри ↔ літери */}
            <button aria-label={numPad ? "Літерна клавіатура" : "Цифрова клавіатура"} onClick={()=>{
              setNumPad(v=>!v); setSearch("");
              const el = searchRef.current; if (el) { el.blur(); setTimeout(()=>el.focus(), 30); }
            }} style={{flexShrink:0,minWidth:36,height:28,borderRadius:RAD.sm,cursor:"pointer",fontFamily:"inherit",
              border:`1px solid ${numPad ? OKC : BORDER}`,background:numPad ? `${OKC}22` : "transparent",
              color:numPad ? OKC : TEXT_DIM,fontSize:12,fontWeight:800}}>{numPad ? "АБВ" : "123"}</button>
          </div>
          {(voice.listening || voiceMsg || voice.error) && (
            <div data-testid="nb-voice-msg" style={{fontSize:12,marginTop:8,color:voice.listening ? TEXT : (voice.error ? "#f87171" : TEXT_DIM),lineHeight:1.4}}>
              {voice.listening ? "Слухаю… Скажіть, наприклад: «Іра, завтра о десятій»" : (voice.error || voiceMsg)}
            </div>
          )}
          <div style={{...GRID(1,6),marginTop:10}}>
            <button onClick={()=>{setSelStudent({id:"new",name:"",phone:""});setNewName(q.length>1&&!qDigits?search.trim():"");setNewPhone(qDigits.length>=9?search.trim():"");setSearch("");}}
              style={BTN({color:OKC,border:`1.5px solid ${OKC}55`,background:`${OKC}14`})}>
              <span style={{fontSize:18,lineHeight:1}}>+</span><span>{q.length>1 && !qDigits ? `Додати «${search.trim()}»` : "Новий учень"}</span>
            </button>
            {(voiceMatches || filtered).map(s => {
              const on = selStudent?.id === s.id;
              return (
                <button key={s.id} data-testid={`nb-student-${s.id}`} onClick={()=>{
                  // Вибір з кількох за голосовою командою — дату й час беремо з команди, але без автозапису
                  if (voiceMatches && voiceIntent) { applyVoice(s, voiceIntent, false); return; }
                  setSelStudent(s);setPhone(s.phone);setSearch("");next();}}
                  style={BTN({justifyContent:"space-between",textAlign:"left",...(on && {border:`1.5px solid ${SELC}`,background:`${SELC}1f`})})}>
                  <span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{s.name}</span>
                  <span style={{fontSize:12,color:TEXT_FAINT,fontWeight:600,whiteSpace:"nowrap"}}>{s.phone}</span>
                </button>
              );
            })}
            {q && !filtered.length && <div style={{padding:10,fontSize:12,color:TEXT_FAINT,textAlign:"center"}}>Не знайдено</div>}
          </div>
        </>
      );
    }
    if (curStep.k === "d") {
      const y = calMonth.getFullYear(), mo = calMonth.getMonth();
      const first = (new Date(y, mo, 1).getDay() + 6) % 7, nd = new Date(y, mo + 1, 0).getDate();
      const canPrev = y > today0.getFullYear() || (y === today0.getFullYear() && mo > today0.getMonth());
      const cells = [];
      for (let i = 0; i < first; i++) cells.push(<div key={"e"+i}/>);
      for (let d = 1; d <= nd; d++) {
        const dt = new Date(y, mo, d), ds = ymd(dt), past = ds < realToday, isToday = ds === realToday;
        const sel = ds === nbDateStr, closed = isClosed(ds);
        const free = !past && !closed && dayHasFree(ds, isToday);
        const wk = (dt.getDay() + 6) % 7 >= 5;
        cells.push(
          <button key={ds} data-testid={`nb-day-${ds}`} disabled={past} onClick={()=>{
            setDateOffset(Math.round((dt - today0) / 864e5));
            if (timeVal != null && slotState(ds, timeVal, isToday) !== "free") setTimeVal(null);
            next();
          }} style={BTN({minHeight:42,padding:0,flexDirection:"column",gap:3,fontSize:14,fontWeight:800,
            opacity:past?0.22:closed?0.45:1,cursor:past?"default":"pointer",
            color:sel?SEL_TX("#1a1200"):wk?ACCENT:TEXT,
            ...(sel && {background:SEL_BG(`linear-gradient(165deg,${GOLD},#e6a800)`),border:`1.5px solid ${SELC}`,boxShadow:`0 4px 12px ${SELC}55`}),
            ...(isToday && !sel && {border:`1.5px solid ${SELC}`})})}>
            <span>{d}</span>
            <span style={{width:4,height:4,borderRadius:"50%",background:past?"transparent":sel?SEL_TX("#1a1200"):closed?TEXT_FAINT:free?GREEN:RED}}/>
          </button>
        );
      }
      return (
        <>
          <div style={{display:"grid",gridTemplateColumns:"46px 1fr 46px",gap:8,alignItems:"center",marginBottom:10}}>
            <button aria-label="Попередній місяць" disabled={!canPrev} onClick={()=>setCalMonth(new Date(y,mo-1,1))} style={BTN({padding:0,fontSize:20,opacity:canPrev?1:0.3})}>‹</button>
            <div style={{textAlign:"center",fontSize:15,fontWeight:800,color:TEXT}}>{`${MONTHS[mo]} ${y}`}</div>
            <button aria-label="Наступний місяць" onClick={()=>setCalMonth(new Date(y,mo+1,1))} style={BTN({padding:0,fontSize:20})}>›</button>
          </div>
          <div style={GRID(7,5)}>
            {_DLABELS.map((l,i)=><div key={l} style={{textAlign:"center",fontSize:11,fontWeight:700,color:i>=5?ACCENT:TEXT_FAINT,paddingBottom:2}}>{l}</div>)}
            {cells}
          </div>
          <div style={{display:"flex",justifyContent:"center",flexWrap:"wrap",gap:"4px 14px",marginTop:10,fontSize:11,color:TEXT_FAINT}}>
            <span style={{display:"inline-flex",alignItems:"center",gap:5}}><span style={{width:6,height:6,borderRadius:"50%",background:GREEN}}/><span>є вільний час</span></span>
            <span style={{display:"inline-flex",alignItems:"center",gap:5}}><span style={{width:6,height:6,borderRadius:"50%",background:RED}}/><span>все зайнято</span></span>
            <span style={{display:"inline-flex",alignItems:"center",gap:5}}><span style={{width:6,height:6,borderRadius:"50%",background:TEXT_FAINT}}/><span>вихідний</span></span>
          </div>
        </>
      );
    }
    if (curStep.k === "t") {
      const isToday = nbDateStr === realToday;
      // Скільки хвилин вільно від цього часу до наступного запису (або кінця дня)
      const dayB = byDate[nbDateStr] || [];
      const gapOf = (m) => Math.max(0, Math.min(weMin, ...dayB.filter(x => x.startMin >= m).map(x => x.startMin)) - m);
      const fmtGap = (g) => g >= 60 ? `${Math.floor(g/60)} год${g%60 ? ` ${g%60}` : ""}` : `${g} хв`;
      // Час поза робочими годинами цього дня лишається доступним, але позначений і не рахується як «вільно»
      const win = dayWin(nbDateStr), dayOff = isClosed(nbDateStr);
      // Обраний час поза сіткою (напр. слот 09:15 при кроці 30) — теж у списку
      const items = timeVal != null && !timeItems.some(t => t.value === timeVal) ? [...timeItems, { label: fmtTime(timeVal), value: timeVal }].sort((a, b) => a.value - b.value) : timeItems;
      const st = items.map(t => ({ ...t, s: slotState(nbDateStr, t.value, isToday), gap: gapOf(t.value),
        off: !dayOff && (t.value < win.st || t.value >= win.en) }));
      const freeCnt = st.filter(t => t.s === "free" && !t.off).length;
      return (
        <>
          <SL>{`${dayLbl} · вільно ${freeCnt}`}</SL>
          {dayOff && <div style={{fontSize:12,color:ACCENT,marginBottom:8}}>Цей день у розкладі вихідний</div>}
          <div style={GRID(4,6)}>
            {st.filter(t => t.s !== "past").map(t => {
              const busy = t.s === "busy", on = t.value === timeVal && !busy;
              const lunch = lunchOn && t.value >= lS && t.value < lE;
              return (
                <button key={t.value} data-testid={`nb-time-${fmtTime(t.value)}`} disabled={busy} onClick={()=>{setTimeVal(t.value);next();}} style={BTN({
                  minHeight:48,padding:0,fontSize:15,fontWeight:800,flexDirection:"column",gap:1,
                  ...(busy && {opacity:0.3,textDecoration:"line-through",cursor:"default",boxShadow:"none"}),
                  ...(t.off && !busy && !on && {opacity:0.5}),
                  ...(lunch && !on && {background:`repeating-linear-gradient(45deg,${ink(0.03)},${ink(0.03)} 6px,${ink(0.08)} 6px,${ink(0.08)} 12px)`,color:TEXT_DIM,boxShadow:"none"}),
                  ...(on && {background:SEL_BG(`linear-gradient(160deg,${BLUE},#3b7ae8)`),border:`1.5px solid ${TIMEC}`,color:SEL_TX("#fff"),boxShadow:`0 0 14px ${TIMEC}77`})})}>
                  <span>{t.label}</span>
                  {!busy && t.off && <span style={{fontSize:9,fontWeight:700,opacity:0.8,maxWidth:"100%",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>поза графіком</span>}
                  {!busy && !t.off && t.gap < 600 && <span style={{fontSize:10,fontWeight:700,opacity:on?0.9:0.6}}>{fmtGap(t.gap)}</span>}
                </button>
              );
            })}
          </div>
          {!freeCnt && <div style={{fontSize:12,color:TEXT_FAINT,textAlign:"center",marginTop:10}}>Вільного часу немає — оберіть іншу дату</div>}
        </>
      );
    }
    if (curStep.k === "svc") return (
      <div style={GRID(1,6)}>
        {activeServices.map(s => {
          const on = s.id === svcId, c = colorOf(s.colorId || (s.type==="school"?"green":"yellow")), ok = fits(s.duration);
          return (
            <button key={s.id} data-testid={`nb-svc-${s.id}`} onClick={()=>{ setSvcId(s.id); setDurSel(null); next(); }}
              style={BTN({justifyContent:"space-between",textAlign:"left",
                ...(on && {background:`${c}1a`,border:`1.5px solid ${c}`,boxShadow:`0 4px 14px ${c}2a`})})}>
              <span style={{width:9,height:9,borderRadius:"50%",background:c,flexShrink:0}}/>
              <span style={{display:"flex",flexDirection:"column",minWidth:0,flex:1}}>
                <span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{s.name}</span>
                {!ok && <span style={{fontSize:11,color:RED,fontWeight:600}}>Не вміщається в цей час</span>}
              </span>
              <span style={{fontSize:12,fontWeight:700,color:on?c:TEXT_FAINT,whiteSpace:"nowrap"}}>{effectivePrice(s, nbDateStr)}₴ · {s.duration} хв</span>
            </button>
          );
        })}
        {!activeServices.length && <div style={{fontSize:12,color:TEXT_FAINT,textAlign:"center"}}>Немає активних послуг</div>}
      </div>
    );
    // Мітки та деталі
    const need = [];
    if (finalName.length <= 1) need.push("учня");
    if (timeVal == null) need.push("час");
    if (!selSvc) need.push("послугу");
    const noPhone = !need.length && !canConfirm && !durOutside && !durBusy;
    const msg = need.length ? `Оберіть ${need.join(", ")}, щоб створити запис`
      : durOutside ? "Запис виходить за робочий час — оберіть раніший час або коротшу послугу"
      : durBusy ? "Цей час зайнятий або заблокований — оберіть інший" : noPhone ? "Введіть номер учня повністю" : null;
    const tl = TAG_PRESETS.filter(t => t.id !== "first");
    return (
      <div style={{display:"flex",flexDirection:"column",gap:12}}>
        <div>
          <SL>Мітки</SL>
          <div style={GRID(2)}>
            {tl.map((tp, ti) => {
              const isDebt = tp.id === "debt";
              const on = isDebt ? debtTagOn : newTag === tp.id;
              return (
                <button key={tp.id} type="button" onClick={()=>{
                  if (isDebt) { if (debtTagOn) { setDebtOn(false); setDebtAmount(""); } else { setDebtOn(true); setNewTag(null); } }
                  else { setNewTag(on ? null : tp.id); if (!on) { setDebtOn(false); setDebtAmount(""); } }
                }} style={BTN({
                  ...(ti === tl.length - 1 && tl.length % 2 === 1 && {gridColumn:"1 / -1"}),
                  ...(on && {border:`1.5px solid ${tp.color}`,background:`${tp.color}26`,boxShadow:`0 0 10px ${tp.color}55`})})}>
                  <span>{tp.icon}</span><span>{tp.label}</span>
                </button>
              );
            })}
          </div>
          {debtTagOn && (
            <input type="number" inputMode="decimal" min="0" autoFocus placeholder="Сума боргу, ₴"
              value={debtAmount} onChange={e=>setDebtAmount(e.target.value)} style={{...INP,marginTop:8}}/>
          )}
        </div>

        {selSvc && (
          <div>
            <SL>{"Тривалість, хв"}</SL>
            <DurPicker value={dur} onChange={v=>setDurSel(v)}/>
          </div>
        )}

        {!storedPhone && (askPhone || !phoneFull(finalPhone)) && finalName.length > 1 && (
          <div>
            <SL>Телефон учня</SL>
            <PhoneField data-testid="nb-phone" placeholder="+380..." value={isNewStudent ? newPhone : phone} onChange={isNewStudent ? setNewPhone : setPhone} inputStyle={INP}/>
            {dupeBanner && <div style={{marginTop:8}}>{dupeBanner}</div>}
          </div>
        )}

        <input type="text" placeholder="Примітка (необов'язково)" value={note} onChange={e=>setNote(e.target.value)} style={INP}/>

        {selSvc && (
          <div style={{display:"flex",alignItems:"center",gap:10,padding:"10px 13px",borderRadius:RAD.md,background:`${GOLD}14`,border:`1px solid ${GOLD}30`}}>
            <span style={{fontSize:15}}>💰</span>
            <div style={{fontSize:15,fontWeight:800,color:GOLD}}>{nbPrice}₴</div>
            <div style={{fontSize:12,color:TEXT_DIM}}>· {dur} хв</div>
            {timeVal!=null && <div style={{marginLeft:"auto",fontSize:12,color:TEXT_DIM}}>{`${fmtTime(timeVal)} → ${fmtTime(timeVal + dur)}`}</div>}
          </div>
        )}

        {msg && <div style={{fontSize:12,color:need.length ? TEXT_FAINT : ACCENT,textAlign:"center"}}>{msg}</div>}
      </div>
    );
  };

  const footer = () => {
    if (curStep.k === "cl" && isNewStudent) return <>
      <button onClick={()=>{setSelStudent(null);setNewName("");setNewPhone("");}} style={btnSecondary}><span>‹</span><span>До списку</span></button>
      {nextBtn(clientOk)}
    </>;
    if (curStep.k === "cl") return <>
      <button onClick={_close} style={btnSecondary}>Скасувати</button>
      {nextBtn(clientOk)}
    </>;
    if (curStep.k === "fin") return <>
      {backBtn}
      <button data-testid="nb-confirm" disabled={!canConfirm} onClick={handleConfirm} style={btnPrimary(canConfirm)}><span>Створити</span><span>✓</span></button>
    </>;
    return <>{backBtn}{nextBtn(curStep.k==="d" || (curStep.k==="t" ? timeVal!=null : !!selSvc))}</>;
  };

  // Чіпси з уже обраним — тап повертає на крок
  const chips = [
    [0, finalName.length > 1 ? finalName.split(" ").slice(0,2).join(" ") : null],
    [1, dayLbl],
    [2, timeVal != null ? fmtTime(timeVal) : null],
    [3, selSvc?.name],
  ].filter(([i, v]) => i < step && v);

  const cardAnim = closing || leaving ? `_nb-out 0.2s ease-in forwards` : `_nb-pop 0.55s cubic-bezier(0.34,1.56,0.64,1) both`;

  return (
    <>
      <style>{`
        @keyframes _nb-pop{0%{transform:scale(.5);opacity:0}60%{transform:scale(1.04);opacity:1}80%{transform:scale(.98)}100%{transform:scale(1)}}
        @keyframes _nb-out{to{transform:scale(.7);opacity:0}}
        @keyframes _nb-bg-in{from{opacity:0}to{opacity:1}}
        @keyframes _nb-bg-out{from{opacity:1}to{opacity:0}}
        ._nb-card button:not(:disabled):active{transform:scale(.96)}
      `}</style>
      <div onClick={closing ? undefined : _close} style={{
        position:"fixed",inset:0,zIndex:200,
        background:shade(0.55),
        display:"flex",alignItems:"center",justifyContent:"center",
        backdropFilter:"blur(8px)",
        animation: closing ? `_nb-bg-out 0.26s ease-in forwards` : `_nb-bg-in 0.2s ease-out`,
      }}>
        <div onClick={e=>e.stopPropagation()} style={{width:"calc(100% - 24px)",maxWidth:440,display:"flex",justifyContent:"center",
          transform:`translateY(${dragY}px)`,transition:dragRef.current != null ? "none" : "transform .25s cubic-bezier(0.34,1.56,0.64,1)"}}>
        <div key={step} className="_nb-card"
          onAnimationEnd={closing ? (e)=>{ if (e.target !== e.currentTarget) return; setClosing(false); onClose(); } : undefined}
          style={{
            position:"relative",
            width:"100%",...card,
            maxHeight:"88vh",display:"flex",flexDirection:"column",overflow:"hidden",
            pointerEvents: closing || leaving ? "none" : undefined,
            animation: cardAnim,
          }}>
          {/* ✕ і шапка з кроками */}
          <WizardHeader steps={STEPS} step={step} onClose={_close} swipe={swipe}/>

          {chips.length > 0 && (
            <div style={{display:"flex",flexWrap:"wrap",gap:6,justifyContent:"center",padding:"10px 14px 0",flexShrink:0}}>
              {chips.map(([i,v]) => (
                <button key={i} data-testid={`nb-chip-${i}`} onClick={()=>go(i)} style={{...chip,background:SURFACE,boxShadow:SHADOW_OUT}}>{v}</button>
              ))}
            </div>
          )}

          <div style={{flex:1,minHeight:0,overflowY:"auto",WebkitOverflowScrolling:"touch",scrollbarWidth:"none",padding:"14px 14px 4px"}}>
            {repeatCard}
            {/* Підказка голосового запису на наступних кроках (на кроці «Учень» — під пошуком) */}
            {curStep.k !== "cl" && voiceMsg && (
              <div data-testid="nb-voice-note" style={{fontSize:12,color:TEXT_DIM,marginBottom:10,lineHeight:1.4}}>🎙 {voiceMsg}</div>
            )}
            {body()}
          </div>

          <div style={{...GRID(2),padding:"12px 14px 14px",flexShrink:0}}>
            {footer()}
          </div>
        </div>
        </div>
      </div>
    </>
  );
}

// ═══════════════════════════════════════════════════════════════
// NUM INPUT — локальний стан, не скаче при наборі
// ═══════════════════════════════════════════════════════════════
function NumInput({ value, onChange, min, max, suffix }) {
  const { BG_DEEP, SURF_LO, TEXT, DIM, SI , GLOW, SHADE, INK } = useContext(ThemeContext);
  const glow=a=>`rgba(${GLOW},${a})`,shade=a=>`rgba(${SHADE},${a})`,ink=a=>`rgba(${INK},${a})`;
  const SURFACE_LO = SURF_LO, TEXT_DIM = DIM, SHADOW_IN = SI;
  const [draft, setDraft] = useState(String(value));
  useEffect(() => { setDraft(String(value)); }, [value]);
  const commit = (raw) => {
    const n = parseInt(raw ?? draft, 10);
    if (!isNaN(n) && n >= (min ?? -Infinity) && n <= (max ?? Infinity)) onChange(n);
    else setDraft(String(value));
  };
  return (
    <div style={{
      display:"flex", alignItems:"center", gap:6,
      padding:"6px 12px", borderRadius:RAD.sm,
      background:`linear-gradient(135deg,${BG_DEEP},${SURFACE_LO})`,
      boxShadow:SHADOW_IN
    }}>
      <input
        type="number" inputMode="numeric"
        value={draft} min={min} max={max}
        onChange={e => setDraft(e.target.value)}
        onBlur={() => commit()}
        onKeyDown={e => { if (e.key === "Enter") { commit(); e.target.blur(); } }}
        style={{
          width:50, background:"transparent", border:"none", outline:"none",
          color:TEXT, fontSize:14, fontWeight:800, textAlign:"center"
        }}
      />
      {suffix && <span style={{fontSize:11, color:TEXT_DIM, fontWeight:700}}>{suffix}</span>}
    </div>
  );
}


export { BroadcastModal, _fmtHM, DayNotesModal, CreateSlotSheet, effectivePrice, computeBookingPrice, DurPicker, BookingModal, DrumRoll, PersonalEventModal, NewBookingModal, NumInput };
