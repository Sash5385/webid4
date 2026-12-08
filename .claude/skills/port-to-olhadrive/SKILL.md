---
name: port-to-olhadrive
description: Портування змін з ID4Drive (webid4, webID4client) в OlhaDrive (webOlhaDrive, webOlhaDriveClient). Використовуй, коли просять «перенести в Ольгу», «портувати в OlhaDrive», «зробити те саме в olhadrive», або після фіксу в webid4/webID4client, який має бути і в OlhaDrive.
---

# Портування ID4Drive → OlhaDrive

Пари репо (усі в /home/user/, акаунт sash5385):
| Джерело (ID4Drive) | Ціль (OlhaDrive) | Прод-гілка цілі |
|---|---|---|
| `webid4` (адмінка) | `webOlhaDrive` | `main` |
| `webID4client` (клієнт) | `webOlhaDriveClient` | `main` |

Схема БД однакова (`bookings`, `timeslots`, `users`, `queue`, `chats`, `chatMeta`, `dayNotes`, `admin_settings`, `admin_data`, `system`), але **проєкти Firebase різні** — дані не спільні.

## Порядок роботи

1. `git pull` в обох репо пари. Що ще не портовано:
   `node /home/user/webid4/.claude/skills/port-to-olhadrive/scripts/unported.mjs [--days 14] [--pair admin|client]`
   (✗ — немає в цілі, ? — можливо є, перевір схожий коміт; – — специфіка ID4Drive). Деталі коміту: `git show <sha> --stat`.
2. Для кожного зміненого файлу знайди відповідник за таблицею нижче. Не копіюй файл цілком — переноси **diff** (`git show <sha> -- <file>`), бо файли розійшлися.
3. Перед правкою прочитай ціль: код може бути вже інакшим або фікс уже є (шукай за ключовим рядком / коментарем).
4. Перевір, чи фіча взагалі є в OlhaDrive (див. «Чого немає в OlhaDrive»). Якщо ні — спитай користувача, не портуй мовчки.
5. Заміни бренд: `ID4Drive` → `OlhaDrive`, префікси `id4drive-*` → `olhadrive-*` (ключі localStorage, CSS-класи, назви файлів). Домени/URL — не вигадувати, брати з цільового репо.
6. Перевірка в цілі: `npm run build`, `npm run lint`, `npm run test:e2e` (якщо є; локально з `CHROME_PATH=/opt/pw-browsers/chromium`). У `functions/` — `cd functions && npm test`, якщо змінено.
7. Коміт тим самим описом, що й у джерелі, + у кінці опису мітка `[з webid4 <sha7>]` або `[з webID4client <sha7>]` (за нею скрипт точно бачить портоване). Деплой за CLAUDE.md цілі (автодеплой у `main`; крупні зміни інтерфейсу — спершу превʼю `git push origin HEAD:preview`).
8. Звіт: які коміти портовано, які файли змінено, що пропущено і чому.

## Відповідність файлів — адмінка (webid4 → webOlhaDrive)

| webid4 | webOlhaDrive |
|---|---|
| `src/views/id4drive-*.jsx` | `src/views/olhadrive-*.jsx` (ті самі суфікси: admin-v5, bookings, chats, journal, queue, services, settings, stats, students, templates) |
| `src/views/schedule/modals.jsx` | `src/views/BookingModal.jsx`, `NewBookingModal.jsx`, `PersonalEventSheet.jsx`, `SlotOptionsSheet.jsx`, `DurPicker.jsx`, `LongTapMenu.jsx` — шукай компонент за назвою |
| `src/views/schedule/common.jsx`, `widgets.jsx` | `src/views/admin-shared.js` або всередині `olhadrive-admin-v5.jsx` |
| `src/views/schedule/monthCalendar.jsx` | всередині `olhadrive-admin-v5.jsx` (перевір grep) |
| `src/views/schedule/bookingPrice.js` | немає окремого файлу — ціна в `functions/pricing.js` / в адмінці (grep) |
| `src/shared/slotRules.js` (**автоген** з `functions/slotRules.js`) | `src/slotRules.js` (ручна копія) + `functions/slotRules.js` — правити **обидва** однаково |
| `src/shared/autoSlots.js`, `views/schedule/autoSlots.jsx` | немає (див. нижче) |
| — | `src/availability.js` (своє, лише OlhaDrive) |
| решта `src/*` (ui.jsx, theme.js, lang.js, wizardKit.jsx, settingsBar.jsx, hooks/…) | той самий шлях |
| `functions/index.js`, `pricing.js`, `slotReconcile.js` | той самий шлях |
| `database.rules.json` | той самий шлях — зміни правил показувати користувачу перед деплоєм |

Невідомий відповідник → `grep -rn "<назва функції/компонента>" /home/user/webOlhaDrive/src`.

## Відповідність файлів — клієнт (webID4client → webOlhaDriveClient)

| webID4client | webOlhaDriveClient |
|---|---|
| `src/shared/slotRules.js` (автоген з `webid4/functions/slotRules.js`) | `src/utils/slotRules.js` (ручна копія — синхронізувати з `webOlhaDrive/functions/slotRules.js`) |
| `src/pages/**`, `src/hooks/**`, `src/utils/**`, `src/styles/**` | той самий шлях |
| `MetalIcon.jsx`, `styles/metal-buttons.css`, `styles/palettes.css`, `pages/cabinet/SettingsTab.jsx`, `CalLegend.jsx`, `Hint.jsx`, `TestTab.css` | немає |
| — | `src/pages/PublicSchedule.jsx` (лише OlhaDrive) |
| `android/`, `ios/` (Capacitor) | немає — не портувати |

## Чого немає в OlhaDrive (не портувати без запиту)

- **Мультитенантність / SaaS**: OlhaDrive — ОДИН інструктор; UID адміна в коді — норма. Логіку вибору інструктора, реєстрації інструкторів, підписок — не переносити.
- Автослоти (`autoSlots`), синхронізація FindDrive (`finddrive*`), Google Calendar (`googleCalendar.js`, `syncAuth.js`).
- Теми/палітри «metal», вкладка налаштувань клієнта, тестова вкладка клієнта.
- Нативні застосунки Android/iOS.

## Відмінності інфраструктури

- OlhaDrive використовує App Check (`VITE_APPCHECK_SITE_KEY`) — не прибирати при перенесенні `firebase.js`.
- `webid4` має `prebuild: sync-shared.mjs`; в OlhaDrive його немає — спільні модулі синхронізуються вручну.
- `webOlhaDrive` має `scripts/lint-budget.cjs` (межа помилок ESLint у CI не росте) — не додавати нових lint-помилок.
- `src/version.js` не чіпати — версію ставить CI.

## Типові помилки

- Скопіювали файл цілком → затерли OlhaDrive-специфіку (App Check, PublicSchedule, availability). Переносити diff.
- Змінили `slotRules` лише в `functions/` → клієнт/адмінка OlhaDrive мають стару копію. Правити всі 3 місця: `webOlhaDrive/functions/slotRules.js`, `webOlhaDrive/src/slotRules.js`, `webOlhaDriveClient/src/utils/slotRules.js`.
- Залишили `id4drive-` у ключах localStorage → налаштування користувачів OlhaDrive «скидаються».
- Портували фічу, що спирається на autoSlots/finddrive → збірка падає на відсутньому імпорті.
