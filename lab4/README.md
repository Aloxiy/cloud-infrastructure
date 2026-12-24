# ЛР №4. Kafka для заказов «ТехноМаркет»

Учебный стенд: Orders API публикует событие `order-created`, экземпляры Delivery Worker из группы `delivery-workers` читают заказ и имитируют подготовку доставки. Один брокер Kafka в режиме KRaft.

## Запуск

```bash
cd lab4
sudo docker compose config --quiet
sudo docker compose up -d --build
sudo docker compose ps -a
```

| Компонент | Адрес |
|---|---|
| Kafka UI | http://localhost:8080 |
| Orders API | http://localhost:8081 |
| Delivery 1 | http://localhost:8082 |
| Delivery 2 (профиль sale) | http://localhost:8083 |
| Delivery 3 (профиль overflow) | http://localhost:8084 |
| Prometheus | http://localhost:19094 |
| Grafana | http://localhost:13004 |

Изменения топика применяет одноразовый контейнер `topic-init` через Admin API. Параметры задаются в Compose и файлах окружения из папки scenarios.

Стенд с двумя партициями и двумя обработчиками:

```bash
sudo docker compose --env-file scenarios/sale.env --profile sale up -d
```

Для третьего обработчика добавьте `--profile overflow`. При остановке группы для reset offsets остановите именно обработчики, не брокер. Остановка стенда без удаления томов: `sudo docker compose --profile sale --profile overflow stop`.

После увеличения партиций использовалась конфигурация `scenarios/sale.env`. Проверка короткого хранения: `scenarios/expiry.env` (только для тестовых заказов, сообщения удаляются по сроку хранения). Для восстановления параметров примените `sale.env` снова.

[Отчёт с результатами всех шести сценариев, мониторингом и скриншотами](report.md).
