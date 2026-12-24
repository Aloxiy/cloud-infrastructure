# Проектирование сети «ТехноМаркет»

В этой работе проектируется сеть для интернет-магазина. Облачные ресурсы не создавались. Архитектура ориентируется на AWS, поскольку именно его термины используются в задании. Целевой регион — us-east-1, три физически независимые зоны, обозначенные A, B, C (точные имена зон зависят от аккаунта).

## 1. Обоснование CIDR

Выбираю VPC `10.250.0.0/16`. Диапазон частный, содержит 65 536 адресов. Девять подсетей `/20` занимают 36 864 адреса; остаётся семь блоков `/20` (28 672 адреса). В AWS в каждой подсети /20 пять адресов зарезервированы провайдером, поэтому для ресурсов доступен 4091 адрес. Запас полезен для увеличения числа контейнеров и сетевых интерфейсов, хотя для одного магазина можно было бы взять меньшие подсети.

Поскольку реальная IPAM компании отсутствует, задаю учебное допущение: офисная сеть `10.10.0.0/16`, VPN сотрудников `10.67.0.0/24`; диапазоны не пересекаются с выбранной сетью. Для резервного региона оставляю `10.251.0.0/16`. Перед настоящим развёртыванием нужно сверить эти диапазоны с IPAM компании и связанными сетями.

## 2. Таблица подсетей

| AZ | Название | CIDR | Тип | Маршрут по умолчанию |
|---|---|---|---|---|
| A | public-a | `10.250.0.0/20` | public | IGW |
| A | private-a | `10.250.16.0/20` | private | NAT-A |
| A | data-a | `10.250.32.0/20` | data | NAT-A |
| B | public-b | `10.250.48.0/20` | public | IGW |
| B | private-b | `10.250.64.0/20` | private | NAT-B |
| B | data-b | `10.250.80.0/20` | data | NAT-B |
| C | public-c | `10.250.96.0/20` | public | IGW |
| C | private-c | `10.250.112.0/20` | private | NAT-C |
| C | data-c | `10.250.128.0/20` | data | NAT-C |

Все таблицы содержат системный маршрут `10.250.0.0/16 -> local`. В public лежат узлы внешнего ALB и NAT с Elastic IP, но не базы или серверы приложения. В private размещаются Web, API Gateway, прикладные сервисы и Internal ALB; в data — хранилища и брокеры. Для Amazon S3 добавляются более специфичные маршруты к gateway endpoint в private и data. Это не маршрут по умолчанию: прочий необходимый внешний трафик остаётся через NAT своей зоны. Для Secrets Manager и ECR возможны interface endpoints; они выбираются там, где нужен приватный доступ к соответствующим AWS API. Внутренний MinIO обращается по private IP, через local route, без NAT и без S3 gateway endpoint.

## 3. Схема сети

Цель схемы — показать направление запроса, разрез по зонам и зависимость каждого сегмента от шлюзов. ALB на ней логические многозональные ресурсы, не один инстанс в единственной подсети.

```mermaid
flowchart TB
    Internet["Покупатели / платёжная система"] --> IGW["Internet Gateway"]
    AdminUser["Сотрудники"] --> VPN["Шлюз WireGuard / Site-to-Site VPN"]
    Office["Условный офис"] --> DX["Direct Connect"]
    Office -. "резерв" .-> VPN
    subgraph VPC["VPC 10.250.0.0/16 · us-east-1"]
      direction TB
      ALB["Public ALB · узлы в public A/B/C"]
      IALB["Internal ALB · узлы в private A/B/C"]
      subgraph A["AZ-A"]
        PA["public · 10.250.0.0/20<br/>NAT-A + EIP"]
        XA["private · 10.250.16.0/20<br/>Web / API / Admin"]
        DA["data · 10.250.32.0/20<br/>PostgreSQL primary / данные"]
        XA -. "исходящий" .-> PA
        DA -. "исходящий" .-> PA
        XA --> DA
      end
      subgraph B["AZ-B"]
        PB["public · 10.250.48.0/20<br/>NAT-B + EIP"]
        XB["private · 10.250.64.0/20<br/>Web / API / Admin"]
        DB["data · 10.250.80.0/20<br/>PostgreSQL sync standby / данные"]
        XB -. "исходящий" .-> PB
        DB -. "исходящий" .-> PB
        XB --> DB
      end
      subgraph C["AZ-C"]
        PC["public · 10.250.96.0/20<br/>NAT-C + EIP"]
        XC["private · 10.250.112.0/20<br/>Web / API / Admin"]
        DC["data · 10.250.128.0/20<br/>PostgreSQL async replica / данные"]
        XC -. "исходящий" .-> PC
        DC -. "исходящий" .-> PC
        XC --> DC
      end
      ALB --> XA
      ALB --> XB
      ALB --> XC
      IALB --> XA
      IALB --> XB
      IALB --> XC
      DA -->|"sync WAL"| DB
      DA -->|"async WAL"| DC
      EP["VPC endpoints · S3 / сервисы AWS"]
      DA -.-> EP
      DB -.-> EP
      DC -.-> EP
    end
    IGW --> ALB
    PA --> IGW
    PB --> IGW
    PC --> IGW
    VPN --> IALB
    DX --> IALB
    EP --> S3["Amazon S3 · резервные копии"]
    classDef pub fill:#e0efff,stroke:#3169ad,color:#17283d
    classDef app fill:#e9f7ee,stroke:#38814c,color:#17283d
    classDef data fill:#fff2dc,stroke:#b07621,color:#17283d
    class PA,PB,PC pub
    class XA,XB,XC app
    class DA,DB,DC data
```

[Исходник схемы](scheme/vpc.mmd).

Пример оформления заказа: браузер -> Public ALB -> API Gateway -> Orders -> PostgreSQL. При успешной оплате внешний провайдер вызывает ограниченный webhook Payments; далее Orders получает событие через Kafka, Notification отправляет уведомление. Внешняя доставка и платёжные API вызываются из private через NAT. Базы не примут подключение от покупателя напрямую.

В каждой зоне предусмотрены реплики stateless Web и API. Для учебной оценки мощности беру по одному web t3.medium и API-host t3.large в зоне; прикладные микросервисы — логические контейнеры на API-host, с отдельными сетевыми интерфейсами задач (например ECS awsvpc), а не обязательно отдельными ВМ. PostgreSQL на трёх m6i.large: primary, синхронная standby в другой зоне и асинхронная read-replica третьей. Выбор дисков и резервирование данных уточняются в работах по хранению и DR. Redis, Kafka и Elasticsearch имеют реплики/кворум между зонами; MinIO используется как внутреннее совместимое хранилище, а копии критичных данных хранятся отдельно в Amazon S3. Наличие трёх AZ — условие отказоустойчивости, не гарантия её без репликации и автоматического восстановления.

## 4. Балансировщики

На внешнем ALB завершается TLS; HTTP/80 только перенаправляется на HTTPS. Для административного интерфейса используется внутренний ALB, доступный из VPN. Адреса technomarket.ru, api.technomarket.ru и admin.technomarket.ru здесь условные. Правила настроены по host и path, не только по URL. Приоритет меньшего числа выше; неизвестные адреса возвращают 404.

| ALB / правило | Условие | Target group / порт | Стратегия и health check |
|---|---|---|---|
| Public, 10 | api.technomarket.ru + `/api/v1/payments/webhook/*` | Payments :8000 | Round Robin, GET /payments/health |
| Public, 20 | technomarket.ru или api.technomarket.ru + `/api/*` либо `/orders/*` | API Gateway :8000 | Least Outstanding Requests, GET /api-gateway/ready |
| Public, 30 | technomarket.ru + `/*` | Web :3000 | Round Robin, GET / |
| Internal, 10 | admin.technomarket.ru + `/api/v1/*` | Admin :8000 | Least Outstanding Requests, GET /health |
| Internal, 20 | admin.technomarket.ru + `/*` | Backoffice :8080 | Round Robin, GET /health |
| Оба, default | иначе | fixed response HTTP 404 | — |

Основные маршруты API используют /api/v1/*; также предусмотрены /api/* и /orders/* для совместимости со стендом Orders и заданием ЛР №3. WebSocket `/api/v1/ws` обрабатывается API Gateway. Для webhook предусмотрены проверка подписи, ограничение метода, повторная обработка с idempotency key и аудит. Его нельзя направлять в общую группу API из-за различий в логике аутентификации. Публичный ALB не маршрутизирует напрямую ни к базе, ни к админке.

ALB работает на L7, поэтому умеет смотреть HTTP Host и path. Round Robin подходит равномерным коротким запросам, а Least Outstanding Requests — запросам переменной длительности (это реальное название алгоритма AWS ALB, не обобщённое Least Connections). У всех групп interval 10 s, timeout 3 s, healthy threshold 2, unhealthy threshold 3, ожидаемый HTTP 200; конкретные проверки отражают готовность сервиса. Health check не выполняет оплачиваемую операцию. Если один target неисправен, новые запросы в норме уходят на здоровые реплики. При отсутствии всех здоровых целей ALB может работать fail-open, поэтому требуется отдельный алерт и корректный ответ 503. При плановом снятии реплики с обслуживания предусмотрен deregistration delay, а клиент WebSocket умеет переподключиться.

Серверы Web и API выбираются по трём AZ. NLB (L4) имел бы смысл для сырого TCP, например доступа к группе PostgreSQL read-only после отдельной проверки роли. Для записи балансировка между primary и standby недопустима; клиенту нужен адрес действующего primary, управляемый механизмом failover. Не ставлю NLB без задачи.

## 5. Связность и резервирование

На VPC один управляемый IGW. Для трёх публичных route tables:

```text
10.250.0.0/16 -> local
0.0.0.0/0 -> igw
```

Для private-a и data-a (B и C аналогично, меняется шлюз):

```text
10.250.0.0/16 -> local
AWS S3 prefix list -> vpce-s3
0.0.0.0/0 -> nat-a
```

NAT-A, NAT-B, NAT-C имеют свои EIP и находятся в public своей зоны. Они преобразуют исходящие IPv4-соединения и пропускают ответ, но не открывают путь от интернета к private/data. Если NAT-A отказал, B и C продолжают работать; переключение surviving A на NAT-B выполняется отдельной маршрутной операцией после диагностики, а не автоматически по одной записи. Это временная мера, потому что добавляется межзонный трафик и риск перегрузки.

Если заказчик имеет on-premises, основной путь проектируется через Direct Connect, резерв — Site-to-Site VPN с двумя туннелями через независимый интернет-канал и другой маршрутизатор. На стороне AWS — соответствующий virtual private gateway или transit gateway. BGP удерживает оба маршрута и предпочитает основной согласно согласованным атрибутам; при отзыве основного маршрута трафик переходит на резерв. Не полагаюсь на один физический маршрутизатор клиента. Тест: отключить основной канал в согласованное окно и проверить доступность внутреннего ALB и возврат на основной. Для персонального доступа сотрудников VPN с аутентификацией, административный трафик ограничен диапазоном `10.67.0.0/24`; условный офисный доступ выдаётся только по согласованной маршрутизации и политикам.

## 6. Безопасность

Security Group применяются на интерфейсах балансировщика и ресурсов/задач, разрешающие правила stateful. Все подключения, которых нет в таблице, по умолчанию не разрешаются. Входящий allow должен соответствовать исходящему правилу отправителя. Для удобства повторяемые доменные SG группирую в таблице; каждый сервис получает только те назначения, которые ему нужны.

| SG | Inbound TCP | Outbound TCP |
|---|---|---|
| sg-public-alb | 443 из интернета; 80 для redirect | web:3000; api-gateway и payments:8000 |
| sg-web | 3000 от public-alb | 443 к необходимым внешним источникам (NAT), если требуется |
| sg-api-gateway | 8000 от public-alb | 8000 к user, catalog, cart, orders, payments, search, media, notification, delivery |
| sg-internal-alb | 443 от VPN 10.67.0.0/24 | backoffice:8080, admin:8000 |
| sg-backoffice | 8080 от internal-alb | 443 к необходимым источникам |
| sg-admin | 8000 от internal-alb | 8000 к catalog и orders |
| sg-user | 8000 от api-gateway | db:5432, redis:6379, kafka:9092 |
| sg-catalog | 8000 от api-gateway, admin | db:5432, redis:6379, elasticsearch:9200, kafka:9092 |
| sg-cart | 8000 от api-gateway | redis:6379, db:5432 |
| sg-orders | 8000 от api-gateway, admin, payments | db:5432, redis:6379, kafka:9092, payments и delivery:8000 |
| sg-payments | 8000 от public-alb, api-gateway, orders | db:5432, kafka:9092, orders:8000, 443 к платёжному API через NAT |
| sg-search | 8000 от api-gateway | elasticsearch:9200, kafka:9092 |
| sg-media | 8000 от api-gateway | minio:9000, db:5432, 443 к S3 через endpoint |
| sg-notification | 8000 от api-gateway | kafka:9092, HTTPS 443 к push/SMS/email API (SMTP 587 только при отдельном выборе SMTP) |
| sg-delivery | 8000 от api-gateway, orders | db:5432, kafka:9092, 443 к API доставки |
| sg-db | 5432 от user, catalog, cart, orders, payments, media, delivery и sg-db (репликация) | 5432 к sg-db, 443 для резервных копий через endpoint, 9000 к внутреннему MinIO при выборе локального бэкапа |
| sg-redis | 6379 от user, catalog, cart, orders; внутренний трафик к узлам Redis | внутренние порты к sg-redis по выбранной схеме (например 6379 и 26379 для Sentinel) |
| sg-kafka | 9092 от user, catalog, orders, payments, search, notification, delivery; 9092/9093 от sg-kafka | 9092/9093 к sg-kafka |
| sg-elasticsearch | 9200 от search и catalog; 9300 от sg-elasticsearch | 9300 к sg-elasticsearch |
| sg-minio | 9000 от media и db; 9001 только из административной VPN сети при необходимости | внутренние соединения к sg-minio для кластера; 443 к S3 при резервировании |

Имена без префикса в таблице означают одноимённые SG. Трафик между сервисами, который не нужен для перечисленных сценариев, не разрешён. Для исходящих публичных API могут понадобиться CIDR/управляемый прокси и DNS; нельзя задать FQDN прямо в правиле SG. Таблица — проект правил, фактические адреса внешних партнёров согласовываются отдельно. Если вводится IPv6, для него проектируются собственные адреса и маршрутизация; текущая модель IPv4.

NAT Gateway в AWS не имеет SG: выход регулируют SG инициаторов, маршрутные таблицы и NACL. Для NACL разрешаю необходимые внутренние соединения и обратный трафик на ephemeral ports до общего deny; подробные правила рассматриваются в работе по безопасности.

### VPC Flow Logs

Предусмотрен журнал всей VPC в CloudWatch Logs (оба действия ACCEPT/REJECT), период хранения 30 дней как проектное допущение. В запись входят IP и порты, протокол, время, байты/пакеты, действие и сетевой интерфейс. Payload не собирается. На данных можно искать попытки подключения к 5432 с неподходящих IP, внезапные серии отказов или нетипичный egress. Flow Logs помогают локализовать проблему, но не гарантируют её причину: например, REJECT может быть результатом SG или NACL; для точной диагностики сверяют правила и маршруты.

## 7. Выводы

Сеть разделяет три класса трафика: покупатели приходят через внешний ALB, сотрудники через внутренний, а базы и брокеры остаются в data. Девять /20 оставляют запас, а три зональных NAT не превращают один шлюз в зависимость всех зон. Самое важное для дальнейших работ — сохранить эти границы: мониторинг Orders из второй лабораторной не означает публичный доступ к Prometheus или самой базе. Детали хранения, политики IAM и восстановление после региональной аварии развиваются в отдельных работах, не меняя CIDR.

## Самопроверка

- [x] CIDR непересекающийся в рамках допущений, 3 AZ × 3 подсети.
- [x] Маршрутизация IGW, NAT каждой AZ, endpoint S3; схема приложена.
- [x] ALB L7, правила с приоритетом, health checks, стратегия; NLB обсуждён.
- [x] БД в data и доступ ограничен нужными backend SG, не интернетом.
- [x] Direct Connect/VPN и резервирование описаны, VPC Flow Logs предусмотрены.
- [x] Реальные ресурсы не создавались.

## Контрольные вопросы

1. **VLAN и VXLAN.** VLAN разделяет L2-сеть 12-битным идентификатором (4094 обычных VLAN). VXLAN инкапсулирует Ethernet в UDP поверх IP, используя 24-битный VNI: около 16,7 млн логических сегментов; позволяет строить overlay над маршрутизируемой сетью.
2. **ALB или NLB для gRPC/WebSocket?** Если нужен HTTP-хост/путь и управление запросами, ALB с подходящим HTTP/2/gRPC или HTTP Upgrade протоколом; если достаточно TCP-потоков и L7 не нужен, NLB. WebSocket после upgrade закреплён за выбранной целью.
3. **CDN без Cache-Control.** Применится конфигурация TTL конкретного CDN. Для цен/остатков нужен короткий согласованный TTL или запрет кэширования персональных ответов, иначе магазин покажет старую цену или данные другого пользователя.
4. **NAT на 3 AZ.** Три зональных NAT, чтобы две рабочие зоны не зависели от третьей, и избежать лишнего cross-AZ egress.
5. **SG и NACL.** SG — stateful allow на интерфейсах. NACL — stateless, с упорядоченными allow/deny на подсети; ответные порты нужно разрешать явно.
6. **БД в public.** Публичная маршрутизация сама по себе не должна заменять контроль доступа. База с публичным адресом и ошибочным SG становится достижима извне; у неё нет бизнес-причины принимать запросы непосредственно из интернета.
7. **Flow Logs.** Метаданные потоков на сетевых интерфейсах: отклонённые подключения, аномальный объём и адреса, диагностические признаки неправильной конфигурации; не содержимое HTTP или SQL.

## Источники

- [AWS — CIDR подсетей](https://docs.aws.amazon.com/vpc/latest/userguide/subnet-sizing.html)
- [AWS — zonal NAT Gateway](https://docs.aws.amazon.com/vpc/latest/userguide/nat-gateway-basics.html)
- [AWS — S3 Gateway endpoints](https://docs.aws.amazon.com/vpc/latest/privatelink/vpc-endpoints-s3.html)
- [AWS — правила ALB](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/listener-rules.html) и [алгоритмы target group](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/edit-target-group-attributes.html)
- [AWS — health checks](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/target-group-health-checks.html)
- [AWS — Security Groups](https://docs.aws.amazon.com/vpc/latest/userguide/security-group-rules.html), [поля Flow Logs](https://docs.aws.amazon.com/vpc/latest/userguide/flow-log-records.html)
