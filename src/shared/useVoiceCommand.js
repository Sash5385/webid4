// Одна голосова фраза (не безперервне диктування), мова — українська.
// Використовують майстер нового запису і кнопка мікрофона у верхній панелі розкладу.
import { useEffect, useRef, useState } from "react";

const VoiceRec = typeof window !== "undefined" ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;

export function useVoiceCommand(onText) {
  const recRef = useRef(null);
  const cbRef = useRef(onText);
  useEffect(() => { cbRef.current = onText; });
  const [listening, setListening] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => () => { try { recRef.current?.abort(); } catch { /* вже зупинено */ } }, []);
  const toggle = () => {
    if (!VoiceRec) return;
    if (listening) { try { recRef.current?.stop(); } catch { /* вже зупинено */ } return; }
    setError("");
    const rec = new VoiceRec();
    rec.lang = "uk-UA"; rec.continuous = false; rec.interimResults = false; rec.maxAlternatives = 1;
    rec.onresult = (e) => { const t = e.results?.[0]?.[0]?.transcript?.trim(); if (t) cbRef.current(t); };
    rec.onerror = (e) => setError(e?.error === "not-allowed" || e?.error === "service-not-allowed"
      ? "Немає доступу до мікрофона" : e?.error === "no-speech" ? "Не почув, спробуйте ще" : "Не вдалося розпізнати");
    rec.onend = () => setListening(false);
    recRef.current = rec;
    try { rec.start(); setListening(true); } catch { setListening(false); }
  };
  return { supported: !!VoiceRec, listening, error, setError, toggle };
}
