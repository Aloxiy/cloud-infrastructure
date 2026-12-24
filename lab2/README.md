# ЛР №2. Мониторинг Orders API

Локальная заглушка заказов «ТехноМаркет». Docker Compose поднимает FastAPI, Prometheus, Grafana, Loki/Promtail, Jaeger, Alertmanager и локальный webhook-приёмник. Конфигурации источников и RED-дашборда Grafana сохранены в репозитории.

## Запуск

Требуется Docker с Compose v2, Linux-контейнеры (в Windows — Docker Desktop/WSL2), доступ к registry и свободные локальные порты.

```bash
cd lab2
docker compose config --quiet
docker compose up -d --build
docker compose ps
```

Сеть создаётся Compose автоматически. Все опубликованные порты привязаны к 127.0.0.1.

| Интерфейс | Адрес |
|---|---|
| Orders API | http://localhost:18000 |
| Grafana (учебный логин admin/admin) | http://localhost:13000 |
| Prometheus | http://localhost:19090 |
| Alertmanager | http://localhost:19093 |
| Jaeger | http://localhost:16686 |

Использовать только локально: пароль тестовый, Loki без аутентификации, Promtail читает Docker API для логов одного учебного контейнера. Не публиковать сервисы в общедоступной сети.

## Проверка

1. В Prometheus проверить состояние target orders-api. В Grafana открыть папку «ТехноМаркет» и RED-дашборд.
2. Провоцировать ошибки, задержки и нагрузку со страницы Orders API; дождаться заполнения окон rate и порога for: 30s.
3. В Grafana Explore выбрать Loki, фильтр `{container="orders-api"} | json`, найти order_failed и trace_id. В Jaeger проверить медленный и ошибочный трейсы и связь по trace_id.
4. В Alertmanager зафиксировать срабатывания трёх правил; дополнительно `docker compose logs alert-webhook`.
5. Сохранить скриншоты в screenshots/ и обновить [отчёт](report.md). После сдачи можно остановить контейнеры командой `docker compose down` (тома сохраняются).

**Статус:** конфигурации подготовлены; успешный запуск и показания именно на текущем стенде ещё необходимо подтвердить.
