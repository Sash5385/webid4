// Вікно «Вільні вікна на тиждень»: картинка з вільними слотами + «Поділитися» (сторіс, Telegram, OLX)
import { useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ref, get } from "firebase/database";
import { db } from "./firebase";
import { ThemeContext } from "./theme";
import { RAD } from "./radius";
import { collectFreeWindows, drawFreeWindows } from "./freeWindows";

export function FreeWindowsSheet({ settings, brand, link, accent, onClose }) {
  const { BG_DEEP, BORDER, TEXT, DIM, BLUE } = useContext(ThemeContext);
  const canvasRef = useRef(null);
  const [windows, setWindows] = useState(null); // null — ще вантажимо
  const [error, setError] = useState("");
  const [format, setFormat] = useState("story");
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const color = accent || BLUE || "#3b82f6";

  useEffect(() => {
    let off = false;
    get(ref(db, "timeslots"))
      .then(s => { if (!off) setWindows(collectFreeWindows(s.val() || {}, settings)); })
      .catch(() => { if (!off) setError("Не вдалося завантажити розклад. Перевірте інтернет."); });
    return () => { off = true; };
  }, [settings]);

  useEffect(() => {
    if (!windows) return;
    // малюємо в наступному кадрі: тут же й оновлюємо превʼю (не синхронно в ефекті)
    const raf = requestAnimationFrame(() => {
      const c = canvasRef.current || (canvasRef.current = document.createElement("canvas"));
      drawFreeWindows(c, { windows, brand, instructor: settings?.profile?.name, link, format, accent: color });
      setPreview(c.toDataURL("image/png"));
    });
    return () => cancelAnimationFrame(raf);
  }, [windows, format, brand, link, color, settings?.profile?.name]);

  const shareText = `Вільні вікна на тиждень. Запис онлайн: ${link}`;
  const getFile = () => new Promise((resolve, reject) => {
    canvasRef.current.toBlob(b => b ? resolve(new File([b], "vilni-vikna.png", { type: "image/png" })) : reject(new Error("no blob")), "image/png");
  });
  const download = (file) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(file); a.download = file.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  const share = async () => {
    if (busy || !canvasRef.current) return;
    setBusy(true); setNote("");
    try {
      const file = await getFile();
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text: shareText });
      } else {
        download(file);
        try { await navigator.clipboard?.writeText(shareText); setNote("Картинку збережено, текст із посиланням скопійовано"); }
        catch { setNote("Картинку збережено"); }
      }
    } catch (e) {
      if (e?.name !== "AbortError") setNote("Не вдалося поділитися. Спробуйте «Зберегти»");
    } finally { setBusy(false); }
  };
  const save = async () => {
    if (!canvasRef.current) return;
    download(await getFile()); setNote("Картинку збережено");
  };

  const btn = (active) => ({
    flex: "1 1 0", minWidth: 0, padding: "11px 8px", borderRadius: RAD.sm, cursor: "pointer",
    border: `1px solid ${active ? color : BORDER}`, fontWeight: 700, fontSize: 14,
    background: active ? color : "transparent", color: active ? "#fff" : TEXT,
    whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
  });

  return createPortal(
    <div data-testid="free-windows-sheet" onClick={onClose} style={{
      position: "fixed", inset: 0, zIndex: 10060, background: "rgba(0,0,0,0.55)",
      display: "flex", alignItems: "flex-end", justifyContent: "center",
    }}>
      <div onClick={e => e.stopPropagation()} style={{
        width: "100%", maxWidth: 480, margin: "0 10px 10px", padding: 14, boxSizing: "border-box",
        background: BG_DEEP, borderRadius: RAD.lg, border: `1px solid ${BORDER}`,
        maxHeight: "calc(100svh - 20px)", overflowY: "auto", color: TEXT,
      }}>
        <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 4 }}>Вільні вікна на тиждень</div>
        <div style={{ fontSize: 12, color: DIM, marginBottom: 10, lineHeight: 1.4 }}>
          Картинка для сторіс, Telegram чи OLX, з посиланням на запис.
        </div>
        <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
          <button style={btn(format === "story")} onClick={() => setFormat("story")}>Сторіс</button>
          <button style={btn(format === "post")} onClick={() => setFormat("post")}>Пост</button>
        </div>
        <div style={{
          borderRadius: RAD.md, overflow: "hidden", border: `1px solid ${BORDER}`, marginBottom: 10,
          display: "flex", justifyContent: "center", alignItems: "center", minHeight: 160, background: "rgba(0,0,0,0.25)",
        }}>
          {error ? <div style={{ padding: 16, fontSize: 13, color: DIM, textAlign: "center" }}>{error}</div>
            : !preview ? <div style={{ padding: 16, fontSize: 13, color: DIM }}>Збираю вільні вікна…</div>
            : <img src={preview} alt="Вільні вікна на тиждень" style={{ display: "block", width: "100%", maxHeight: "52svh", objectFit: "contain" }}/>}
        </div>
        {windows && !windows.length && (
          <div style={{ fontSize: 12, color: DIM, marginBottom: 10 }}>На найближчі 7 днів вільних вікон немає.</div>
        )}
        <div style={{ display: "flex", gap: 8 }}>
          <button data-testid="free-windows-share" style={btn(true)} disabled={!preview || busy} onClick={share}>
            {busy ? "Зачекайте…" : "Поділитися"}
          </button>
          <button style={btn(false)} disabled={!preview} onClick={save}>Зберегти</button>
        </div>
        {note && <div style={{ fontSize: 12, color: DIM, marginTop: 8, textAlign: "center" }}>{note}</div>}
        <button style={{ ...btn(false), width: "100%", marginTop: 8 }} onClick={onClose}>Закрити</button>
      </div>
    </div>,
    document.body
  );
}
