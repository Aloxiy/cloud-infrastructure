# ЛР №8. Elasticsearch и Kibana

Логи сервисов «ТехноМаркет»: 36 исходных тестовых записей и 9 дополнительных для проверки ротации. Все записи синтетические, а операции с ними выполняются в настоящем Elasticsearch.

## Запуск

```bash
cd lab8
sudo docker compose up -d
sudo docker compose ps
```

- Elasticsearch: http://localhost:9200
- Kibana: http://localhost:5601
- Prometheus: http://localhost:19098
- Grafana: http://localhost:13008

Порты доступны только на localhost. Отключённая аутентификация относится только к учебному стенду.

## Индекс и запросы

```bash
python3 scripts/setup.py
python3 scripts/load_logs.py initial
python3 scripts/run_queries.py
```

Маппинг, шаблон и политика лежат в `elasticsearch/`. Исходный индекс создаётся с одной репликой для демонстрации yellow. Для одноузлового стенда число реплик можно установить в 0:

```bash
curl -X PUT 'http://localhost:9200/technomarket-logs-000001/_settings' \
  -H 'Content-Type: application/json' -d '{"index":{"number_of_replicas":0}}'
```

В Kibana создана диаграмма Lens по полю `level`. Воспроизвести data view и диаграмму можно импортом [сохранённых объектов](kibana/visualization.ndjson) в Stack Management → Saved Objects. Для исходных логов используйте временной диапазон 24.12.2026 23:40–25.12.2026 00:00 UTC.

## Rollover

```bash
python3 scripts/load_logs.py rollover
curl 'http://localhost:9200/_cat/indices/technomarket-logs-*?v'
curl 'http://localhost:9200/_cat/aliases/technomarket-logs?v'
```

После автоматического rollover в новый write-индекс:

```bash
python3 scripts/load_logs.py after
```

Фазы загрузки выполняются по одному разу на свежем стенде. Остановка без удаления данных: `sudo docker compose stop`.

[Отчёт с результатами запросов, автоматической ротации и мониторинга](report.md).
