/* eslint-disable react-refresh/only-export-components -- точка входу тестової сторінки, fast refresh не потрібен */
// Тестова сторінка для скріншотів інтерфейсу без входу в адмінку (dev.html, лише npm run dev).
// Параметри: ?scene=booking|student|settings|nav  &theme=fog|dark|light
// Firebase-запити тут без авторизації — повертають порожньо, реальні дані не змінюються.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ThemeContext, getTheme } from "../theme.js";
import { FOG_STYLE } from "../uiStyles";
import { DEFAULT_SETTINGS } from "../views/schedule/common.jsx";
import { NewBookingModal } from "../views/schedule/modals.jsx";
import StudentsView from "../views/id4drive-students.jsx";
import SettingsView from "../views/id4drive-settings.jsx";
import { BottomNav, TopBar } from "../App.jsx";
import { SettingsGroupProvider } from "../settingsBar.jsx";

const q = new URLSearchParams(location.search);
const scene = q.get("scene") || "booking";
const themeId = q.get("theme") || "fog";


const SETTINGS = {
  ...DEFAULT_SETTINGS,
  theme: themeId === "light" ? "light" : "dark",
  workStart: 8, workEnd: 20, snapMin: 30,
  services: [
    { id: "s1", name: "Урок 1 год", duration: 60, price: 500, active: true, type: "private" },
    { id: "s2", name: "Урок 2 год", duration: 120, price: 900, active: true, type: "school" },
  ],
};

function Scene() {
  const [settings, setSettings] = useState(SETTINGS);
  const [tab, setTab] = useState("schedule");
  if (scene === "student") return <div style={{ position: "relative", padding: 14 }}><StudentsView settings={settings} newStudentReq={1} onNewStudentHandled={() => {}}/></div>;
  if (scene === "settings") return (
    <div style={{ position: "relative" }}>
      <TopBar tab="settings" onChange={() => {}} settings={settings} setSettings={setSettings}/>
      <div style={{ padding: 14 }}><SettingsView settings={settings} setSettings={setSettings}/></div>
      <div style={{ position: "fixed", left: 0, right: 0, bottom: 0 }}>
        <BottomNav active="settings" onChange={() => {}} settings={settings} chatUnread={0} journalUnread={0} onAdd={() => {}} onAddLong={() => {}}/>
      </div>
    </div>
  );
  if (scene === "nav") return (
    <div style={{ position: "fixed", left: 0, right: 0, bottom: 0 }}>
      <BottomNav active={tab} onChange={setTab} settings={settings} chatUnread={3} journalUnread={1} onAdd={() => {}} onAddLong={() => {}}/>
    </div>
  );
  return <NewBookingModal data={{ day: 0, startMin: null, full: true }} onClose={() => {}} onConfirm={() => {}} settings={settings} bookings={[]}/>;
}

const fog = themeId === "fog";
const theme = fog ? FOG_STYLE.theme : getTheme(themeId === "light" ? "light" : "dark");
document.body.style.background = theme.BG;
createRoot(document.getElementById("root")).render(
  <ThemeContext.Provider value={theme}>
    {fog && <div style={{ position: "fixed", inset: 0, background: FOG_STYLE.wrap }}/>}
    <SettingsGroupProvider><Scene/></SettingsGroupProvider>
  </ThemeContext.Provider>
);
