# Лаба 2 — Полный мониторинг сервиса «ТехноМаркет: Orders»

## Что это

Продолжение Лабы 1: для сервиса заказов из интернет-магазина электроники «ТехноМаркет» поднят полный стек observability — метрики, логи, трейсы и алерты.

## Что поднято

| Компонент | Роль | Порт |
|-----------|------|------|
| `orders-api` | Заглушка сервиса на FastAPI | 8000 |
| `prometheus` | Сбор метрик (pull-модель) | 9090 |
| `grafana` | Визуализация метрик и логов | 3000 |
| `loki` | Хранилище логов | 3100 |
| `promtail` | Агент сбора логов с Docker-контейнеров | — |
| `jaeger` | Хранилище и UI трейсов (OTLP) | 16686, 4317, 4318 |
| `alertmanager` | Маршрутизация и рассылка алертов | 9093 |
| `alert-webhook` | Приёмник алертов (stdout) | — |
| `node-exporter` | Метрики хоста (CPU, память, диск) | 9100 |

Всё развёрнуто через Docker Compose на Debian VM. Сервисы общаются через общую Docker-сеть `monitoring-net`. Порты слушают `127.0.0.1` и доступны с ноутбука через SSH-туннель (см. раздел «Как запустить»).

## Что делает сервис-заглушка

| Маршрут | Поведение |
|---|---|
| `GET /` | HTML-страница с тремя кнопками: «Создать ошибку», «Создать задержку», «Нагрузка» |
| `GET /api/catalog` | Каталог товаров |
| `POST /api/orders` | Создать заказ (успешно) |
| `GET /api/orders/{id}` | Статус заказа |
| `POST /api/orders/fail` | 500, error-спан `create-error`, `orders_created_total{status="failed"}++` |
| `POST /api/orders/slow` | 2.5 с во вложенном спане `slow-dependency` |
| `POST /api/orders/load` | 50 параллельных запросов к `/api/catalog` |
| `GET /metrics` | Метрики Prometheus |
| `GET /health` | Health check |

## Метрики и дашборд (RED)

Дашборд построен по методологии **RED** (Rate, Errors, Duration):

| Панель | Запрос | Что показывает |
|--------|--------|----------------|
| RPS | `sum(rate(http_requests_total{job="orders-api", handler!="/metrics", handler!="/health"}[1m]))` | Интенсивность запросов |
| Error rate (5xx) | `sum(rate(http_requests_total{job="orders-api", status="5xx"}[5m])) / sum(rate(http_requests_total{job="orders-api", handler!="/metrics", handler!="/health"}[5m]))` | Доля ошибок 5xx |
| Latency p95 | `histogram_quantile(0.95, sum(rate(http_request_duration_seconds_bucket{job="orders-api", handler!="/metrics", handler!="/health"}[5m])) by (le))` | 95-й перцентиль времени ответа |
| Orders created by status | `sum(rate(orders_created_total{job="orders-api"}[5m])) by (status)` | Скорость создания заказов по статусу |

Почему RED: Rate, Errors, Duration покрывают пользовательский опыт сервиса, обрабатывающего запросы. Для инфраструктуры (хост) поднят `node-exporter` как задел под USE-панели.

## Логи

`structlog` пишет JSON в stdout:

```json
{"ts":"2025-01-15T10:00:00Z","level":"error","event":"order_failed","trace_id":"a1b2c3d4..."}
```

Promtail собирает логи Docker-контейнеров через `docker_sd_configs` и отправляет в Loki. В Grafana → Explore → Loki:

```logql
{container="orders-api"} | json | event != ""
{container="orders-api"} | json | level = "error"
```

`trace_id` связывает лог и трейс: по нему из лога находится тот же трейс в Jaeger.

## Трейсы

FastAPI авто-инструментируется OpenTelemetry — на каждый HTTP-запрос создаётся корневой спан. В `/api/orders/slow` создаётся дочерний спан `slow-dependency` (~2.5 с). В `/api/orders/fail` спан помечается `Status(StatusCode.ERROR)` — Jaeger подсвечивает его красным. Экспорт по OTLP HTTP на `jaeger:4318/v1/traces`.

## Алерты

Три правила в `prometheus/alerts.yml`.

### 1. `OrdersHighErrorRate` — доля 5xx > 5% за 5m, `for: 30s`

```promql
sum(rate(http_requests_total{job="orders-api", status="5xx"}[5m]))
/
sum(rate(http_requests_total{job="orders-api", handler!="/metrics", handler!="/health"}[5m])) > 0.05
```

**Что ловит.** Системную деградацию: больше 5% запросов падают. Не единичную ошибку.
**Чем грозит.** Пользователи не могут оформить заказ, теряем деньги. **SEV1/SEV2.**
**Почему порог 5%.** Достаточно низко, чтобы заметить рано, но достаточно высоко, чтобы не шуметь на единичных ошибках. Служебные эндпоинты исключены из знаменателя.
**Провокация.** Нажать «Создать ошибку» 15–20 раз; подождать 40–60 секунд.

### 2. `OrdersHighLatencyP95` — p95 > 0.3s за 5m, `for: 30s`

```promql
histogram_quantile(0.95,
  sum(rate(http_request_duration_seconds_bucket{job="orders-api", handler!="/metrics", handler!="/health"}[5m])) by (le)
) > 0.3
```

**Что ловит.** Медленные ответы для заметной доли пользователей.
**Чем грозит.** UX страдает, клиенты уходят. **SEV3**, при затягивании — SEV2.
**Почему p95, а не среднее.** Среднее скрывает «хвост» медленных запросов.
**Провокация.** Нажать «Создать задержку» 10–15 раз (без «Нагрузки», чтобы быстрые запросы не разбавляли p95); подождать 40–60 секунд.

### 3. `OrdersTrafficBurst` — RPS > 0.5 за 1m, `for: 30s`

```promql
sum(rate(http_requests_total{job="orders-api", handler!="/metrics", handler!="/health"}[1m])) > 0.5
```

**Что ловит.** Резкий рост интенсивности запросов.
**Чем грозит.** DDoS, баг в клиенте, перегрузка сервиса. **SEV2.**
**Провокация.** Нажать «Нагрузка» (50 запросов к `/api/catalog` → ~0.83 rps в минутном окне); подождать 40–60 секунд.

---

## Скриншоты

Скриншоты снимаются **с ноутбука** через SSH-туннель (см. «Как запустить»), затем копируются на VM:

```bash
scp ~/Downloads/*.png user@<vm-ip>:~/projects/technomarket/lab-2/screenshots/
```

### Что снимать, когда и что должно быть видно

| Файл | Когда снимать | Что должно быть видно |
|---|---|---|
| `stub.png` | Сразу после запуска стека, до провокаций | Страница `http://localhost:18000` с заголовком «ТехноМаркет — Orders API» и тремя кнопками: «Создать ошибку», «Создать задержку», «Нагрузка» |
| `dashboard.png` | После серии провокаций: 1× «Нагрузка», 20× «Создать ошибку», 15× «Создать задержку»; подождать 3–5 минут, чтобы графики покрыли период | Дашборд Grafana «ТехноМаркет — orders-api (RED)»: виден всплеск RPS (панель RPS), рост Error rate (панель Error rate 5xx), рост Latency p95 (панель Latency p95). Временной диапазон — последние 15 минут |
| `logs.png` | После 5–10 успешных запросов (`GET /api/catalog` или `POST /api/orders`) | Grafana → Explore → Loki, запрос `{container="orders-api"} \| json \| event != ""`. Видны JSON-логи с полями `level`, `event`, `trace_id` |
| `logs-error.png` | После 15–20× «Создать ошибку» | Grafana → Explore → Loki, запрос `{container="orders-api"} \| json \| level = "error"`. Видны записи `event="order_failed"` с `trace_id` (можно скопировать один `trace_id` для следующего скриншота) |
| `jaeger-slow.png` | Сразу после «Создать задержку» (в течение 1–2 минут, пока трейс ещё в Jaeger) | Jaeger UI (16686), Service = `orders-api`, открыт трейс: в водопаде виден длинный спан `slow-dependency` (~2.5s) как дочерний к корневому спану HTTP-запроса |
| `jaeger-error.png` | После «Создать ошибку» | Jaeger UI, Service = `orders-api`, открыт трейс: спан `create-error` подсвечен **красным**, status = ERROR |
| `jaeger-by-traceid.png` | Взять `trace_id` из `logs-error.png`, вставить в поиск Jaeger (поле «Trace ID» вверху UI) | Jaeger UI с открытым тем же трейсом по `trace_id` из лога. Демонстрирует связку лог ↔ трейс |
| `alerts-prometheus.png` | Через 40–60 секунд после провокации одного из сценариев (или всех трёх подряд, если успеваете снять, пока окна `rate` не «остыли») | Prometheus UI (9090) → `/alerts`, таблица алертов; нужный алерт (например, `OrdersHighErrorRate`) в состоянии **Firing** (красный). Если не удаётся поймать все три одновременно — приложить по одному скриншоту на алерт или описать, что сняты последовательно |
| `alerts-alertmanager.png` | Через 40–60 секунд после провокации, когда Alertmanager получил алерт | Alertmanager UI (9093) → Alerts; алерт в разделе **Firing** с метками `alertname=...`, `severity=...`, `summary` из annotations. Альтернатива — `docker compose logs alert-webhook \| grep ALERT` |

**Важно про тайминги.** Prometheus вычисляет `rate`/`increase` по окну (1–5 минут). После провокации должно пройти **30–60 секунд**, чтобы окно наполнилось и `for: 30s` сработал. Не снимайте алерты сразу после нажатия кнопки — подождите.

### Вставки скриншотов

#### 1. Страница-заглушка с кнопками

![stub](screenshots/stub.png)

HTML-страница `GET /` сервиса `orders-api` с тремя кнопками для провокации сценариев.

#### 2. Дашборд Grafana (RED)

![dashboard](screenshots/dashboard.png)

Дашборд «ТехноМаркет — orders-api (RED)» после серии провокаций: видны всплески RPS, error rate и p95.

#### 3. Логи в Grafana (Loki)

![logs](screenshots/logs.png)

Grafana → Explore → Loki, запрос `{container="orders-api"} | json | event != ""`. JSON-логи с `level`, `event`, `trace_id`.

#### 4. Логи ошибок в Grafana

![logs-error](screenshots/logs-error.png)

Grafana → Explore → Loki, фильтр `level = "error"`. Записи `order_failed` с `trace_id`.

#### 5. Трейс задержки в Jaeger

![jaeger-slow](screenshots/jaeger-slow.png)

Jaeger UI, трейс запроса `/api/orders/slow`: в водопаде виден длинный спан `slow-dependency` (~2.5 с).

#### 6. Трейс ошибки в Jaeger

![jaeger-error](screenshots/jaeger-error.png)

Jaeger UI, трейс запроса `/api/orders/fail`: спан `create-error` подсвечен красным, status = ERROR.

#### 7. Трейс по `trace_id` из лога

![jaeger-by-traceid](screenshots/jaeger-by-traceid.png)

Jaeger UI, тот же трейс найден по `trace_id`, скопированному из JSON-лога в Loki. Демонстрирует связку лог ↔ трейс.

#### 8. Алерты в Prometheus

![alerts-prometheus](screenshots/alerts-prometheus.png)

Prometheus → `/alerts`, сработавший алерт в состоянии **Firing**.

#### 9. Алерты в Alertmanager

![alerts-alertmanager](screenshots/alerts-alertmanager.png)

Alertmanager UI → Alerts, алерт в разделе **Firing** с метками и аннотациями.

---

## Как запустить

```bash
# 1. Общая сеть (один раз)
docker network create monitoring-net

# 2. Запуск
cd lab-2
docker compose up -d --build

# 3. Проверка
docker compose ps
curl http://127.0.0.1:8000/health
```

## Доступ к UI (SSH-туннель с ноутбука)

```bash
ssh -L 13000:127.0.0.1:3000 \
    -L 19090:127.0.0.1:9090 \
    -L 19093:127.0.0.1:9093 \
    -L 16686:127.0.0.1:16686 \
    -L 18000:127.0.0.1:8000 \
    user@<vm-ip>
```

| Сервис | URL |
|---|---|
| orders-api (кнопки) | http://localhost:18000 |
| Grafana | http://localhost:13000 (admin / admin) |
| Prometheus | http://localhost:19090 |
| Alertmanager | http://localhost:19093 |
| Jaeger | http://localhost:16686 |

## Порядок провокаций и снятия скриншотов (кратко)

1. Запустить стек, дождаться `Up` всех 9 контейнеров.
2. Снять `stub.png` — страница `http://localhost:18000`.
3. Настроить Grafana: datasources Prometheus (`http://prometheus:9090`) и Loki (`http://loki:3100`), собрать дашборд RED.
4. Сделать 5–10 успешных запросов (`GET /api/catalog`), снять `logs.png`.
5. Нажать «Создать ошибку» 15–20 раз, подождать 40–60 с. Снять `logs-error.png`, `jaeger-error.png`, `alerts-prometheus.png` (алерт `OrdersHighErrorRate`), `alerts-alertmanager.png`. Взять `trace_id` из `logs-error.png`, найти трейс в Jaeger, снять `jaeger-by-traceid.png`.
6. Нажать «Создать задержку» 10–15 раз, подождать 40–60 с. Снять `jaeger-slow.png`, `alerts-prometheus.png` (алерт `OrdersHighLatencyP95`) — если не получилось поймать все три алерта на одном скриншоте, приложить отдельный скриншот на каждый.
7. Нажать «Нагрузка», подождать 40–60 с. Снять `alerts-prometheus.png` (алерт `OrdersTrafficBurst`).
8. Через 3–5 минут после всех провокаций снять `dashboard.png` — дашборд должен покрывать весь период.
9. Скопировать все 9 скриншотов в `lab-2/screenshots/` через `scp`.
10. Обновить корневой `report.md` (добавить ссылку на `lab-2/report.md`), закоммитить и запушить.
````

---

## Что изменилось по сравнению с предыдущей версией

- **README** стал короче и содержит ссылку на раздел «Скриншоты» в `report.md`, а также список 9 файлов в `screenshots/`.
- **report.md** получил новый большой раздел **«Скриншоты»** с:
  - таблицей «файл / когда снимать / что должно быть видно» — 9 строк;
  - предупреждением про тайминги (`for: 30s` + окно `rate[5m]` → ждать 30–60 с);
  - 9 вставками `![...](screenshots/...)` с подписями;
  - заметкой, что если не удаётся поймать все три алерта на одном скриншоте — приложить по одному на каждый (как у Панина);
  - раздел «Порядок провокаций и снятия скриншотов (кратко)» — пошаговый сценарий.
- Взято из принятых примеров:
  - **Крестьянова**: `dashboard.png`, `logs.png`, `logs-error.png`, `jaeger-slow.png`, `jaeger-error.png`, `alerts-prometheus.png`, `alerts-alertmanager.png` — 7 файлов.
  - **Панин**: скриншот страницы-заглушки (`stub.png`), отдельные скриншоты на каждый алерт (если не получается все три сразу), трейс по `trace_id` из Loki (`jaeger-by-traceid.png`).
- Пути в вставках — относительные (`screenshots/...`), потому что `report.md` лежит в `lab-2/`, а скриншоты — в `lab-2/screenshots/`.
