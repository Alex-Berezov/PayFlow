# PayFlow — Сервис приёма платежей

Небольшой сервис для создания счетов (invoices), приёма webhook-уведомлений от платёжной системы и зачисления средств мерчантам.

## Технологический стек

- **Node.js** + **TypeScript** (strict mode)
- **Express** — HTTP-фреймворк
- **MongoDB** (Mongoose) — хранение счетов и мерчантов
- **Redis** (ioredis) — хранение nonce для защиты от replay-атак
- **Jest** + **Supertest** — тестирование
- **Decimal.js** — точные денежные вычисления

## Как запустить

### Требования

- Node.js >= 18
- MongoDB (запущенный локально или удалённо)
- Redis (запущенный локально или удалённо)

### Установка

```bash
# Клонировать репозиторий
git clone <repo-url>
cd PayFlow

# Установить зависимости
npm install

# Скопировать и настроить переменные окружения
cp .env.example .env
# Отредактировать .env при необходимости
```

### Наполнение тестовыми данными

```bash
npm run seed
```

Создаёт трёх тестовых мерчантов:
| merchantId | Название | Комиссия |
|---|---|---|
| merchant-001 | Test Shop | 5% |
| merchant-002 | Premium Store | 3.5% |
| merchant-003 | Budget Market | 7% |

### Запуск сервера

```bash
# Режим разработки (через ts-node)
npm run dev

# Или сборка + запуск
npm run build
npm start
```

Сервер стартует на порту `3000` (настраивается через `PORT` в `.env`).

## Как прогнать тесты

```bash
# Запуск всех тестов
npm test

# С подробным выводом
npm run test:verbose
```

Тесты используют **mongodb-memory-server** (in-memory MongoDB) и моки Redis — внешние зависимости не требуются.

## API Endpoints

### POST /invoice — Создание счёта

**Тело запроса:**
```json
{
  "amount": 10000,
  "currency": "RUB",
  "merchantId": "merchant-001"
}
```

> `amount` — сумма в минорных единицах (копейки/центы), целое число > 0.

**Ответ (201):**
```json
{
  "success": true,
  "data": {
    "invoiceId": "550e8400-e29b-41d4-a716-446655440000",
    "amount": 10000,
    "currency": "RUB",
    "merchantId": "merchant-001",
    "feePercent": 5,
    "fee": 500,
    "amountToReceive": 9500,
    "status": "pending"
  }
}
```

### GET /invoice/:id — Получение статуса счёта

**Ответ (200):**
```json
{
  "success": true,
  "data": {
    "invoiceId": "550e8400-e29b-41d4-a716-446655440000",
    "amount": 10000,
    "currency": "RUB",
    "merchantId": "merchant-001",
    "feePercent": 5,
    "fee": 500,
    "amountToReceive": 9500,
    "status": "paid",
    "createdAt": "2024-01-01T00:00:00.000Z",
    "updatedAt": "2024-01-01T00:01:00.000Z"
  }
}
```

### POST /webhook — Приём webhook от платёжной системы

**Заголовки (обязательные):**
- `X-Signature` — HMAC-SHA256 подпись тела запроса
- `X-Timestamp` — Unix timestamp в миллисекундах
- `X-Nonce` — уникальный идентификатор запроса

**Тело запроса:**
```json
{
  "invoiceId": "550e8400-e29b-41d4-a716-446655440000",
  "status": "paid"
}
```

`status` может быть `"paid"` или `"failed"`.

**Как сформировать подпись:**
```javascript
const crypto = require('crypto');

const timestamp = Date.now().toString(); // X-Timestamp заголовок
const nonce = 'some-unique-string';     // X-Nonce заголовок
const body = JSON.stringify({ invoiceId: '...', status: 'paid' });

const signaturePayload = `${timestamp}.${nonce}.${body}`;
const signature = crypto
  .createHmac('sha256', WEBHOOK_SECRET)
  .update(signaturePayload)
  .digest('hex');
```

**Ответ (200):**
```json
{
  "success": true,
  "data": {
    "invoiceId": "550e8400-e29b-41d4-a716-446655440000",
    "previousStatus": "pending",
    "currentStatus": "paid",
    "updated": true
  }
}
```

### GET /health — Health-check

**Ответ (200):**
```json
{ "status": "ok" }
```

## Принятые допущения и архитектурные решения

### Денежные расчёты
- **Минорные единицы**: все суммы передаются и хранятся в копейках/центах как целые числа. Это исключает проблемы с плавающей точкой JavaScript (IEEE 754).
- **Decimal.js**: для промежуточных вычислений (расчёт комиссии) используется библиотека точной арифметики.
- **Округление комиссии вверх** (`ceil`): при дробном результате комиссия округляется в пользу платформы.

### Идемпотентность webhook
- **Атомарное обновление**: `findOneAndUpdate({ invoiceId, status: 'pending' }, { status })` — только один запрос может изменить статус с `pending` на `paid`/`failed`. Это гарантирует, что зачисление произойдёт **ровно один раз**, даже при конкурентных webhook-запросах.
- Повторные webhook-запросы получают `{ updated: false }` — бизнес-логика не выполняется повторно.

### Безопасность
- **HMAC-SHA256** — подпись формируется на основе сквозного payload (`timestamp + "." + nonce + "." + body`), что гарантирует неизменяемость времени, одноразового токена (nonce) и тела запроса (защита от replay-атак и обхода проверки подписи).
- **`crypto.timingSafeEqual`** — timing-safe сравнение подписей для защиты от timing-атак.
- **Timestamp validation** — отклонение запросов старше 5 минут (настраиваемо).
- **Nonce uniqueness** — через Redis `SETNX` с TTL, предотвращает повторную обработку одного и того же webhook.

### Конкурентность
- Атомарный `findOneAndUpdate` с фильтром по текущему статусу обеспечивает корректное поведение при одновременных запросах без необходимости в распределённых блокировках.

## Что можно доделать

- **Rate limiting** — ограничение частоты запросов для защиты от DDoS
- **Структурированное логирование** — Winston или Pino вместо `console.log`
- **Swagger/OpenAPI** — автоматическая документация API
- **Индексы MongoDB** — составные индексы для оптимизации запросов
- **Graceful shutdown** — корректное завершение при SIGTERM
- **Retry-механизм** — повторная отправка webhook при ошибках
- **Docker Compose** — для удобного запуска MongoDB + Redis + App
