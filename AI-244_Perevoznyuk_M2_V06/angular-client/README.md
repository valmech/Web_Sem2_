# Angular-клієнт Forma

Клієнт фітнес-студії побудований зі standalone-компонентів. Angular Router керує каталогом, сторінкою заняття, редактором і невідомими адресами; сервіс `FitnessApiService` виконує HTTP-запити через `HttpClient`.

## Запуск

```bash
npm ci
npm start
```

Застосунок відкривається на `http://localhost:4200/`. Навчальний API запускається окремо на `http://127.0.0.1:4000/api`.

## Перевірки та production-збірка

```bash
npm test
npm run build
```

`npm test` запускає власні перевірки маршрутів, форми й API-сервісу з файлів `*.spec.ts`. Production-збірка містить окремий lazy chunk редактора.

## Структура

- `src/app/app.ts` — кореневий компонент із `RouterOutlet`.
- `src/app/app.routes.ts` — маршрути та guard, який попереджає про незбережені зміни.
- `src/app/studio-page.component.ts` і `app.html` — сторінка каталогу, деталей та записів.
- `src/app/fitness-api.service.ts` — типізовані HTTP-операції.
- `src/app/resource-editor.component.ts` — редактор і Reactive Form створення заняття.
- `src/app/resource-edit-form.component.ts` — Reactive Form редагування з перевіркою версії ресурсу.

У компонентах застосовуються Signals для стану екрана. Форми створення та редагування використовують Reactive Forms; дрібні фільтри каталогу лишаються template-driven. API є джерелом істини для занять і записів. Роль редактора — демонстраційна й не замінює серверну авторизацію.
