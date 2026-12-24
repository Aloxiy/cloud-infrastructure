# Lab 2 — Monitoring and observability

Полный стек observability для сервиса заказов «ТехноМаркет»: метрики, логи, трейсы и алерты.

## Что это

Продолжение Лабы 1. Для сервиса заказов поднят полный мониторинг:
- **Метрики** — Prometheus + Grafana (дашборд по методологии RED).
- **Логи** — Loki + Promtail + Grafana.
- **Трейсы** — OpenTelemetry + Jaeger.
- **Алерты** — Prometheus + Alertmanager + webhook-приёмник.

Всё развёрнуто через Docker Compose на Debian VM; сервисы общаются через общую Docker-сеть `monitoring-net`.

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

## Структура репозитория

```
lab-2/
├── README.md
├── report.md
├── docker-compose.yml
├── app/
│   ├── main.py
│   ├── requirements.txt
│   └── Dockerfile
├── prometheus/
│   ├── prometheus.yml
│   └── alerts.yml
├── alertmanager/
│   └── alertmanager.yml
├── scripts/
│   └── alert-webhook.py
├── loki/
│   └── loki-config.yml
├── promtail/
│   └── promtail-config.yml
└── screenshots/
    ├── stub.png
    ├── dashboard.png
    ├── logs.png
    ├── logs-error.png
    ├── jaeger-slow.png
    ├── jaeger-error.png
    ├── jaeger-by-traceid.png
    ├── alerts-prometheus.png
    └── alerts-alertmanager.png
```

## Как запустить

```bash
# 1. Общая сеть (один раз)
docker network create monitoring-net

# 2. Запуск
cd lab-2
docker compose up -d --build

# 3. Проверка
docker compose ps
```

## Доступ к UI

Порты слушают только `127.0.0.1` на VM. С ноутбука — через SSH-туннель:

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

Подробное описание работы — в [report.md](report.md).
```
