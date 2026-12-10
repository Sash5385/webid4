import { RAD } from "./radius.js";
// Спільне для покрокових майстрів (новий запис, новий учень):
// кольори/кнопки/поля за темою і шапка «іконка · назва · Крок N з M · прогрес».
// «Туман» — скляна шторка й один синій акцент; інші теми — зелено-золото-синій набір.
import { useContext } from "react";
import { ThemeContext, GREEN, GOLD, BLUE } from "./theme.js";

// eslint-disable-next-line react-refresh/only-export-components
export function useWizardKit() {
  const { FOG, ACCENT, BORDER, SURF_LO, TEXT, DIM, FAINT, SO, BTN_R, BTN_GRAD, BTN_TX, BTN_SH,
    SHEET, BG_DEEP, MODAL_R, SHADE, INK } = useContext(ThemeContext);
  const shade = a => `rgba(${SHADE},${a})`, ink = a => `rgba(${INK},${a})`;
  const OKC = FOG ? ACCENT : GREEN;              // прогрес, основна дія, «Новий учень»
  const SELC = FOG ? ACCENT : GOLD;              // вибраний учень / день, «як минулого»
  const TIMEC = FOG ? ACCENT : BLUE;             // вибраний час
  const SEL_BG = c => FOG ? BTN_GRAD : c;        // заливка вибраного
  const SEL_TX = c => FOG ? BTN_TX : c;          // текст на вибраному
  const R = FOG ? BTN_R : RAD.md;
  const BTN = (x = {}) => ({ width:"100%", minWidth:0, minHeight:46, borderRadius:R, border:`1.5px solid ${BORDER}`,
    background:SURF_LO, color:TEXT, fontFamily:"inherit", fontSize:14, fontWeight:700, cursor:"pointer",
    boxShadow:SO, display:"flex", alignItems:"center", justifyContent:"center", gap:8, padding:"8px 12px",
    transition:"transform .1s, background .12s", ...x });
  const INP = { width:"100%", boxSizing:"border-box", padding:"11px 13px", borderRadius:R, border:`1.5px solid ${BORDER}`,
    background:SURF_LO, color:TEXT, fontSize:14, fontWeight:600, outline:"none", fontFamily:"inherit" };
  const btnSecondary = BTN({ minHeight:50, color:DIM, fontSize:15, fontWeight:800 });
  const btnPrimary = on => BTN({ minHeight:50, border:"none", fontSize:15, fontWeight:800,
    background:on ? SEL_BG(`linear-gradient(160deg,${GREEN},#4ade80)`) : SURF_LO, color:on ? SEL_TX("#fff") : FAINT,
    boxShadow:on ? (FOG ? BTN_SH : `0 6px 20px ${GREEN}55`) : SO, cursor:on ? "pointer" : "default" });
  // Картка майстра (фон, радіус, обвідка)
  const card = { background:FOG ? SHEET : BG_DEEP, borderRadius:FOG ? MODAL_R : RAD.xl,
    boxShadow:`0 0 0 1px ${FOG ? BORDER : "rgba(34,197,94,0.25)"}, 0 16px 60px ${shade(0.6)}` };
  // «Чип» з уже обраним (учень, дата…) — тап повертає на крок
  const chip = { padding:"4px 10px", borderRadius:FOG ? RAD.full : RAD.md, border:`1px solid ${BORDER}`, background:SURF_LO,
    color:TEXT, fontSize:12, fontWeight:700, cursor:"pointer", fontFamily:"inherit", maxWidth:"100%",
    overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" };
  return { FOG, OKC, SELC, TIMEC, SEL_BG, SEL_TX, R, BTN, INP, btnSecondary, btnPrimary, card, chip, shade, ink };
}

// Кнопка ✕ (у кутку картки) + шапка з кроками. swipe — обробники свайпу вниз (необовʼязково).
export function WizardHeader({ steps, step, sub, onClose, swipe }) {
  const { BORDER, TEXT, FAINT, ACCENT } = useContext(ThemeContext);
  const { FOG, OKC, ink } = useWizardKit();
  const cur = steps[Math.min(step, steps.length - 1)];
  return (
    <>
      <button aria-label="Закрити" onClick={onClose} style={{
        position:"absolute", top:10, right:12, zIndex:5, width:28, height:28, borderRadius:RAD.sm, border:"none", cursor:"pointer",
        background:"rgba(239,68,68,0.18)", color:"#ef4444", display:"flex", alignItems:"center", justifyContent:"center",
        fontSize:14, fontWeight:800, lineHeight:1,
      }}>✕</button>
      <div {...swipe} style={{ padding:"8px 18px 12px", flexShrink:0, touchAction:swipe ? "none" : undefined,
        background:FOG ? `linear-gradient(145deg,${ACCENT}1f,${ACCENT}08)` : "linear-gradient(145deg,rgba(34,197,94,0.12),rgba(22,163,74,0.05))",
        borderBottom:FOG ? `1px solid ${BORDER}` : "1px solid rgba(34,197,94,0.15)" }}>
        <div style={{ width:36, height:4, borderRadius:2, background:FOG ? ink(0.18) : "rgba(34,197,94,0.35)", margin:"0 auto 8px" }}/>
        <div style={{ padding:"0 36px", textAlign:"center" }}>
          <div style={{ fontSize:17, fontWeight:800, color:TEXT }}><span style={{ display:"inline-flex", alignItems:"center", gap:7 }}><span style={{ fontSize:20 }}>{cur.ic}</span>{cur.t}</span></div>
          <div style={{ marginTop:5, fontSize:12, fontWeight:700, color:FAINT }}>{sub ? `${sub} · ` : ""}Крок {step + 1} з {steps.length}</div>
        </div>
        <div style={{ display:"flex", gap:5, justifyContent:"center", marginTop:8 }}>
          {steps.map((x, i) => <span key={i} style={{ width:24, height:4, borderRadius:2, background:i <= step ? OKC : ink(0.08), boxShadow:i <= step ? `0 0 6px ${OKC}99` : "none" }}/>)}
        </div>
      </div>
    </>
  );
}
