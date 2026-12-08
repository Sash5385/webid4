---
name: deploy-checklist
description: Чекліст перед деплоєм ID4Drive / OlhaDrive (webid4, webOlhaDrive, webID4client, webOlhaDriveClient) — тести, lint, e2e, правила БД, превʼю для великих змін інтерфейсу, перевірка версії після деплою. Використовуй перед кожним пушем у прод-гілку, на «задеплой», «викати», «в прод».
---

# Чекліст деплою

## 0. Куди і що деплоїться

| Репо | Прод-гілка | Що деплоїть CI (`deploy.yml`) | Гейти в CI |
|---|---|---|---|
| `webid4` | `master` | hosting:admin **+ усі functions** | tests + e2e (аварійно `skip_e2e` вручну) |
| `webOlhaDrive` | `main` | hosting:admin + functions; **правила БД — автоматично, якщо змінено** | unit + tests + e2e |
| `webID4client` | `main` | hosting (+ debug APK) | lint + tests (e2e немає) |
| `webOlhaDriveClient` | `main` | hosting | e2e (lint + tests у deploy) |

Правила БД у `webid4` деплояться **лише вручну** (workflow «deploy-rules», `workflow_dispatch`) — нагадати користувачу, якщо змінено `database.rules.json`.

## 1. Тип зміни

- **Дрібний фікс** → одразу в прод (автодеплой, не питати «Деплоїти?»).
- **Крупна зміна інтерфейсу** (новий екран, навігація, майстер, перебудова розділу) — лише адмінки `webid4`/`webOlhaDrive`:
  `git push origin HEAD:preview` → посилання в Summary workflow «Preview» → у прод **лише після «ок» користувача**.
  Превʼю працює з РЕАЛЬНОЮ базою — дії в ньому справжні.
- **Зміни БД / правил / functions / бронювання / календаря** → показати diff і ризики, отримати підтвердження.

## 2. Локальні перевірки (у репо, що змінювали)

```bash
npm run build          # обов'язково
npm run lint           # webOlhaDrive: також npm run lint:budget — помилок не більше межі
npm test               # webid4, обидва клієнти; webOlhaDrive: npm run test:unit
cd functions && npm test   # якщо змінено functions/ (адмінки)
CHROME_PATH=/opt/pw-browsers/chromium npm run test:e2e   # адмінки і webOlhaDriveClient; один сценарій: E2E_ONLY=<назва>
```
`npm run type-check` у проєктах немає — TypeScript не використовується.

## 3. Ручна перевірка (за потреби)

- Інтерфейс змінено → скріншоти: `npm run dev`, `node scripts/shots.cjs http://localhost:5173` (адмінки), переглянути `shots/`; ширина 320px.
- Бронювання/календар змінено → пройти сценарії: створення, перенос (у т.ч. перетягуванням), скасування, повторний запис, урок «завтра»/північ (часова зона Києва).
- `slotRules` змінено → синхронні всі копії (у webid4 — `prebuild` сам; в OlhaDrive — вручну, див. скіл `port-to-olhadrive`).
- `src/version.js` **не змінювати** (крім `APP_CRITICAL` для термінового оновлення).

## 4. Пуш

```bash
git add -A && git commit -m "<опис українською>"
git push -u origin <робоча-гілка>
git checkout <прод-гілка> && git pull --rebase origin <прод-гілка>
git merge <робоча-гілка> --no-edit && git push origin <прод-гілка>
git checkout <робоча-гілка>
```
Без `--force`, без `reset --hard`. Конфлікт у злитті — зупинитись і показати користувачу.

## 5. Після деплою

- Статус: `gh api "repos/Sash5385/<репо>/actions/runs?branch=<прод-гілка>&per_page=3" --jq '.workflow_runs[]|[.name,.status,.conclusion,.html_url]|@tsv'`
- Впав → `gh api repos/Sash5385/<репо>/actions/runs/<id>/jobs --jq '.jobs[]|select(.conclusion=="failure")|.name'`, розібрати, полагодити, не пропускати тести.
- Версія в UI (`vДД.ММ.N`) — у Налаштуваннях адмінки / вкладці Профіль клієнта; або `https://<сайт>/version.json`.

## 6. Звіт користувачу

Що задеплоєно (репо, коміт), статус CI, нова версія, що перевірити руками, чи треба портувати в OlhaDrive (скіл `port-to-olhadrive`).
