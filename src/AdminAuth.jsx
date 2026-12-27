import { RAD } from "./radius.js";
import { useState, useEffect } from "react";
import { signInWithEmailAndPassword, sendPasswordResetEmail, onAuthStateChanged, signOut } from "firebase/auth";
import { auth } from "./firebase";

const ADMIN_UID = "IjyqouYBDUg5KGzs3U27PUcs8Uj1";

const BG_DEEP = "#161719";
const SURFACE = "#26282c";
const SURF_HI = "#2e3034";
const BORDER  = "rgba(255,255,255,0.05)";
const TEXT    = "#e8e8ea";
const DIM     = "#8b8d93";
const ACCENT  = "#ff5a3c";
const SO = "6px 6px 16px rgba(0,0,0,0.45),-3px -3px 10px rgba(255,255,255,0.025)";

export function useAdminAuth() {
  const [user, setUser] = useState(undefined);
  useEffect(() => {
    // Поганий звʼязок: Firebase може довго перевіряти вхід. До 12 с — «Підключення…», потім форма входу
    const fallback = setTimeout(() => setUser(prev => prev === undefined ? null : prev), 12000);
    const unsub = onAuthStateChanged(auth, u => {
      clearTimeout(fallback);
      if (u && u.uid === ADMIN_UID) setUser(u);
      else setUser(null);
    });
    return () => { clearTimeout(fallback); unsub(); };
  }, []);
  return user;
}

// Поки вхід перевіряється; напис — лише якщо це триває довше за секунду
export function AuthPending() {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSlow(true), 1000); return () => clearTimeout(t); }, []);
  return (
    <div style={{ minHeight:"100vh", background:BG_DEEP, display:"flex", alignItems:"center", justifyContent:"center", color:DIM, fontSize:14, fontFamily:"ui-sans-serif,-apple-system,system-ui,sans-serif" }}>{slow ? "Підключення…" : ""}</div>
  );
}

export function LoginScreen() {
  const [email,    setEmail]    = useState("");
  const [password, setPassword] = useState("");
  const [error,    setError]    = useState("");
  const [loading,  setLoading]  = useState(false);
  const [resetMsg, setResetMsg] = useState("");
  const [resetLoading, setResetLoading] = useState(false);

  const login = async () => {
    setError(""); setResetMsg(""); setLoading(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, email, password);
      if (cred.user.uid !== ADMIN_UID) { await signOut(auth); setError("Доступ заборонено"); }
    } catch (e) {
      if (e.code === 'auth/network-request-failed') setError("Помилка мережі — перевірте з'єднання");
      else if (e.code === 'auth/too-many-requests') setError("Забагато спроб — спробуйте пізніше");
      else setError("Невірний email або пароль");
    }
    finally { setLoading(false); }
  };

  const resetPassword = async () => {
    const to = email.trim();
    setError(""); setResetMsg("");
    if (!to) { setResetMsg("Спочатку введіть email"); return; }
    setResetLoading(true);
    const sent = `Якщо акаунт ${to} існує, лист для скидання пароля вже в дорозі. Перевірте й «Спам».`;
    try {
      auth.languageCode = "uk"; // мова листа
      await sendPasswordResetEmail(auth, to);
      setResetMsg(sent);
    } catch (e) {
      if (e.code === "auth/user-not-found") setResetMsg(sent); // не підказуємо, чи є такий акаунт
      else if (e.code === "auth/invalid-email") setResetMsg("Перевірте email — у ньому помилка");
      else if (e.code === "auth/network-request-failed") setResetMsg("Помилка мережі — перевірте з'єднання");
      else if (e.code === "auth/too-many-requests") setResetMsg("Забагато спроб — спробуйте пізніше");
      else setResetMsg("Не вдалося надіслати лист — спробуйте ще раз");
    } finally { setResetLoading(false); }
  };

  return (
    <div style={{ minHeight:"100vh", background:BG_DEEP, display:"flex", alignItems:"center", justifyContent:"center" }}>
      <div style={{ background:`linear-gradient(135deg,${SURF_HI},${SURFACE})`, borderRadius:RAD.lg, padding:"32px 28px", width:"100%", maxWidth:360, boxShadow:SO, border:`1px solid ${BORDER}` }}>
        <div style={{ textAlign:"center", marginBottom:28 }}>
          <img src="/icon-192.png" alt="ID4Drive" style={{width:72,height:72,borderRadius:"50%",marginBottom:8,boxShadow:"-3px 5px 14px rgba(0,0,0,0.45)"}}/>
          <div style={{ fontSize:20, fontWeight:800, color:TEXT }}>ID4Drive Admin</div>
          <div style={{ fontSize:13, color:DIM, marginTop:4 }}>Вхід для інструктора</div>
        </div>
        <div style={{ marginBottom:14 }}>
          <div style={{ fontSize:12, color:DIM, marginBottom:6 }}>Email</div>
          <input type="email" value={email} onChange={e=>setEmail(e.target.value)} onKeyDown={e=>e.key==="Enter"&&login()}
            style={{ width:"100%", background:BG_DEEP, border:`1px solid ${BORDER}`, borderRadius:RAD.sm, padding:"10px 14px", color:TEXT, fontSize:14, outline:"none", boxSizing:"border-box" }}/>
        </div>
        <div style={{ marginBottom:20 }}>
          <div style={{ fontSize:12, color:DIM, marginBottom:6 }}>Пароль</div>
          <input type="password" value={password} onChange={e=>setPassword(e.target.value)} onKeyDown={e=>e.key==="Enter"&&login()}
            style={{ width:"100%", background:BG_DEEP, border:`1px solid ${BORDER}`, borderRadius:RAD.sm, padding:"10px 14px", color:TEXT, fontSize:14, outline:"none", boxSizing:"border-box" }}/>
        </div>
        {error && <div style={{ fontSize:12, color:ACCENT, textAlign:"center", marginBottom:14, padding:"8px", borderRadius:RAD.sm, background:"rgba(255,90,60,0.1)" }}>{error}</div>}
        <button onClick={login} disabled={loading||!email||!password}
          style={{ width:"100%", padding:"12px", borderRadius:RAD.md, background: loading||!email||!password ? "rgba(255,90,60,0.3)" : "linear-gradient(135deg,#ff7a5c,#ff5a3c)", border:"none", color:"#fff", fontSize:14, fontWeight:700, cursor: loading||!email||!password ? "default":"pointer" }}>
          {loading ? "Вхід..." : "Увійти"}
        </button>
        <div style={{ textAlign:"center", marginTop:6 }}>
          <button data-testid="reset-password" disabled={resetLoading} onClick={resetPassword}
            style={{ background:"none", border:"none", padding:"12px 16px", fontSize:12, fontFamily:"inherit", color:DIM, cursor:resetLoading ? "default" : "pointer", textDecoration:"underline" }}>
            {resetLoading ? "Надсилання…" : "Забули пароль?"}
          </button>
        </div>
        {resetMsg && <div role="status" style={{ fontSize:12, lineHeight:1.4, color:DIM, textAlign:"center", overflowWrap:"anywhere", marginTop:4, padding:"8px", borderRadius:RAD.sm, background:"rgba(255,255,255,0.04)" }}>{resetMsg}</div>}
      </div>
    </div>
  );
}
