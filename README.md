# Reliq

Монорепозиторий сервиса Reliq: интерактивное приложение для мониторинга железнодорожной инфраструктуры и публичный SaaS-сайт.

## Структура

- `reliq/` — React + Vite + TypeScript приложение для `app.reliq.ru`.
- `reliq-site/` — лендинг Reliq для `reliq.ru`.

## Локальный запуск

```bash
cd reliq
npm install
npm run dev
```

```bash
cd reliq-site
npm install
npm run dev
```

## Production-сборка

```bash
cd reliq
npm run build
```

```bash
cd reliq-site
npm run build
```

Результат сборки приложения и сайта находится в соответствующих папках `dist/` и не коммитится в Git. На Timeweb можно настроить два проекта из одного репозитория: `reliq/dist` для `app.reliq.ru` и `reliq-site/dist` для `reliq.ru`.
