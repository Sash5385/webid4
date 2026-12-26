// Вихід з адмінки на цьому пристрої: зберегти незавершене, вимкнути пуші, стерти локальну копію даних
import { useContext, useState } from "react";
import { signOut } from "firebase/auth";
import { auth, unregisterAdminFCM } from "./firebase";
import { cacheClear, isDbConnected } from "./offline";
import { ThemeContext } from "./theme.js";
import { RAD } from "./radius.js";

async function logoutAdmin() {
  // Відкладені збереження (перетягування, налаштування) відправляють ті самі обробники, що й при закритті сторінки
  window.dispatchEvent(new Event("pagehide"));
  // База обробляє записи по черзі: підтверджене видалення токена означає, що й усі попередні зміни вже там
  await unregisterAdminFCM();
  await signOut(auth);
  await cacheClear();
  navigator.clearAppBadge?.().catch(() => {});
  window.location.reload(); // щоб дані учнів не лишились і в памʼяті вкладки
}

export function LogoutButton() {
  const { RED, DIM, SURF_HI, SURFACE, SO } = useContext(ThemeContext);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const btn = { flex:1, minHeight:44, padding:"10px 14px", borderRadius:RAD.md, border:"none", cursor:"pointer", fontSize:13, fontWeight:700, fontFamily:"inherit",
    background:`linear-gradient(145deg,${SURF_HI},${SURFACE})`, boxShadow:SO };
  const go = async () => {
    if (!isDbConnected()) { setErr("Немає інтернету. Вийти можна, коли зʼявиться звʼязок: інакше незбережені зміни зникнуть."); return; }
    setBusy(true); setErr("");
    try { await logoutAdmin(); }
    catch (e) { console.error("logout:", e); setBusy(false); setErr("Не вдалося вийти. Спробуйте ще раз."); }
  };
  return (
    <div style={{ margin:"16px 14px 0" }}>
      {ask && <div style={{ fontSize:12, color:DIM, textAlign:"center", lineHeight:1.4, marginBottom:8 }}>Вийти на цьому пристрої? Сповіщення сюди більше не приходитимуть.</div>}
      <div style={{ display:"flex", gap:10 }}>
        {ask
          ? <>
              <button data-testid="logout-yes" disabled={busy} onClick={go} style={{ ...btn, color:RED, opacity:busy ? 0.6 : 1 }}>{busy ? "Виходимо…" : "Так, вийти"}</button>
              <button data-testid="logout-no" disabled={busy} onClick={() => { setAsk(false); setErr(""); }} style={{ ...btn, color:DIM }}>Скасувати</button>
            </>
          : <button data-testid="logout" onClick={() => setAsk(true)} style={{ ...btn, color:RED }}>Вийти з акаунта</button>}
      </div>
      {err && <div role="alert" style={{ fontSize:12, color:RED, textAlign:"center", lineHeight:1.4, marginTop:8 }}>{err}</div>}
    </div>
  );
}
