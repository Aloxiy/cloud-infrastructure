# ЛР №6. Репликация PostgreSQL

Для каталога «ТехноМаркет» выбрана PostgreSQL: она уже используется в архитектуре из ЛР №1. На стенде один primary и одна асинхронная standby со streaming replication. Запись идёт на primary, список товаров читается со standby.

## Запуск

```bash
cd lab6
sudo docker compose up -d --build
sudo docker compose ps
```

- Сервис: http://localhost:8060
- Grafana: http://localhost:13006
- Prometheus: http://localhost:19096

Базы доступны только внутри Compose-сети. Пароли в конфигурации учебные, не для production. Standby на пустом томе получает копию primary через pg_basebackup, потом принимает WAL.

## Ручной failover

Убедиться, что все записи дошли до standby. Остановить старый primary, затем повысить standby и переключить оба адреса приложения:

```bash
sudo docker compose stop primary
sudo docker compose exec -T standby psql -U postgres -d technomarket -c 'SELECT pg_promote();'
sudo docker compose -f docker-compose.yml -f docker-compose.failover.yml up -d --no-deps app
```

После промоушена **не запускать старый primary**, иначе возможен split-brain. Для повторения исходной конфигурации потребуется заново создать учебный кластер или корректно пересоздать старый узел как standby. Тома ЛР №6 не пересекаются с данными других лабораторных.

Остановка без удаления данных: `sudo docker compose stop`.

Подробности экспериментов, CAP, графики и результаты срабатывания трёх правил: [отчёт](report.md).
