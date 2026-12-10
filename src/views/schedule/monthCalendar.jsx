import { RAD } from "../../radius.js";
// Винесено з id4drive-admin-v5.jsx без змін логіки.
import { useState, useRef, useEffect, useMemo, useContext } from "react";
import { createPortal } from "react-dom";
import { ThemeContext } from "../../theme.js";
import { useFX } from "../../ui";
import { fmtTime } from "./common.jsx";

// ═══════════════════════════════════════════════════════════════
// MONTH CALENDAR SHEET — bottom-sheet monthly overview, tap a day to jump
// ═══════════════════════════════════════════════════════════════
function MonthCalendarSheet({ bookings, onClose, onPickDate }) {
  const { BG, BG_DEEP, SURF_HI, TEXT, DIM, FAINT, GOLD, GREEN, BLUE, RED, FOG } = useContext(ThemeContext);
  const { glow, shade, ink } = useFX();
  const isLight = !FOG && BG_DEEP !== "#161719";
  const [closing, setClosing] = useState(false);
  const today0 = useRef((() => { const d = new Date(); d.setHours(12,0,0,0); return d; })()).current;
  const [viewY, setViewY] = useState(today0.getFullYear());
  const [viewM, setViewM] = useState(today0.getMonth());
  const [slideDir, setSlideDir] = useState(0);

  // Закриття покладається на onAnimationEnd — якщо CSS-подія з якоїсь
  // причини не спрацює (напр. вимкнена анімація у WebView), напівпрозорий
  // оверлей (zIndex 200, на весь екран) лишиться "приклеєним" і глушитиме
  // тапи по всій сторінці, включно з кнопкою відкриття цієї ж модалки.
  // Форсуємо закриття через таймер незалежно від animationend.
  const closeTimerRef = useRef(null);
  useEffect(() => () => clearTimeout(closeTimerRef.current), []);
  const close = () => {
    setClosing(true);
    clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(onClose, 320);
  };

  // Мапа день → сумарні хвилини уроків (не кількість записів — щоб два
  // двогодинні уроки рахувались як 4 год, а не як "2").
  const counts = useMemo(() => {
    const map = {};
    for (const b of bookings) {
      if (b.type === "block" || b.type === "vip-slot" || b.type === "personal") continue;
      const d = new Date(today0); d.setDate(d.getDate() + b.day);
      if (d.getFullYear() === viewY && d.getMonth() === viewM) {
        map[d.getDate()] = (map[d.getDate()] || 0) + (b.durMin || 60);
      }
    }
    return map;
  }, [bookings, viewY, viewM, today0]);

  const firstDow = (new Date(viewY, viewM, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(viewY, viewM + 1, 0).getDate();
  const monthLabel = new Date(viewY, viewM, 1).toLocaleDateString("uk-UA", { month: "long", year: "numeric" }).replace(/\s*р\.?$/i, "");
  const isCurMonth = viewY === today0.getFullYear() && viewM === today0.getMonth();

  const touchRef = useRef({ x: 0, y: 0 });
  const onTouchStart = (e) => { const t = e.touches[0]; touchRef.current = { x: t.clientX, y: t.clientY }; };
  const onTouchEnd = (e) => {
    const t = e.changedTouches[0];
    const dx = t.clientX - touchRef.current.x;
    const dy = t.clientY - touchRef.current.y;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) goMonth(dx < 0 ? 1 : -1);
  };

  const tierColor = (n) => {
    if (n <= 3) return RED;
    if (n <= 6) return GOLD;
    return GREEN;
  };

  const goMonth = (delta) => {
    let m = viewM + delta, y = viewY;
    if (m < 0) { m = 11; y--; } else if (m > 11) { m = 0; y++; }
    setSlideDir(delta);
    setViewM(m); setViewY(y);
  };

  const pick = (day) => {
    const dateStr = `${viewY}-${String(viewM + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    onPickDate(dateStr);
    close();
  };

  const [heldDay, setHeldDay] = useState(null);
  const [heldClosing, setHeldClosing] = useState(false);
  const holdTimerRef = useRef(null);
  const heldRef = useRef(false);

  const getDayBookings = (d) => bookings
    .filter(b => {
      if (b.type === "block" || b.type === "vip-slot" || b.type === "personal") return false;
      const dt = new Date(today0); dt.setDate(dt.getDate() + b.day);
      return dt.getFullYear() === viewY && dt.getMonth() === viewM && dt.getDate() === d;
    })
    .sort((a, b) => (a.startMin || 0) - (b.startMin || 0));

  const startHold = (d) => {
    clearTimeout(holdTimerRef.current);
    heldRef.current = false;
    holdTimerRef.current = setTimeout(() => {
      heldRef.current = true;
      setHeldDay(d);
    }, 400);
  };
  const endHold = () => {
    clearTimeout(holdTimerRef.current);
    if (heldRef.current) {
      setHeldClosing(true);
      setTimeout(() => { setHeldDay(null); setHeldClosing(false); heldRef.current = false; }, 180);
    }
  };

  const cells = [];
  for (let i = 0; i < firstDow; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  // Портал у document.body — шторка не повинна залежати від того, чи
  // якийсь предок (сторінка, вкладка, обгортка) має transform/filter/
  // will-change: будь-який з них перетворює predka на containing block
  // для position:fixed, і шторка тоді "прилипає" до скрол-контейнера
  // замість вікна (двічі вже ловили цей клас багів у різних предках).
  return createPortal(
    <>
      <style>{`
        @keyframes _mc-up{from{transform:translateY(100%)}to{transform:translateY(0)}}
        @keyframes _mc-down{from{transform:translateY(0);opacity:1}to{transform:translateY(100%);opacity:0}}
        @keyframes _mc-bg-in{from{opacity:0}to{opacity:1}}
        @keyframes _mc-bg-out{from{opacity:1}to{opacity:0}}
        @keyframes _mc-slide-next{from{transform:translateX(28px);opacity:0}to{transform:translateX(0);opacity:1}}
        @keyframes _mc-slide-prev{from{transform:translateX(-28px);opacity:0}to{transform:translateX(0);opacity:1}}
        @keyframes _mc-glass-in{
          from{ transform:translateX(var(--tx)) scale(.7); opacity:0; box-shadow:0 0 0 1px rgba(255,255,255,0.06), 0 8px 24px rgba(0,0,0,0.35); }
          to{ transform:translateX(var(--tx)) scale(1); opacity:1; box-shadow:0 0 0 1.5px var(--glow-c), 0 0 22px var(--glow-soft), 0 10px 30px rgba(0,0,0,0.5); }
        }
        @keyframes _mc-glass-out{
          from{ transform:translateX(var(--tx)) scale(1); opacity:1; box-shadow:0 0 0 1.5px var(--glow-c), 0 0 22px var(--glow-soft), 0 10px 30px rgba(0,0,0,0.5); }
          to{ transform:translateX(var(--tx)) scale(.82); opacity:0; box-shadow:0 0 0 1px rgba(255,255,255,0.04), 0 4px 14px rgba(0,0,0,0.3); }
        }
      `}</style>
      <div onClick={closing ? undefined : close} style={{
        position:"fixed", inset:0, zIndex:200, background:shade(0.55),
        display:"flex", alignItems:"flex-end", justifyContent:"center",
        backdropFilter:"blur(8px)",
        pointerEvents: closing ? "none" : undefined,
        animation: closing ? `_mc-bg-out 0.26s ease-in forwards` : `_mc-bg-in 0.2s ease-out`,
      }}>
        <div onClick={e=>e.stopPropagation()}
          onAnimationEnd={closing ? onClose : undefined}
          style={{
            position:"relative", width:"100%", maxWidth:480,
            background:`radial-gradient(130% 90% at 50% 0%, color-mix(in srgb, ${BLUE} 22%, transparent), transparent 60%), ${BG}`,
            borderRadius:"24px 24px 0 0",
            boxShadow:`0 -2px 0 ${glow(0.08)}, 0 -16px 60px ${shade(0.8)}`,
            display:"flex", flexDirection:"column", overflow:"hidden",
            pointerEvents: closing ? "none" : undefined,
            animation: closing ? `_mc-down 0.26s ease-in forwards` : `_mc-up 0.38s cubic-bezier(0.34,1.56,0.64,1)`,
            paddingBottom:"env(safe-area-inset-bottom, 0px)",
          }}>
          <button onClick={close} style={{
            position:"absolute", top:10, right:12, zIndex:5,
            width:26, height:26, borderRadius:RAD.sm, border:"none", cursor:"pointer",
            background:"rgba(239,68,68,0.18)", color:"#ef4444",
            display:"flex", alignItems:"center", justifyContent:"center",
            fontSize:13, fontWeight:800, lineHeight:1,
          }}>✕</button>

          <div style={{padding:"14px 16px 6px"}} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
            <div style={{width:38, height:4, borderRadius:2, background:ink(0.1), margin:"0 auto 14px"}}/>
            <div style={{display:"flex", alignItems:"center", justifyContent:"center", gap:14, marginBottom:14}}>
              <button onClick={()=>goMonth(-1)} style={{
                width:30, height:30, borderRadius:RAD.sm, border:"none", cursor:"pointer",
                background:ink(0.06), color:TEXT, fontSize:16, fontWeight:800,
                display:"flex", alignItems:"center", justifyContent:"center",
              }}>‹</button>
              <div style={{fontSize:15, fontWeight:800, color:TEXT, textTransform:"capitalize", minWidth:150, textAlign:"center"}}>{monthLabel}</div>
              <button onClick={()=>goMonth(1)} style={{
                width:30, height:30, borderRadius:RAD.sm, border:"none", cursor:"pointer",
                background:ink(0.06), color:TEXT, fontSize:16, fontWeight:800,
                display:"flex", alignItems:"center", justifyContent:"center",
              }}>›</button>
            </div>

            <div key={`${viewY}-${viewM}`} style={{
              animation: slideDir > 0 ? `_mc-slide-next 0.22s ease-out` : slideDir < 0 ? `_mc-slide-prev 0.22s ease-out` : "none",
            }}>
              <div style={{display:"grid", gridTemplateColumns:"repeat(7,1fr)", gap:4, marginBottom:6}}>
                {["Пн","Вт","Ср","Чт","Пт","Сб","Нд"].map(wd => (
                  <div key={wd} style={{fontSize:9, fontWeight:700, color:FAINT, textAlign:"center", textTransform:"uppercase"}}>{wd}</div>
                ))}
              </div>

              <div style={{display:"grid", gridTemplateColumns:"repeat(7,1fr)", gap:4, paddingBottom:20}}>
                {cells.map((d, i) => {
                  if (d === null) return <div key={`e${i}`}/>;
                  const n = (counts[d] || 0) / 60; // години
                  const c = tierColor(n);
                  const t = Math.min(n, 8) / 8;
                  const fillH = Math.round(t * 100);
                  const isToday = isCurMonth && d === today0.getDate();
                  const isHeld = heldDay === d;
                  const row = Math.floor(i / 7);
                  const openUp = row > 0;
                  const col = i % 7;
                  const alignLeft = col <= 1;
                  const alignRight = col >= 5;
                  const horiz = alignLeft ? { left: 0 } : alignRight ? { right: 0 } : { left: "50%" };
                  const tx = alignLeft || alignRight ? "0%" : "-50%";
                  const hAlign = alignLeft ? "left" : alignRight ? "right" : "center";
                  return (
                    <div key={d} style={{position:"relative"}}>
                      <button
                        onClick={()=>{ if (!heldRef.current) pick(d); }}
                        onPointerDown={()=>startHold(d)}
                        onPointerUp={endHold}
                        onPointerLeave={endHold}
                        onPointerCancel={endHold}
                        style={{
                          width:"100%", aspectRatio:"1", borderRadius:RAD.sm, border:"none", cursor:"pointer",
                          background: ink(0.04),
                          boxShadow: isToday ? `inset 0 0 0 1.4px ${GOLD}` : "none",
                          display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center",
                          fontSize:12, fontWeight:800, color:TEXT,
                          position:"relative", overflow:"hidden", zIndex: isHeld ? 30 : 1,
                          transform: isHeld ? "scale(1.18)" : "scale(1)",
                          transition:"transform .18s ease",
                          WebkitUserSelect:"none", userSelect:"none", touchAction:"manipulation",
                        }}>
                        {n > 0 && (
                          <div style={{
                            position:"absolute", bottom:0, left:0, right:0, height:`${fillH}%`,
                            background:`linear-gradient(0deg, color-mix(in srgb, ${c} 55%, transparent), color-mix(in srgb, ${c} 22%, transparent))`,
                          }}/>
                        )}
                        <span style={{position:"relative", zIndex:1}}>{d}</span>
                        {n > 0 && <span style={{position:"relative", zIndex:1, fontSize:7, fontWeight:700, opacity:0.75, marginTop:1}}>{Number.isInteger(n) ? n : n.toFixed(1)}г</span>}
                      </button>
                      {isHeld && (
                        <div style={{
                          position:"absolute", ...horiz, [openUp ? "bottom" : "top"]:"calc(100% + 16px)",
                          transformOrigin: `${openUp ? "bottom" : "top"} ${hAlign}`,
                          zIndex:31, width:210, maxWidth:"72vw",
                          background:`color-mix(in srgb, ${SURF_HI} 68%, transparent)`,
                          backdropFilter:"blur(10px)", WebkitBackdropFilter:"blur(10px)",
                          borderRadius:RAD.md,
                          padding:"13px 14px", pointerEvents:"none",
                          "--glow-c": c, "--glow-soft": `color-mix(in srgb, ${c} 45%, transparent)`, "--tx": tx,
                          animation: heldClosing ? `_mc-glass-out 0.24s ease-in forwards` : `_mc-glass-in 0.4s cubic-bezier(0.25,1,0.4,1) forwards`,
                        }}>
                          <div style={{fontSize:13, fontWeight:800, color:TEXT, marginBottom:6}}>
                            {d} {monthLabel.split(" ")[0]}
                          </div>
                          {(() => {
                            const list = getDayBookings(d);
                            if (!list.length) return <div style={{fontSize:11.5, color:DIM}}>Немає записів</div>;
                            return list.slice(0, 6).map((b, idx) => (
                              <div key={b.id || idx} style={{fontSize:11.5, color:TEXT, lineHeight:1.65, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap"}}>
                                <span style={{color:DIM, fontWeight:700}}>{fmtTime(b.startMin)}</span> {b.name || "Подія"}
                              </div>
                            ));
                          })()}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  , document.body);
}

export { MonthCalendarSheet };
