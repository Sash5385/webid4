# claudeRead — розклад ID4Drive для Claude, лише читання

Що віддає: найближчі уроки або розклад за період — дата, час, тривалість, статус, ім'я учня, послуга.
Без телефонів, оплат і токенів. Запису в базу немає (перевіряє тест `claudeRead.test.js`).

## 1. Ключ (один раз, перед злиттям у master)

Без секрету деплой функцій упаде, тому спершу секрет.

PowerShell (64 випадкові символи):

```powershell
(New-Guid).Guid.Replace("-","") + (New-Guid).Guid.Replace("-","")
```

```powershell
firebase functions:secrets:set CLAUDE_READ_KEY --project id4drive-booking-44182
```

Вставити ключ, коли спитає. У чат ключ не надсилати.

## 2. Підключення в Claude

claude.ai → Налаштування → Конектори → Додати власний конектор → адреса:

```
https://europe-west1-id4drive-booking-44182.cloudfunctions.net/claudeRead/mcp/<ключ>
```

Інструменти: `next_lessons` (count 1–20) і `schedule` (from YYYY-MM-DD, days 1–31).

## 3. Напряму (для перевірки)

```bash
curl -H "Authorization: Bearer <ключ>" "https://europe-west1-id4drive-booking-44182.cloudfunctions.net/claudeRead?view=next&count=3"
```

## Захист

- ключ порівнюється за сталий час; після 5 невірних ключів за 15 хв — пауза 15 хв;
- 30 запитів за хвилину, один екземпляр функції;
- щоб відкликати: новий ключ через `secrets:set` і повторний деплой функцій.
- адреса з ключем може потрапити в журнали запитів Google Cloud цього ж проєкту.
