ГОТОВЫЙ BACKEND-ПАКЕТ ДЛЯ WIDGET + ADMIN

Что это:
- Node.js + Express backend
- SQLite база данных
- real API для виджета и админки
- хранит заявки и историю сообщений

Что умеет:
- POST /api/chat/message
- GET /api/admin/leads
- GET /api/admin/leads/:id
- PATCH /api/admin/leads/:id/status
- GET /api/admin/conversations/:sessionId/messages
- GET /api/health
- GET /widget.js
- GET /widget.css

ВАЖНО
Текущий обычный shared hosting REG.RU для статического сайта не подходит для запуска Node.js backend.
Нормальные варианты:
1) Render / Railway / другой внешний Node-хостинг
2) REG Cloud/VPS с Node.js

МИНИМУМ ДЕЙСТВИЙ (рекомендовано)
A. Залить эту папку в отдельный GitHub-репозиторий.
B. На Render создать Web Service из этого репозитория.
C. На Render задать env:
   CORS_ORIGINS=https://ВАШ-ДОМЕН
D. После деплоя открыть /api/health
E. В admin.html нажать кнопку API и вставить URL backend.
F. На сайте открыть главную — виджет будет использовать тот же URL, если он уже сохранён в localStorage ключом crm_backend_base_url.

Если хотите красивый адрес api.ваш-домен:
- добавьте custom domain в Render/Railway
- в REG.RU создайте CNAME для поддомена api на адрес, который даст хостинг backend.

ENV пример:
PORT=3000
CORS_ORIGINS=https://ваш-домен
DB_PATH=./chat.db

Проверка:
1. backend-url/api/health
2. сайт -> пройти виджет до конца
3. домен/admin.html -> новая заявка появилась
4. открыть карточку -> есть история переписки
5. сменить статус -> сохраняется
