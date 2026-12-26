import { RAD } from "../radius.js";
// Онлайн-оплата уроків (Monobank): стан оплати в картці запису й список скасованих оплачених уроків.
// Стан пише лише сервер (functions: createLessonInvoice, monobankLessonCallback, processLessonPayments).
import { useState, useEffect, useContext } from "react";
import { ref, get, onValue, off, update, runTransaction } from "firebase/database";
import { db, auth } from "../firebase";
import { dbFail } from "../errorReporter.js";
import { ThemeContext } from "../theme.js";
import { lostPackageHours } from "./lostPackageHours.js";

const STATUS = {
  awaiting:         { label: "Очікує оплати",      tone: "GOLD"  },
  paid:             { label: "Оплачено онлайн",     tone: "GREEN" },
  expired:          { label: "Не оплачено вчасно",  tone: "RED"   },
  refund_requested: { label: "Повернення в обробці", tone: "BLUE"  },
  refunded:         { label: "Кошти повернено",     tone: "BLUE"  },
  transferred:      { label: "Оплату перенесено",   tone: "BLUE"  },
  settled: { label: "Розраховано з учнем", tone: "BLUE" },
  returned_to_package: { label: "Години повернено в пакет", tone: "BLUE" },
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

// Пакет уже повернуто грошима, а урок з нього скасовано пізніше: гроші за урок інструктор віддає сам
function SettledButton({ uid, bookingId, owed }) {
  const { GREEN, DIM } = useContext(ThemeContext);
  return (
    <div style={{ marginTop: 6 }}>
      <div style={{ color: DIM, marginBottom: 6 }}>Пакет уже повернуто грошима — віддайте учню вартість цього уроку{owed ? `: ${owed} ₴` : ""}</div>
      <button onClick={() => update(ref(db, `bookings/${uid}/${bookingId}/payment`), { status: "settled", settledAt: Date.now() }).catch(dbFail("lessonPayment:settled"))}
        style={{ fontSize: 11, fontWeight: 800, padding: "6px 10px", borderRadius: RAD.xs, border: "none", cursor: "pointer", fontFamily: "inherit", color: GREEN, background: `${GREEN}1f` }}>Розраховано</button>
    </div>
  );
}

// Повернути години в пакет за скасований урок (пізнє скасування учнем — на розсуд інструктора)
function ReturnHoursButton({ uid, bookingId, b }) {
  const { GREEN, RED } = useContext(ThemeContext);
  const [err, setErr] = useState("");
  const go = async () => {
    setErr("");
    try {
      // Години могли піти з кількох пакетів; перенесений раніше урок міг лишитись під старим записом (як у functions returnPackageHours)
      const packs = (await get(ref(db, `lessonPackages/${uid}`))).val() || {};
      let closed = false, owed = 0;
      for (const pid of Object.keys(packs)) {
        const useId = [bookingId, b.payment.transferredFrom].find((id) => id && packs[pid]?.uses?.[id] != null);
        if (!useId) continue;
        // Пакет уже повернуто грошима — години повертати нікуди, лишається розрахуватись за урок
        if (packs[pid].status !== "active") { closed = true; owed += Math.round(Number(packs[pid].useValues?.[useId])) || 0; continue; }
        await runTransaction(ref(db, `lessonPackages/${uid}/${pid}`), (pkg) => {
          if (pkg?.uses?.[useId] == null) return pkg;
          const uses = { ...pkg.uses }; delete uses[useId];
          const useValues = { ...(pkg.useValues || {}) }; const backValue = Number(useValues[useId]) || 0; delete useValues[useId];
          return { ...pkg, hoursLeft: Math.round(((Number(pkg.hoursLeft) || 0) + (Number(pkg.uses[useId]) || 0)) * 100) / 100, uses,
            ...(typeof pkg.usedValue === "number" ? { usedValue: Math.max(0, pkg.usedValue - backValue), useValues } : {}) };
        });
      }
      await update(ref(db, `bookings/${uid}/${bookingId}/payment`), closed ? { packageClosed: true, packageOwed: owed } : { status: "returned_to_package", returnedAt: Date.now() });
    } catch (e) { setErr(String(e?.message || e)); }
  };
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
      <button onClick={go} style={{ fontSize: 11, fontWeight: 800, padding: "6px 10px", borderRadius: RAD.xs, border: "none", cursor: "pointer", fontFamily: "inherit", color: GREEN, background: `${GREEN}1f` }}>
        Повернути {b?.payment?.packageHours || ""} год у пакет
      </button>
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
        {pay?.status === "paid" && pay.method === "package" ? ` · з пакета ${pay.packageHours || ""} год` : pay?.status === "paid" && pay.paidAmount ? ` · ${pay.paidAmount} ₴` : ""}
      </div>
      {pay?.status === "awaiting" && pay.deadlineAt && <div style={{ color: DIM }}>Оплатити до {fmtDT(pay.deadlineAt)}</div>}
      {pay?.status === "paid" && pay.paidAt && <div style={{ color: DIM }}>{fmtDT(pay.paidAt)}</div>}
      {pay?.refundError && <div style={{ color: theme.RED }}>Банк: {pay.refundError}</div>}
      {pay?.underpaid > 0 && <div style={{ color: theme.RED }}>Сплачено не всю суму: не вистачає {pay.underpaid} ₴</div>}
      {pay?.packageShort > 0 && <div style={{ color: theme.RED }}>Урок подовжено, а в пакеті не вистачає {pay.packageShort} год</div>}
      {pay?.extraPaidInvoiceId && !pay.extraRefundedAt && <div style={{ color: theme.RED }}>Подвійна оплата {pay.extraPaidAmount || ""} ₴ — поверніть у кабінеті monobank</div>}
      {pay?.status === "paid" && pay.invoiceId && pay.method !== "package" && <RefundButton uid={uid} bookingId={bookingId} amount={pay.paidAmount}/>}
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
  const { DIM, TEXT, GOLD, RED } = useContext(ThemeContext);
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
          <div style={{ fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{b.studentName || "Учень"} · {b.date} {b.time} · {b.payment.method === "package" ? `${b.payment.packageHours || ""} год з пакета` : `${b.payment.paidAmount || ""} ₴`}</div>
          {b.cancelledBy === "student" && b.payment.status === "paid" && <div style={{ color: DIM }}>Учень скасував пізно — повернення лише після твого підтвердження</div>}
          {b.payment.refundError && <div style={{ color: RED }}>Банк: {b.payment.refundError}</div>}
          {b.payment.status === "refund_requested"
            ? <div style={{ color: DIM }}>Повернення в обробці</div>
            : b.payment.packageClosed
              ? <SettledButton uid={uid} bookingId={id} owed={b.payment.packageOwed}/>
              : b.payment.method === "package"
              ? <ReturnHoursButton uid={uid} bookingId={id} b={b}/>
              : <RefundButton uid={uid} bookingId={id} amount={b.payment.paidAmount}/>}
        </div>
      ))}
    </div>
  );
}

// ─── Пакети уроків ───────────────────────────────────────────────
// Розміри кратні 5 год без верхньої межі; ціну кожного інструктор вписує сам (0 — не продається).
// Зберігається в admin_settings/payments/packages = { h5:{price}, h10:{price}, ... }.
export function PackagesEditor({ pay, updPay }) {
  const { DIM, TEXT, GOLD, GREEN, RED, BG_DEEP, SURF_LO, SI } = useContext(ThemeContext);
  // Поки нічого не налаштовано — показуємо 5–30 год без ціни (не продаються, доки не впишеш ціну)
  const pk = pay?.packages && typeof pay.packages === "object" ? pay.packages
    : Object.fromEntries([5, 10, 15, 20, 25, 30].map(h => [`h${h}`, { price: 0 }]));
  const sizes = Object.keys(pk).map(k => Number((/^h(\d+)$/.exec(k) || [])[1])).filter(h => h > 0 && h % 5 === 0).sort((a, b) => a - b);
  const setPrice = (h, price) => updPay("packages", { ...pk, [`h${h}`]: { price: Math.max(0, Math.round(Number(price) || 0)) } });
  const removeSize = (h) => { const n = { ...pk }; delete n[`h${h}`]; updPay("packages", n); };
  const addSize = () => { const h = (sizes[sizes.length - 1] || 0) + 5; updPay("packages", { ...pk, [`h${h}`]: { price: 0 } }); };
  return (
    <div style={{ marginTop: 12 }} data-testid="lp-packages">
      <div style={{ fontSize: 12, fontWeight: 800, color: GOLD }}>Пакети уроків</div>
      <div style={{ fontSize: 11, color: DIM, margin: "2px 0 8px" }}>Учень купує години наперед, уроки списуються з пакета замість оплати кожного. Ціна 0 — пакет не продається.</div>
      {sizes.map(h => (
        <div key={h} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 5 }}>
          <span style={{ fontSize: 13, fontWeight: 800, color: TEXT, minWidth: 54 }}>{h} год</span>
          <input type="number" inputMode="numeric" min="0" step="50" value={pk[`h${h}`]?.price || ""} placeholder="Ціна, ₴"
            data-testid={`lp-pkg-price-${h}`} onChange={e => setPrice(h, e.target.value)}
            style={{ flex: 1, minWidth: 0, padding: "7px 10px", borderRadius: RAD.sm, border: "none", outline: "none", boxShadow: SI,
              background: `linear-gradient(145deg,${BG_DEEP},${SURF_LO})`, color: TEXT, fontSize: 13, fontWeight: 700, fontFamily: "inherit", boxSizing: "border-box" }}/>
          <span style={{ fontSize: 12, color: DIM }}>₴</span>
          <button onClick={() => removeSize(h)} aria-label={`Прибрати пакет ${h} год`} style={{ background: "none", border: "none", cursor: "pointer", color: RED, fontSize: 18, lineHeight: 1, padding: "0 4px" }}>×</button>
        </div>
      ))}
      <button data-testid="lp-pkg-add" onClick={addSize} style={{ width: "100%", padding: "9px", borderRadius: RAD.md, border: `1px dashed ${GREEN}88`, cursor: "pointer",
        background: "transparent", color: GREEN, fontSize: 12, fontWeight: 700, fontFamily: "inherit", marginTop: 2 }}>+ Пакет на {(sizes[sizes.length - 1] || 0) + 5} год</button>
    </div>
  );
}

// Сума повернення за пакет — як packageRefundAmount у functions/lessonPayments.js:
// використані уроки за звичайною ціною (usedValue), решта назад, не менше 0; старі пакети — пропорційно.
const pkgRefund = (p) => {
  const hours = Number(p?.hours) || 0, left = Number(p?.hoursLeft) || 0, amount = Number(p?.amount) || 0;
  if (!hours || left <= 0 || amount <= 0) return 0;
  if (typeof p.usedValue === "number") return Math.max(0, Math.floor(amount - p.usedValue));
  return Math.floor((amount * Math.min(left, hours)) / hours);
};

// Залишки куплених пакетів по учнях (lessonPackages/{uid}/{id}): корекція ±1 год і повернення за невикористані години.
export function StudentPackagesList() {
  const { DIM, TEXT, GOLD, RED } = useContext(ThemeContext);
  const [rows, setRows] = useState([]);
  const [names, setNames] = useState({});
  const [lost, setLost] = useState(null); // { id пакета: [уроки, за які години не повернулись] }
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  useEffect(() => {
    if (!rows.length) return;
    let alive = true;
    const uids = [...new Set(rows.map(r => r.uid))];
    Promise.all(uids.map(async u => [u, (await get(ref(db, `bookings/${u}`))).val()])).then(list => {
      const by = Object.fromEntries(list);
      if (alive) setLost(Object.fromEntries(rows.map(({ uid, id, p }) => [uid + id, lostPackageHours(p, by[uid])])));
    }).catch(dbFail("lessonPayment:lost"));
    return () => { alive = false; };
  }, [rows]);
  useEffect(() => {
    const r = ref(db, "lessonPackages");
    const h = onValue(r, (snap) => {
      const out = [];
      Object.entries(snap.val() || {}).forEach(([uid, list]) => Object.entries(list || {}).forEach(([id, p]) => {
        if (p && typeof p === "object") out.push({ uid, id, p });
      }));
      out.sort((a, b) => (b.p.paidAt || 0) - (a.p.paidAt || 0));
      setRows(out);
    }, dbFail("lessonPayment:packages"));
    return () => off(r, "value", h);
  }, []);
  useEffect(() => {
    const uids = [...new Set(rows.map(r => r.uid))].filter(u => !(u in names));
    if (!uids.length) return;
    Promise.all(uids.map(u => new Promise(res => onValue(ref(db, `users/${u}/profile/name`), s => res([u, s.val()]), () => res([u, null]), { onlyOnce: true }))))
      .then(list => setNames(n => ({ ...n, ...Object.fromEntries(list) })));
  }, [rows, names]);
  const adjust = (uid, id, p, d) => update(ref(db, `lessonPackages/${uid}/${id}`), { hoursLeft: Math.max(0, (Number(p.hoursLeft) || 0) + d) })
    .catch(dbFail("lessonPayment:adjust"));
  const refund = async (uid, id) => {
    if (busy !== `ask-${id}`) { setBusy(`ask-${id}`); return; }
    setBusy(id); setErr("");
    try {
      const token = await auth.currentUser?.getIdToken();
      const r = await fetch("/api/lesson-refund", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ uid, packageId: id }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.ok) setErr(j.error || `Помилка ${r.status}`);
    } catch (e) { setErr(String(e?.message || e)); }
    setBusy("");
  };
  if (!rows.length) return null;
  const lostTotal = lost && Object.values(lost).flat().reduce((s, x) => s + x.hours, 0);
  const small = (c) => ({ fontSize: 11, fontWeight: 800, padding: "4px 8px", borderRadius: RAD.xs, border: "none", cursor: "pointer", fontFamily: "inherit", color: c, background: `${c}1f` });
  const stLabel = { active: "", refund_requested: " · повернення в обробці", refunded: " · повернено" };
  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ fontSize: 12, fontWeight: 800, color: GOLD, marginBottom: 6 }}>Куплені пакети</div>
      {lost && <div data-testid="lost-hours-total" style={{ fontSize: 11, color: lostTotal ? RED : DIM, marginBottom: 6 }}>
        {lostTotal ? `Не повернулось після перенесення й скасування: ${lostTotal} год. Якщо ще не додавали вручну — натисніть «+1 год».` : "Перенесені й потім скасовані уроки: втрачених годин немає"}
      </div>}
      {err && <div style={{ fontSize: 11, color: RED, marginBottom: 6 }}>{err}</div>}
      {rows.map(({ uid, id, p }) => (
        <div key={uid + id} style={{ padding: "8px 0", borderTop: "1px solid rgba(127,127,127,0.18)", fontSize: 12, color: TEXT }}>
          <div style={{ fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {names[uid] || "Учень"} · {p.hoursLeft ?? 0} з {p.hours} год · {p.amount || 0} ₴{stLabel[p.status] || ""}
          </div>
          {p.status === "active" && typeof p.usedValue === "number" && p.usedValue > 0 && (
            <div style={{ fontSize: 11, color: DIM }}>Використано уроків на {p.usedValue} ₴ за звичайною ціною, до повернення {pkgRefund(p)} ₴</div>
          )}
          {p.status === "active" && (
            <div style={{ display: "flex", gap: 6, marginTop: 5, flexWrap: "wrap", alignItems: "center" }}>
              <button style={small(DIM)} onClick={() => adjust(uid, id, p, -1)}>−1 год</button>
              <button style={small(DIM)} onClick={() => adjust(uid, id, p, 1)}>+1 год</button>
              {p.invoiceId && (Number(p.hoursLeft) || 0) > 0 && (
                <button style={small(RED)} disabled={busy === id} onClick={() => refund(uid, id)}>
                  {busy === `ask-${id}` ? `Так, повернути ${pkgRefund(p)} ₴` : busy === id ? "Надсилаю…" : "Повернути за залишок"}
                </button>
              )}
              {busy === `ask-${id}` && <button style={small(DIM)} onClick={() => setBusy("")}>Ні</button>}
            </div>
          )}
          {(lost?.[uid + id] || []).map(x => (
            <div key={x.id} data-testid="lost-hours" style={{ fontSize: 11, color: RED, marginTop: 4 }}>Не повернулось {x.hours} год — урок {x.date.split("-").reverse().join(".")} {x.time}</div>
          ))}
          {p.refundError && <div style={{ color: RED }}>Банк: {p.refundError}</div>}
        </div>
      ))}
    </div>
  );
}
