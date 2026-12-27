// «Вільні вікна на тиждень»: збір вільних слотів і малювання картинки для сторіс / Telegram / OLX.
// Вільний слот — як у клієнта (getNearestFreeSlots): available !== false, не закритий інструктором,
// не VIP/приватний/особистий, не притриманий для запрошеного з черги, не на обіді і не пізніше
// за «запис не пізніше ніж за N год».

const TZ = "Europe/Kyiv";
const DAY_MS = 86400000;
const DOW_FULL = ["Неділя", "Понеділок", "Вівторок", "Середа", "Четвер", "П'ятниця", "Субота"];
const MONTHS_GEN = ["січня", "лютого", "березня", "квітня", "травня", "червня", "липня", "серпня", "вересня", "жовтня", "листопада", "грудня"];

// Поточні дата (YYYY-MM-DD) і хвилини доби в Києві
export function kyivNow(nowMs = Date.now()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(nowMs));
  const g = t => parts.find(p => p.type === t)?.value;
  return { date: `${g("year")}-${g("month")}-${g("day")}`, min: Number(g("hour")) * 60 + Number(g("minute")) };
}

const addDays = (ymd, n) => new Date(Date.parse(`${ymd}T12:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const dowOf = ymd => new Date(`${ymd}T12:00:00Z`).getUTCDay(); // 0 = Нд

// Обід дня: дата (dateOverrides) → день тижня (weekSchedule) → загальні налаштування
function lunchFor(settings, ymd) {
  const s = settings || {};
  const ov = (s.dateOverrides || []).find(o => o && o.date === ymd);
  const day = ov && ov.type !== "closed" ? ov : null;
  const ws = (s.weekSchedule || [])[(dowOf(ymd) + 6) % 7] || {};
  return {
    on: day?.lunchEnabled ?? ws.lunchEnabled ?? s.lunchEnabled ?? true,
    start: day?.lunchStart ?? ws.lunchStart ?? s.lunchStart ?? 12,
    end: day?.lunchEnd ?? ws.lunchEnd ?? s.lunchEnd ?? 13,
  };
}

// all — вузол timeslots ({ "YYYY-MM-DD": { slotHHMM: {...} } }). Повертає [{ date, times: ["10:00", ...] }]
export function collectFreeWindows(all, settings, nowMs = Date.now(), days = 7) {
  const now = kyivNow(nowMs);
  const cutoffMin = (Number(settings?.bookCutoffHours) || 0) * 60;
  const out = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(now.date, i);
    const slots = all?.[date];
    if (!slots || typeof slots !== "object") continue;
    const lunch = lunchFor(settings, date);
    const times = Object.entries(slots)
      .filter(([key, s]) => /^slot\d{4}$/.test(key) && s && typeof s === "object"
        && s.available !== false && !s.adminBlocked && !s.vipOnly && !s.privateOnly && !s.personal && !s.phantom
        && !(s.hold?.until > nowMs))
      .map(([key, s]) => ({ key, s, min: Number(key.slice(4, 6)) * 60 + Number(key.slice(6, 8)) }))
      .filter(({ min }) => i * 1440 + min > now.min + cutoffMin)
      .filter(({ s, min }) => s.lunchOverride || !lunch.on || !(lunch.end > lunch.start)
        || !(min < lunch.end * 60 && min + 60 > lunch.start * 60))
      .sort((a, b) => a.min - b.min)
      .map(({ key }) => `${key.slice(4, 6)}:${key.slice(6, 8)}`);
    if (times.length) out.push({ date, times });
  }
  return out;
}

export function dayLabel(ymd) {
  const d = new Date(`${ymd}T12:00:00Z`);
  return `${DOW_FULL[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS_GEN[d.getUTCMonth()]}`;
}

export function rangeLabel(nowMs = Date.now(), days = 7) {
  const a = kyivNow(nowMs).date, b = addDays(a, days - 1);
  const f = ymd => `${ymd.slice(8, 10)}.${ymd.slice(5, 7)}`;
  return `${f(a)} – ${f(b)}`;
}

const FONT = `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Розкладка: повертає висоту вмісту для масштабу k (щоб підібрати k, коли вікон багато)
function layout(ctx, windows, W, k, draw) {
  const pad = 70 * k, cardPad = 30 * k, chipH = 64 * k, chipGap = 16 * k, chipPadX = 26 * k, cardGap = 26 * k;
  let y = 0;
  windows.forEach(({ date, times }) => {
    ctx.font = `700 ${38 * k}px ${FONT}`;
    const titleH = 46 * k;
    ctx.font = `700 ${34 * k}px ${FONT}`;
    // перенос «таблеток» часу по рядках
    const rows = [[]]; let rowW = 0; const maxW = W - 2 * pad - 2 * cardPad;
    times.forEach(t => {
      const w = ctx.measureText(t).width + 2 * chipPadX;
      if (rowW > 0 && rowW + chipGap + w > maxW) { rows.push([]); rowW = 0; }
      rows[rows.length - 1].push({ t, w });
      rowW += (rowW > 0 ? chipGap : 0) + w;
    });
    const cardH = cardPad + titleH + 18 * k + rows.length * chipH + (rows.length - 1) * chipGap + cardPad;
    if (draw) {
      const x = pad, top = draw.y0 + y;
      roundRect(ctx, x, top, W - 2 * pad, cardH, 28 * k);
      ctx.fillStyle = "rgba(255,255,255,0.06)"; ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.10)"; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = "#ffffff"; ctx.font = `700 ${38 * k}px ${FONT}`; ctx.textBaseline = "top";
      ctx.fillText(dayLabel(date), x + cardPad, top + cardPad);
      let cy = top + cardPad + titleH + 18 * k;
      rows.forEach(row => {
        let cx = x + cardPad;
        row.forEach(({ t, w }) => {
          roundRect(ctx, cx, cy, w, chipH, chipH / 2);
          ctx.fillStyle = draw.accent; ctx.fill();
          ctx.fillStyle = "#ffffff"; ctx.font = `700 ${34 * k}px ${FONT}`; ctx.textBaseline = "middle";
          ctx.fillText(t, cx + chipPadX, cy + chipH / 2 + 1);
          cx += w + chipGap;
        });
        cy += chipH + chipGap;
      });
    }
    y += cardH + cardGap;
  });
  return Math.max(0, y - cardGap);
}

// format: "story" (1080×1920) або "post" (1080×1350). Повертає canvas.
export function drawFreeWindows(canvas, { windows, brand, instructor, link, format = "story", accent = "#3b82f6", nowMs = Date.now() }) {
  const W = 1080, H = format === "post" ? 1350 : 1920;
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, "#1c1d21"); g.addColorStop(1, "#2b2d35");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // м'яке світло акцентного кольору зверху
  const rg = ctx.createRadialGradient(W * 0.85, 0, 0, W * 0.85, 0, W * 0.9);
  rg.addColorStop(0, accent + "55"); rg.addColorStop(1, accent + "00");
  ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);

  const pad = 70;
  ctx.textBaseline = "top"; ctx.fillStyle = "rgba(255,255,255,0.7)";
  ctx.font = `600 34px ${FONT}`;
  ctx.fillText([brand, instructor].filter(Boolean).join(" · "), pad, pad);
  ctx.fillStyle = "#ffffff"; ctx.font = `800 92px ${FONT}`;
  ctx.fillText("Вільні вікна", pad, pad + 56);
  ctx.fillStyle = "rgba(255,255,255,0.75)"; ctx.font = `600 40px ${FONT}`;
  ctx.fillText(`на тиждень · ${rangeLabel(nowMs)}`, pad, pad + 166);

  const footH = 220, top = pad + 250, avail = H - top - footH - 30;
  if (!windows.length) {
    ctx.fillStyle = "rgba(255,255,255,0.85)"; ctx.font = `700 52px ${FONT}`;
    ctx.fillText("Цього тижня все зайнято", pad, top + 40);
  } else {
    let k = 1;
    while (k > 0.45 && layout(ctx, windows, W, k, null) > avail) k -= 0.05;
    layout(ctx, windows, W, k, { y0: top, accent });
  }

  // низ: заклик і посилання
  const fy = H - footH;
  roundRect(ctx, pad, fy, W - 2 * pad, footH - pad + 20, 32);
  ctx.fillStyle = accent; ctx.fill();
  ctx.fillStyle = "#ffffff"; ctx.textBaseline = "top";
  ctx.font = `700 40px ${FONT}`;
  ctx.fillText("Запис онлайн", pad + 40, fy + 26);
  ctx.font = `800 46px ${FONT}`;
  ctx.fillText(String(link || "").replace(/^https?:\/\//, ""), pad + 40, fy + 80);
  return canvas;
}
