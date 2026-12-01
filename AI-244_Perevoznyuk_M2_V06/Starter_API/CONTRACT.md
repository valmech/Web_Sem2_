# Контракт локального навчального API 1.0

Базова адреса: http://127.0.0.1:4000/api. Формат: JSON UTF-8. Цей контракт призначено для локальних вигаданих даних. Він не є production backend і не реалізує справжню авторизацію.

## 1. Моделі

**Category**: id: string, name: string.

**Resource**:

~~~json
{
  "id": "res-03",
  "categoryId": "cat-03",
  "title": "Навчальний ресурс",
  "description": "Опис",
  "priceMinor": 12500,
  "available": 7,
  "isActive": true,
  "version": 2,
  "tags": ["навчальний", "популярний"],
  "details": {"departureDate": "2026-12-03", "durationDays": 6}
}
~~~

Приклад details вище відповідає тільки варіанту 1. Назви полів у details є lowerCamelCase відповідниками двох полів модуля 1. Точну схему активного варіанта повертає meta.fields; перелік усіх варіантів збережено у variant_descriptors.json. Поля іншого варіанта та невідомі поля відхиляються.

**Request**:

~~~json
{
  "id": "req-000009",
  "resourceId": "res-03",
  "quantity": 2,
  "status": "Active",
  "unitPriceMinor": 12500,
  "totalMinor": 25000,
  "customerCode": "DEMO-001",
  "createdAt": "2026-12-01T08:00:00.000Z"
}
~~~

Статуси - тільки Active і Cancelled. Одна заявка стосується одного Resource. unitPriceMinor фіксується при створенні; подальша зміна ціни ресурсу не переписує старі заявки. totalMinor = quantity × unitPriceMinor.

## 2. Обмеження

- Числа - safe integers JSON, без дробів, NaN, Infinity чи числових рядків у body.
- priceMinor: 0..100000000; це ціна в копійках, відображення гривень виконує клієнт. Нуль дозволений.
- available: 0..10000; quantity: 1..10000. available - кількість вільних одиниць зараз. При PATCH цієї кількості available + сума активних резервів ресурсу не має перевищувати 10000.
- title: 2..120 символів; description: 0..2000; рядки очищуються trim.
- customerCode: 2..40 латинських літер, цифр, дефісів або підкреслень; лише вигаданий навчальний код.
- tags: 0..5 рядків; кожний після trim має 1..24 символи. Дублікати без урахування регістру відхиляються.
- details повинен містити рівно два поля активного варіанта з їхніми типами/межами. SKU у варіанті 2 унікальний без урахування регістру, у тому числі серед архівованих ресурсів.
- categoryId і resourceId повинні посилатися на існуючі записи. ID формату cat-01, res-01, req-000001; ID генерує API.
- Максимум 1000 ресурсів і 10000 заявок на один запуск; body - до 32 KiB. Цих меж достатньо для навчальної роботи.
- Idempotency-Key: 8..80 ASCII-символів, перший - літера або цифра; далі також дозволені крапка, дефіс, підкреслення і двокрапка. UUID підходить.

Невідомі body-поля, query parameters, дубльовані query parameters та невідповідні типи відхиляються з 400. API не мовчки ігнорує помилки назв.

## 3. DateOnly та DateTime

DateOnly передається як справжня календарна дата **YYYY-MM-DD**. Значення на кшталт 2026-02-30 відхиляється.

DateTime передається як ISO 8601 із секундами та обов'язковим Z або числовим offset: 2026-12-01T10:00:00+02:00. API нормалізує його до UTC, наприклад 2026-12-01T08:00:00.000Z. Час без offset відхиляється. createdAt також UTC. Додатковий timezone у body не потрібний.

dateFrom і dateTo - включні календарні межі YYYY-MM-DD. Для DateTime вони перевіряють UTC-день нормалізованого значення. Якщо потрібен один день, передайте однакові dateFrom/dateTo. dateAsc для DateTime сортує за моментом часу; для DateOnly - за календарною датою. У варіантах без дати ці параметри та dateAsc повертають 400 UNSUPPORTED_FILTER. Доступне поле вказано в meta.dateField.

## 4. Маршрути читання

| Метод і шлях | Результат |
|---|---|
| GET /meta | variant, title, labels, unit, fields, dateField, limits, seedBaseDate, timeZone, demoRole, filters |
| GET /categories | {items: Category[]} |
| GET /resources | {items: Resource[], total, page, pageSize} |
| GET /resources/:id | Resource, включно з архівованим записом |
| GET /requests | {items: Request[], total, page, pageSize} |
| GET /requests/:id | Request |
| GET /summary | resourceCount, activeResourceCount, availableUnits, activeRequestCount, cancelledRequestCount, reservedUnits, activeAmountMinor |

Усі GET підтримують delayMs=0..3000 і fail=500. Затримка відтворювана, штучна 500 має code DEMO_FAILURE; стан не змінюється. Не використовуйте ці параметри у фінальних звичайних URL клієнта.

### GET /resources: query parameters

| Параметр | Правило |
|---|---|
| q | Підрядок title або description, без урахування регістру; до 120 символів |
| categoryId | Точний ID існуючої категорії |
| minPriceMinor / maxPriceMinor | Включні цілі межі ціни; min ≤ max |
| minAvailable | Включний мінімум доступних одиниць |
| dateFrom / dateTo | Включні UTC-дати, описані вище; from ≤ to |
| extra | Підрядок серед рядкових представлень усіх details; до 120 символів |
| field + value | Пара параметрів: field - точне ім'я з meta.fields. Для string value шукається як підрядок без регістру; для integer/enum/date/datetime - точна рівність після перевірки типу і нормалізації. Обидва параметри обов'язкові разом. |
| sort | title (типово), priceAsc, priceDesc або dateAsc; при рівності - стабільний порядок ID |
| page | 1..1000000, типово 1; сторінка за межами даних повертає порожній items |
| pageSize | 1..100, типово 10 |
| includeInactive | true або false, типово false; true включає архівовані ресурси |

Усі фільтри поєднуються через AND. total - кількість після фільтрування до пагінації. Наприклад: /api/resources?categoryId=cat-01&minAvailable=2&sort=priceAsc&page=1&pageSize=8.

Для конкретного поля бренду: /api/resources?field=brand&value=Альфа. Таке поле є лише у відповідних варіантах. Для enum Difficulty значення має бути одним із Beginner, Intermediate, Advanced.

### GET /requests: query parameters

resourceId, status=Active|Cancelled, customerCode (точна рівність), sort=createdDesc|createdAsc (типово createdDesc), page, pageSize. За однакового часу ID є додатковим критерієм порядку. До них можна додати тільки загальні GET-параметри затримки/помилки.

## 5. Мутації

Для JSON body потрібен Content-Type: application/json. Службові поля id, version, unitPriceMinor, totalMinor, status і createdAt API обчислює сам; не передавайте їх при створенні.

| Метод і шлях | Body та поведінка |
|---|---|
| POST /resources | categoryId, title, priceMinor, available, details; необов'язкові description='', isActive=true, tags=[]; відповідь 201 Resource. Потрібен X-Demo-Role: editor. |
| PATCH /resources/:id | Обов'язковий expectedVersion і хоча б одне змінюване поле: categoryId, title, description, priceMinor, available, isActive, tags, details. details передається повним об'єктом із двома полями. При невідповідності version - 409 VERSION_CONFLICT; відповідь 200 Resource. Потрібен editor. |
| DELETE /resources/:id | Без body. Архівує isActive=false, фізично не видаляє. Якщо є активні заявки - 409 ACTIVE_REQUESTS. Повторне архівування не змінює version. Потрібен editor. |
| POST /requests | resourceId, quantity, customerCode. Обов'язковий Idempotency-Key. Перша успішна відповідь 201 Request; повтор тієї самої успішної операції з тим самим payload - 200 Request без нового резервування. |
| POST /requests/:id/cancel | Без body або {}. Скасовує Active і повертає quantity до available один раз. Повтор повертає 200 Cancelled без ще одного повернення. |
| POST /_demo/reset | Без body або {}. Відновлює початковий seed того самого варіанта, очищує заявки/ключі поточного запуску. Потрібен editor. |

Зміна isActive на false через PATCH також заборонена за наявності активних заявок. Архівований ресурс не можна резервувати. Створення заявки атомарно перевіряє available та зменшує його; при дефіциті - 409 INSUFFICIENT_AVAILABILITY без зміни стану. API працює в одному процесі; це не розподілена база даних.

version ресурсу збільшується після успішних PATCH, першого архівування, резервування і першого скасування заявки. Зміна resource.priceMinor не змінює ціну в уже створеній Request.

Idempotency-Key запам'ятовується тільки після успішного створення. Той самий ключ з іншим нормалізованим payload повертає 409 IDEMPOTENCY_CONFLICT. Повтор повертає поточне представлення первинно створеної заявки: якщо її вже скасували, status буде Cancelled; новий резерв не створюється. Заголовок відповіді Idempotency-Replayed: true позначає повтор. Після reset ключі можна використати знову, тому це лише локальний навчальний режим.

## 6. Помилки

~~~json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Перевірте поля запиту.",
    "fields": {"quantity": "Потрібне ціле число від 1 до 10000."}
  }
}
~~~

Коди HTTP: 400 - формат/валідація/невідомий параметр; 403 - демонстраційна роль або недозволений Origin/Host; 404 - запис чи маршрут не знайдено; 405 - метод не підтримано; 409 - бізнес-конфлікт; 413 - завеликий body; 415 - не JSON; 500 - явно запитаний демонстраційний збій або внутрішня помилка.

## 7. CORS і локальне використання

Дозволені тільки HTTP origins виду http://localhost:порт або http://127.0.0.1:порт. Сервер слухає 127.0.0.1. Інші Origin і Host відхиляються; wildcard та credentials не використовуються. Дозволені заголовки Content-Type, X-Demo-Role, Idempotency-Key. Запити термінала без Origin дозволені з локальним Host.

X-Demo-Role - заголовок, який клієнт може підробити. Він демонструє обробку 403, а не справжній захист. Не використовуйте реальні персональні дані, не публікуйте цей сервер і не називайте приховану кнопку механізмом серверної авторизації.
