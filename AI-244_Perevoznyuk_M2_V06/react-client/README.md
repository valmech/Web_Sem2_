# React-клієнт Forma

Клієнт фітнес-студії створений на React і TypeScript. Маршрути працюють через React Router, клієнтські налаштування зберігаються у Redux Toolkit, а запити до навчального API — у RTK Query.

## Запуск

```bash
npm ci
npm run dev
```

Vite покаже локальну адресу застосунку. API має бути запущений окремо на `http://127.0.0.1:4000/api`.

## Перевірки та production-збірка

```bash
npm test
npm run lint
npm run build
```

`test` запускає власні перевірки Vitest у `src/shared/fitnessRules.test.ts`. `build` запускає перевірку TypeScript і збирає production-версію.

## Структура

- `src/App.tsx` — екрани каталогу, деталей, записів і редактора.
- `src/shared/api/contract.ts` — типи та низькорівневі HTTP-запити.
- `src/shared/api/fitnessApi.ts` — RTK Query endpoints і правила інвалідації кешу після мутацій.
- `src/shared/state/fitnessStore.ts` — Redux store та стан інтерфейсу (демо-роль і код клієнта).
- `src/features/ResourceEditor.tsx` — lazy-loaded створення, редагування й архівування занять.

API є джерелом істини для занять, записів і зведення. RTK Query кешує відповіді й оновлює пов’язані запити після створення, редагування, архівування або скасування запису. Демо-заголовок ролі не є справжньою авторизацією.
