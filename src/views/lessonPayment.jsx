import { RAD } from "../radius.js";
// Онлайн-оплата уроків (Monobank): стан оплати в картці запису й список скасованих оплачених уроків.
// Стан пише лише сервер (functions: createLessonInvoice, monobankLessonCallback, processLessonPayments).
import { useState, useEffect, useContext } from "react";
import { ref, onValue, off, update } from "firebase/database";
import { db, auth } from "../firebase";
import { dbFail } from "../errorReporter.js";
import { ThemeContext } from "../theme.js";

const STATUS = {
  awaiting:         { label: "Очікує оплати",      tone: "GOLD"  },
  paid:             { label: "Оплачено онлайн",     tone: "GREEN" },
  expired:          { label: "Не оплачено вчасно",  tone: "RED"   },
  refund_requested: { label: "Повернення в обробці", tone: "BLUE"  },
  refunded:         { label: "Кошти повернено",     tone: "BLUE"  },
  transferred:      { label: "Оплату перенесено",   tone: "BLUE"  },
};

const fmtDT = (ms) => ms ? new Date(ms).toLocaleString("uk", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";

async function requestRefund(uid, bookingId) {
  const token = await auth.currentUser?.getIdToken();
  const r = await fetch("/api/lesson-refund", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ uid, bookingId }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.error || `Помилка ${r.status}`);
}

// Кнопка повернення з підтвердженням другим тапом
function RefundButton({ uid, bookingId, amount }) {
  const { RED, DIM } = useContext(ThemeContext);
  const [stage, setStage] = useState(0); // 0 — кнопка, 1 — підтвердження, 2 — надсилаю
  const [err, setErr] = useState("");
  const go = async () => {
    if (stage === 0) { setStage(1); return; }
    setStage(2); setErr("");
    try { await requestRefund(uid, bookingId); } catch (e) { setErr(String(e?.message || e)); }
    setStage(0);
  };
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
      <button data-testid="lp-refund" disabled={stage === 2} onClick={go} style={{
        fontSize: 11, fontWeight: 800, padding: "6px 10px", borderRadius: RAD.xs, border: "none", cursor: "pointer",
        fontFamily: "inherit", color: RED, background: `${RED}1f`,
      }}>{stage === 1 ? `Так, повернути ${amount || ""} ₴` : stage === 2 ? "Надсилаю…" : "Повернути кошти"}</button>
      {stage === 1 && <button onClick={() => setStage(0)} style={{ fontSize: 11, padding: "6px 8px", border: "none", background: "none", color: DIM, cursor: "pointer", fontFamily: "inherit" }}>Ні</button>}
      {err && <span style={{ fontSize: 11, color: RED }}>{err}</span>}
    </div>
  );
}

// Блок у картці запису (BookingModal). Показується, лише коли онлайн-оплата увімкнена або вже є стан.
export function BookingPaymentBox({ booking, settings }) {
  const theme = useContext(ThemeContext);
  const { DIM, BG_DEEP } = theme;
  const pay = booking?.payment;
  const enabled = settings?.payments?.enabled === true;
  if (!booking || (!pay && !enabled)) return null;
  const uid = booking.userId;
  const bookingId = booking._fbKey || booking.id;
  if (!uid || uid === "personal" || uid === "admin" || booking.status === "personal") return null;
  const st = STATUS[pay?.status] || null;
  const color = st ? theme[st.tone] : DIM;
  const toggleExempt = () => update(ref(db, `bookings/${uid}/${bookingId}`), { noPayment: booking.noPayment ? null : true })
    .catch(dbFail("lessonPayment:noPayment"));
  return (
    <div data-testid="lp-box" style={{
      margin: "10px 14px 0", padding: "10px 12px", borderRadius: RAD.md, fontSize: 12, lineHeight: 1.4,
      background: `color-mix(in srgb, ${color} 14%, ${BG_DEEP})`, border: `1px solid color-mix(in srgb, ${color} 40%, transparent)`,
    }}>
      <div style={{ fontWeight: 800, color }}>💳 {st ? st.label : (booking.noPayment ? "Без онлайн-оплати" : "Онлайн-оплата")}
        {pay?.status === "paid" && pay.paidAmount ? ` · ${pay.paidAmount} ₴` : ""}
      </div>
      {pay?.status === "awaiting" && pay.deadlineAt && <div style={{ color: DIM }}>Оплатити до {fmtDT(pay.deadlineAt)}</div>}
      {pay?.status === "paid" && pay.paidAt && <div style={{ color: DIM }}>{fmtDT(pay.paidAt)}</div>}
      {pay?.refundError && <div style={{ color: theme.RED }}>Банк: {pay.refundError}</div>}
      {pay?.status === "paid" && pay.invoiceId && <RefundButton uid={uid} bookingId={bookingId} amount={pay.paidAmount}/>}
      {pay?.status !== "paid" && enabled && (
        <label style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 6, color: DIM, cursor: "pointer" }}>
          <input type="checkbox" data-testid="lp-exempt" checked={booking.noPayment === true} onChange={toggleExempt}/>
          Не вимагати онлайн-оплату для цього запису
        </label>
      )}
    </div>
  );
}

// Список скасованих, але оплачених уроків (їх немає в розкладі) — повернення звідси.
export function PaidCancelledList() {
  const { DIM, TEXT, GOLD } = useContext(ThemeContext);
  const [rows, setRows] = useState([]);
  useEffect(() => {
    const r = ref(db, "bookings");
    const h = onValue(r, (snap) => {
      const out = [];
      Object.entries(snap.val() || {}).forEach(([uid, list]) => {
        if (!list || typeof list !== "object") return;
        Object.entries(list).forEach(([id, b]) => {
          const p = b?.payment;
          if (b?.status === "cancelled" && p && (p.status === "paid" || p.status === "refund_requested")) out.push({ uid, id, b });
        });
      });
      out.sort((x, y) => String(y.b.date).localeCompare(String(x.b.date)));
      setRows(out);
    }, dbFail("lessonPayment:paidCancelled"));
    return () => off(r, "value", h);
  }, []);
  if (!rows.length) return <div style={{ fontSize: 12, color: DIM, marginTop: 10 }}>Скасованих оплачених уроків немає.</div>;
  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ fontSize: 12, fontWeight: 800, color: GOLD, marginBottom: 6 }}>Скасовані, але оплачені</div>
      {rows.map(({ uid, id, b }) => (
        <div key={uid + id} style={{ padding: "8px 0", borderTop: "1px solid rgba(127,127,127,0.18)", fontSize: 12, color: TEXT }}>
          <div style={{ fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{b.studentName || "Учень"} · {b.date} {b.time} · {b.payment.paidAmount || ""} ₴</div>
          {b.payment.status === "refund_requested"
            ? <div style={{ color: DIM }}>Повернення в обробці</div>
            : <RefundButton uid={uid} bookingId={id} amount={b.payment.paidAmount}/>}
        </div>
      ))}
    </div>
  );
}
