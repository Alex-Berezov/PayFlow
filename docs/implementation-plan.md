# PayFlow — План реализации

Сервис приёма платежей: создание счетов, обработка webhook-уведомлений от платёжной системы, зачисление средств.

## Стек

- **Runtime**: Node.js + TypeScript
- **Framework**: Express
- **Database**: MongoDB (Mongoose)
- **Cache/Idempotency**: Redis
- **Тесты**: Jest + Supertest

> [!NOTE]
> TypeScript выбран для повышения читаемости и надёжности кода — типизация помогает избежать ошибок в денежных расчётах.

---

## Фаза 0 — Инициализация проекта

### Задача 0.1 — Инициализация npm-проекта и установка зависимостей

- `npm init -y`
- Установить production-зависимости: `express`, `mongoose`, `redis`, `dotenv`, `decimal.js`
- Установить dev-зависимости: `typescript`, `ts-node`, `@types/express`, `@types/node`, `jest`, `ts-jest`, `@types/jest`, `supertest`, `@types/supertest`, `mongodb-memory-server`
- Создать `tsconfig.json` с настройками (`strict: true`, `outDir: dist`, `rootDir: src`)
- Добавить npm-скрипты: `dev`, `build`, `start`, `test`

### Задача 0.2 — Структура папок и точка входа

Создать структуру:
```
src/
├── app.ts              # Express app (без listen — для тестов)
├── server.ts           # Точка входа, запуск listen
├── config/
│   └── index.ts        # Конфигурация из env-переменных
├── models/
├── routes/
├── controllers/
├── middlewares/
├── services/
├── utils/
└── types/
```

### Задача 0.3 — Конфигурация и подключение к базам

- `src/config/index.ts` — загрузка переменных окружения (`MONGO_URI`, `REDIS_URL`, `PORT`, `WEBHOOK_SECRET`)
- `src/config/db.ts` — подключение к MongoDB через Mongoose
- `src/config/redis.ts` — подключение к Redis
- `.env.example` — шаблон переменных окружения
- `.gitignore` — node_modules, dist, .env

---

## Фаза 1 — Модели данных

### Задача 1.1 — Модель Invoice

Файл: `src/models/Invoice.ts`

```typescript
{
  invoiceId: string,           // UUID v4
  amount: number,              // Сумма счёта (хранится в минорных единицах — копейки/центы)
  currency: string,            // Валюта (ISO 4217)
  merchantId: string,          // ID мерчанта
  feePercent: number,          // Процент комиссии на момент создания
  fee: number,                 // Рассчитанная комиссия (минорные единицы)
  amountToReceive: number,     // Сумма к зачислению (минорные единицы)
  status: 'pending' | 'paid' | 'failed',
  createdAt: Date,
  updatedAt: Date,
}
```

> [!IMPORTANT]
> Все денежные суммы хранятся в **минорных единицах** (копейки/центы) как целые числа, чтобы избежать проблем с плавающей точкой. Для промежуточных расчётов используется `Decimal.js`.

### Задача 1.2 — Модель Merchant (seed-данные)

Файл: `src/models/Merchant.ts`

```typescript
{
  merchantId: string,
  name: string,
  feePercent: number,     // Процент комиссии (например, 5 = 5%)
}
```

- Создать seed-скрипт `src/scripts/seed.ts` для наполнения тестового мерчанта

---

## Фаза 2 — Создание счёта (POST /invoice)

### Задача 2.1 — Сервис расчёта комиссии

Файл: `src/services/invoiceService.ts`

- Функция `calculateFee(amount: number, feePercent: number)` → `{ fee, amountToReceive }`
- Использовать `Decimal.js` для точных вычислений
- Округление: `fee` округляется вверх (в пользу платформы), `amountToReceive = amount - fee`

### Задача 2.2 — Валидация входных данных

Файл: `src/middlewares/validate.ts`

- Валидировать `amount` (число > 0, целое — в минорных единицах)
- Валидировать `currency` (непустая строка)
- Валидировать `merchantId` (непустая строка)
- Возвращать 400 с описанием ошибки при невалидных данных

### Задача 2.3 — Контроллер и маршрут POST /invoice

Файлы:
- `src/controllers/invoiceController.ts`
- `src/routes/invoiceRoutes.ts`

Логика:
1. Принять `amount`, `currency`, `merchantId`
2. Найти мерчанта, получить `feePercent` (404 если не найден)
3. Рассчитать `fee` и `amountToReceive`
4. Сгенерировать `invoiceId` (UUID v4)
5. Сохранить Invoice в MongoDB со статусом `pending`
6. Вернуть `201` с `{ invoiceId, amount, fee, amountToReceive, currency, status }`

---

## Фаза 3 — Получение статуса (GET /invoice/:id)

### Задача 3.1 — Контроллер и маршрут GET /invoice/:id

Файлы:
- Дополнить `src/controllers/invoiceController.ts`
- Дополнить `src/routes/invoiceRoutes.ts`

Логика:
1. Найти Invoice по `invoiceId`
2. Вернуть 404 если не найден
3. Вернуть `200` с данными счёта

---

## Фаза 4 — Webhook (POST /webhook)

### Задача 4.1 — Проверка HMAC-подписи

Файл: `src/middlewares/verifySignature.ts`

- Извлечь `X-Signature`, `X-Timestamp`, `X-Nonce` из заголовков
- Вычислить HMAC-SHA256 от raw body с использованием `WEBHOOK_SECRET`
- Сравнить подписи с использованием `crypto.timingSafeEqual` (защита от timing-атак)
- При несовпадении — `401 Unauthorized`

> [!IMPORTANT]
> Для доступа к raw body необходимо настроить `express.raw()` или сохранить raw body в middleware до парсинга JSON.

### Задача 4.2 — Защита от replay-атак (timestamp + nonce)

Файл: дополнить `src/middlewares/verifySignature.ts`

- Проверить `X-Timestamp`: отклонить запросы старше 5 минут (настраиваемый порог)
- Проверить `X-Nonce`: проверить уникальность через Redis (`SETNX` с TTL = 5 минут)
- Если nonce уже использован — `409 Conflict` (или `401`)

### Задача 4.3 — Сервис обработки webhook

Файл: `src/services/webhookService.ts`

- Функция `processWebhook(invoiceId, status)`
- Загрузить Invoice из MongoDB
- Если уже в финальном статусе (`paid` / `failed`) — вернуть текущий статус (идемпотентность)
- Обновить статус атомарно: `findOneAndUpdate({ invoiceId, status: 'pending' }, { status })`
  - Условие `status: 'pending'` обеспечивает защиту от конкурентных запросов — только один запрос сможет обновить статус
- Вернуть обновлённый Invoice

> [!IMPORTANT]
> Атомарное обновление через `findOneAndUpdate` с фильтром по текущему статусу гарантирует, что зачисление произойдёт **ровно один раз**, даже при конкурентных webhook-запросах.

### Задача 4.4 — Контроллер и маршрут POST /webhook

Файлы:
- `src/controllers/webhookController.ts`
- `src/routes/webhookRoutes.ts`

Цепочка middleware: `verifySignature` → `webhookController`

---

## Фаза 5 — Обработка ошибок и финализация сервера

### Задача 5.1 — Глобальная обработка ошибок

Файл: `src/middlewares/errorHandler.ts`

- Централизованный error handler для Express
- Логирование ошибок
- Возврат стандартизированных JSON-ответов `{ error: { code, message } }`

### Задача 5.2 — Сборка приложения

Файл: `src/app.ts`

- Подключить все маршруты (`/invoice`, `/webhook`)
- Подключить middleware (JSON parser, error handler)
- Экспортировать `app` для использования в тестах

Файл: `src/server.ts`

- Подключиться к MongoDB и Redis
- Запустить `app.listen()`

---

## Фаза 6 — Тесты

### Задача 6.1 — Настройка тестового окружения

Файлы:
- `jest.config.ts` — конфигурация Jest для TypeScript
- `src/__tests__/setup.ts` — глобальный setup: `mongodb-memory-server` для in-memory MongoDB, мок Redis

### Задача 6.2 — Юнит-тесты: расчёт комиссии

Файл: `src/__tests__/unit/feeCalculation.test.ts`

Кейсы:
- Корректный расчёт fee и amountToReceive для целых значений
- Корректное округление при дробных результатах
- amount = 0 или отрицательное — ошибка
- Большие суммы — проверка точности

### Задача 6.3 — Юнит-тесты: проверка подписи

Файл: `src/__tests__/unit/signature.test.ts`

Кейсы:
- Валидная подпись — проходит
- Невалидная подпись — отклоняется
- Отсутствие заголовков — отклоняется
- Устаревший timestamp — отклоняется

### Задача 6.4 — Интеграционные тесты: POST /invoice

Файл: `src/__tests__/integration/invoice.test.ts`

Кейсы:
- Успешное создание счёта — 201, корректные суммы
- Несуществующий мерчант — 404
- Невалидные данные — 400

### Задача 6.5 — Интеграционные тесты: POST /webhook

Файл: `src/__tests__/integration/webhook.test.ts`

Кейсы:
- Успешная оплата — статус меняется на `paid`
- Повторный webhook — идемпотентность, статус не меняется
- Невалидная подпись — 401
- Replay-атака (старый timestamp) — отклонение
- Повторный nonce — отклонение
- Несуществующий invoiceId — 404

### Задача 6.6 — Интеграционные тесты: GET /invoice/:id

Файл: `src/__tests__/integration/getInvoice.test.ts`

Кейсы:
- Получение существующего счёта — 200
- Несуществующий счёт — 404

---

## Фаза 7 — Документация

### Задача 7.1 — README.md

- Описание проекта
- Как запустить (requirements: Node.js, MongoDB, Redis)
- Как прогнать тесты
- Описание API endpoints
- Принятые допущения и архитектурные решения:
  - Суммы в минорных единицах
  - Decimal.js для расчётов
  - Атомарное обновление для идемпотентности
  - Redis для nonce-проверки
  - Timing-safe сравнение подписей
- Что можно доделать (если не хватило времени):
  - Rate limiting
  - Логирование (Winston/Pino)
  - Индексы MongoDB для производительности
  - Health-check endpoint
  - Swagger/OpenAPI документация

---

## Порядок выполнения (сводка)

| Фаза | Название | Задачи | Зависит от |
|------|----------|--------|------------|
| 0 | Инициализация проекта | 0.1, 0.2, 0.3 | — |
| 1 | Модели данных | 1.1, 1.2 | Фаза 0 |
| 2 | POST /invoice | 2.1, 2.2, 2.3 | Фаза 1 |
| 3 | GET /invoice/:id | 3.1 | Фаза 1 |
| 4 | POST /webhook | 4.1, 4.2, 4.3, 4.4 | Фаза 1 |
| 5 | Обработка ошибок и сборка | 5.1, 5.2 | Фазы 2–4 |
| 6 | Тесты | 6.1–6.6 | Фаза 5 |
| 7 | Документация | 7.1 | Фаза 6 |

> [!TIP]
> Фазы 2, 3, 4 можно выполнять параллельно, так как они независимы друг от друга и зависят только от Фазы 1.

---

## Ключевые архитектурные решения

### Денежные расчёты
- Все суммы хранятся и передаются в **минорных единицах** (центы/копейки) как целые числа
- Для промежуточных вычислений используется **Decimal.js** для избежания ошибок IEEE 754

### Идемпотентность webhook
- **Атомарное обновление** MongoDB: `findOneAndUpdate({ status: 'pending' })` — гарантирует, что только один запрос изменит статус
- **Redis nonce** — дополнительный слой защиты от дублей

### Безопасность
- **HMAC-SHA256** подпись тела запроса
- **`crypto.timingSafeEqual`** — защита от timing-атак
- **Проверка timestamp** — защита от replay-атак (окно 5 минут)
- **Уникальность nonce** через Redis с TTL
