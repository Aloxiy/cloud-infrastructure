# Лабораторная работа №3. Маршрутизация и связность «ТехноМаркет»

В ЛР №1 определены компоненты будущего магазина и сетевые границы. Здесь проверяю, как конкретные запросы проходят через сеть, что происходит при отказе шлюза и какие правила допускают связь сервисов. Это уточнение существующей VPC, а не вторая сеть. Мониторинг Orders из ЛР №2 рассматриваю как локальный учебный стенд; конфигурация AWS остаётся проектной.

## 1. Обоснование CIDR и распределение адресов

Сохраняю `10.250.0.0/16` в регионе us-east-1, три AZ A/B/C. Девять подсетей /20 обслуживают public, private, data. Маска /20 оставляет 12 бит под адрес хоста: 4096 адресов на блок, в AWS обычно 4091 доступен для ресурсов. Подсети начинаются с кратных 16 значений третьего октета: 0, 16, 32, 48, 64, 80, 96, 112, 128. Они целиком входят в /16; следующий свободный блок начинается с 144. В /16 помещается 16 блоков /20, из них 9 заняты, 7 остаются.

| Сеть | Диапазон | Проверка |
|---|---|---|
| Primary VPC | 10.250.0.0 — 10.250.255.255 | Текущая сеть |
| Офис (учебное допущение) | 10.10.0.0/16 | Нет пересечения |
| VPN сотрудников | 10.67.0.0/24 | Нет пересечения |
| Резервный регион | 10.251.0.0/16 | Нет пересечения |

Имена сетей и офис — допущения учебного проекта, не результаты обследования компании. При реальном подключении проверил бы CIDR в IPAM перед созданием BGP-маршрутов.

## 2. Подсети и таблицы маршрутизации

| AZ | Подсеть | CIDR | Тип | Default route |
|---|---|---|---|---|
| A | public-a | 10.250.0.0/20 | public | igw |
| A | private-a | 10.250.16.0/20 | private | nat-a |
| A | data-a | 10.250.32.0/20 | data | nat-a |
| B | public-b | 10.250.48.0/20 | public | igw |
| B | private-b | 10.250.64.0/20 | private | nat-b |
| B | data-b | 10.250.80.0/20 | data | nat-b |
| C | public-c | 10.250.96.0/20 | public | igw |
| C | private-c | 10.250.112.0/20 | private | nat-c |
| C | data-c | 10.250.128.0/20 | data | nat-c |

Чтобы не опираться на неявное поведение маршрутизатора, задаю следующую модель:

| Таблица | Ассоциация | Адрес назначения | Target |
|---|---|---|---|
| rt-public | все public | 10.250.0.0/16 | local |
| rt-public | все public | 0.0.0.0/0 | igw |
| rt-private-a / rt-data-a | private-a / data-a | 10.250.0.0/16 | local |
| rt-private-a / rt-data-a | private-a / data-a | S3 provider prefix list | vpce-s3 |
| rt-private-a / rt-data-a | private-a / data-a | 0.0.0.0/0 | nat-a |
| rt-private-b / rt-data-b | private-b / data-b | 10.250.0.0/16 | local |
| rt-private-b / rt-data-b | private-b / data-b | S3 provider prefix list | vpce-s3 |
| rt-private-b / rt-data-b | private-b / data-b | 0.0.0.0/0 | nat-b |
| rt-private-c / rt-data-c | private-c / data-c | 10.250.0.0/16 | local |
| rt-private-c / rt-data-c | private-c / data-c | S3 provider prefix list | vpce-s3 |
| rt-private-c / rt-data-c | private-c / data-c | 0.0.0.0/0 | nat-c |

Для внутреннего ALB/приложений, которым требуется связь с офисом, дополнительно добавляется специфичный маршрут офисного/VPN-префикса к соответствующему virtual/transit gateway, согласованный с обратным маршрутом; публичный default route при этом не меняется.

Маршрут к S3 более специфичен, поэтому backup передаётся через gateway endpoint, а вызов платёжной системы по HTTPS через свой NAT. Локальный маршрут позволяет связываться между зонами, но не выдаёт разрешения SG. Interface endpoints к AWS Secrets Manager/ECR при необходимости используют интерфейсы с private DNS и собственными SG; это не универсальный default route.

## 3. Схема и путь запросов

```mermaid
flowchart LR
    C["Покупатель"]
    F["Платёжный провайдер"]
    O["Сотрудник · VPN"]
    C -->|"443"| I["IGW"]
    F -->|"webhook HTTPS"| I
    subgraph V["VPC 10.250.0.0/16"]
      direction TB
      AL["Public ALB · public A/B/C"]
      IL["Internal ALB · private A/B/C"]
      subgraph A["AZ A"]
        PA["Public 10.250.0.0/20 · NAT A"]
        WA["Private 10.250.16.0/20 · Web/API"]
        DA["Data 10.250.32.0/20 · PG primary"]
        WA -. "выход" .-> PA
        DA -. "выход" .-> PA
        WA --> DA
      end
      subgraph B["AZ B"]
        PB["Public 10.250.48.0/20 · NAT B"]
        WB["Private 10.250.64.0/20 · Web/API"]
        DB["Data 10.250.80.0/20 · PG sync"]
        WB -. "выход" .-> PB
        DB -. "выход" .-> PB
        WB --> DB
      end
      subgraph D["AZ C"]
        PC["Public 10.250.96.0/20 · NAT C"]
        WC["Private 10.250.112.0/20 · Web/API"]
        DC["Data 10.250.128.0/20 · PG read"]
        WC -. "выход" .-> PC
        DC -. "выход" .-> PC
        WC --> DC
      end
      AL --> WA
      AL --> WB
      AL --> WC
      IL --> WA
      IL --> WB
      IL --> WC
      DA -->|"WAL sync"| DB
      DA -->|"WAL async"| DC
      S["S3 gateway endpoint"]
      DA -.-> S
      DB -.-> S
      DC -.-> S
    end
    I --> AL
    PA --> I
    PB --> I
    PC --> I
    O --> IL
    S --> BAK["Amazon S3 backups"]
```

[Отдельная схема](scheme/network.mmd).

Условная трассировка заказа:

1. Браузер разрешает домен, соединяется по HTTPS с Public ALB. Балансировщик выбирает доступный Web или Gateway в private.
2. Gateway пересылает запрос Orders внутри VPC; Orders работает с текущим primary PostgreSQL по 5432. Для записи нельзя использовать произвольную read-replica.
3. Внешняя платёжная система соединяется с отдельным webhook через Public ALB. Payments проверяет подпись и идентификатор события, после чего передаёт результат Orders.
4. Служебная телеметрия и обновления уходят по NAT/endpoint. Порт мониторинга не является публичным пользовательским портом.

## 4. Балансировщики и проверка правил

В первой лабораторной были предусмотрены Public ALB и Internal ALB. Для совместимости с маршрутами задания и заглушкой Orders из ЛР №2 детализация включает как `/api/v1/*`, так и более общий `/api/*` и legacy `/orders/*`; API Gateway может преобразовать путь к внутренним сервисам. Адреса доменов условные.

| Приоритет | ALB | Условие | Цель | Health check | Алгоритм |
|---|---|---|---|---|---|---|
| 10 | Public | api.technomarket.ru + /api/v1/payments/webhook/* | Payments:8000 | /payments/health | Round Robin |
| 20 | Public | technomarket.ru или api.technomarket.ru + /api/* либо /orders/* | Gateway:8000 | /api-gateway/ready | Least Outstanding Requests |
| 30 | Public | technomarket.ru + /* | Web:3000 | / | Round Robin |
| 10 | Internal | admin.technomarket.ru + /api/v1/* | Admin:8000 | /health | Least Outstanding Requests |
| 20 | Internal | admin.technomarket.ru + /* | Backoffice:8080 | /health | Round Robin |
| default | оба | иное сочетание хоста/пути | фиксированный HTTP 404 | — | — |

ALB L7 анализирует HTTP host/path; NLB L4 работает с IP/портами и TCP-потоками, поэтому для маршрутизации каталога и заказов по URL не подходит. На ALB port 80 перенаправляет на 443. Для всех групп интервал 10 с, timeout 3 с, healthy threshold 2 и unhealthy threshold 3, HTTP 200. Между первой ошибкой и переводом в unhealthy проходит несколько интервалов; точное время зависит от фаз проверки. Для нескольких длительных API-запросов выбираю реальный алгоритм AWS ALB Least Outstanding Requests. Короткие запросы к Web равномерно распределяются Round Robin. Для WebSocket ALB сохраняет соединение с выбранной целью. При плановом исключении нужен deregistration delay и переподключение клиентов.

Если нужен TCP-прокси только для read-only PG, возможен внутренний NLB 5432 с корректным health check роли реплики. Одной TCP-проверки недостаточно для выбора write-primary: открытый TCP порт не означает, что узел готов принять запись. Поэтому NLB для primary здесь не предусматривается.

### Табличная проверка маршрутов

Сверка с вышеприведёнными правилами (не реальное HTTP-тестирование):

| Входные данные | Ожидаемая группа | Почему |
|---|---|---|
| technomarket.ru / | Web | совпадает 30 |
| technomarket.ru /img/tv.webp | Web | совпадает 30; статика далее выносится в S3/CDN |
| technomarket.ru /api/catalog | Gateway | 20 срабатывает раньше 30 |
| api.technomarket.ru /api/v1/orders/42 | Gateway | 20 |
| technomarket.ru /orders/42 | Gateway | 20, совместимость по заданию |
| api.technomarket.ru /api/v1/payments/webhook/event | Payments | 10 раньше 20 |
| api.technomarket.ru /api/v1/ws | Gateway | 20 |
| admin.technomarket.ru /api/v1/orders (из VPN) | Admin | Internal ALB 10, доступ разрешён VPN |
| admin.technomarket.ru из Интернет | нет маршрута к Internal ALB | внутренняя точка входа |
| неизвестный host | HTTP 404 | default |

Для CDN впоследствии выделяется статика из S3 (ЛР №5). Для файлов с версионированным именем допускается длительное кэширование; динамические персональные заказы и платёжные ответы маркируются `Cache-Control: no-store` или обслуживаются без кэша. Для общего каталога можно согласовать короткий TTL 60 с и обновление при изменении цены; это проектное решение, не требование CDN.

## 5. Связность и резервирование

В public A/B/C находятся узлы ALB и три public NAT Gateway с EIP. IGW прикреплён к VPC; отдельный IGW на каждую зону не нужен. NAT-A, NAT-B, NAT-C обслуживают свои зоны: private и data могут инициировать исходящие IPv4-соединения, а обратные пакеты проходят через таблицу состояний NAT. Новый входящий поток невозможен только по факту NAT.

On-premises: основная BGP-связь Direct Connect через первый граничный маршрутизатор, резервная Site-to-Site VPN через второй маршрутизатор и независимый интернет-канал (оба туннеля VPN). Отказ основного маршрута ведёт к его отзыву и выбору резервного пути; после восстановления нужен контроль согласованности маршрутов. Для внутренних сервисов проверяются оба направления, а не только ping из офиса.

| Отказ | Ожидаемое действие и ограничение |
|---|---|
| Web в A недоступен | ALB исключает цель после health checks; B/C обслуживают при наличии capacity |
| NAT-A недоступен при работающей A | Из A не идут внешние обращения, B/C работают; после проверки допускается временный redirect default route на NAT-B; endpoint S3 остаётся независимым |
| AZ-A потеряна полностью | ALB оставляет реплики B/C; PG standby может быть продвинут после fencing старого primary; потеря зонального NAT не влияет на B/C |
| Direct Connect потерян | Офисный трафик идёт через VPN при правильных BGP/обратных маршрутах; мониторинг уведомляет об отказе |
| Нет здоровых target во всех AZ | ALB fail-open возможен; отдельная проверка health, 503 и аварийный алерт |

Эти сценарии логически проверяют точки зависимости, но не доказывают измеренный RTO; для этого нужны настоящие испытания, а модель отказов рассматривается в ЛР №11.

## 6. Безопасность и журналирование

В отличие от предыдущего общего описания, здесь проверяю согласованность нескольких конкретных сетевых соединений. Общая матрица групп находится в [ЛР №1, раздел 6](../lab1/report.md#6-безопасность).

| Отправитель | Получатель | TCP/порт | Inbound на цели | Outbound у отправителя |
|---|---|---|---|---|
| Пользователь | sg-public-alb | 443 | Internet | — |
| sg-public-alb | sg-web | 3000 | public-alb | web 3000 |
| sg-public-alb | sg-api-gateway | 8000 | public-alb | api-gateway 8000 |
| sg-public-alb | sg-payments | 8000 | public-alb | payments 8000 |
| sg-api-gateway | sg-orders | 8000 | api-gateway | orders 8000 |
| sg-api-gateway | sg-payments | 8000 | api-gateway | payments 8000 |
| sg-orders | sg-payments | 8000 | orders | payments 8000 |
| sg-payments | sg-orders | 8000 | payments | orders 8000 |
| sg-orders | sg-db | 5432 | orders | db 5432 |
| sg-db | sg-db | 5432 | sg-db | sg-db 5432 |
| sg-internal-alb | sg-admin | 8000 | internal-alb | admin 8000 |
| sg-admin | sg-orders | 8000 | admin | orders 8000 |
| sg-media | sg-minio | 9000 | media | minio 9000 |
| sg-payments | Внешний API банка | 443 | по правилам партнёра | разрешённый внешний адрес, NAT |

Остальные необходимые backend-группы (User, Catalog и др.) подключаются к базе только в соответствии со своими задачами. Пользователям, ALB и самому Gateway прямой доступ на 5432 не требуется; доступ сервису заказов разрешён. SG stateful, поэтому ответное соединение не описывается как новый inbound. На NAT Gateway нельзя назначить Security Group AWS; для него используются правила ресурса-инициатора, маршрут и NACL. NACL разрешают необходимые внутренние потоки и обратный трафик на эфемерных портах, затем запрещают лишнее.

Примеры проверки по модели:

| Попытка | Результат |
|---|---|
| Internet → PostgreSQL 5432 | Нет публичного IP/маршрута и SG не даёт вход |
| Web → PostgreSQL напрямую 5432 | SG запрещает |
| Orders → PostgreSQL 5432 | Разрешено обеими SG; DNS/маршрут должны указывать primary |
| Случайная VM → Payments 8000 | Запрещено, если её SG отсутствует в списке |
| Orders → Payments 8000 | Разрешено |
| Клиент Internet → private через NAT | Не является ответным потоком: не проходит |

VPC Flow Logs проектируются для всей VPC с `ALL` (ACCEPT и REJECT), CloudWatch Logs, условное хранение 30 дней. Чтобы проверить причину недоступности Orders к БД, выбираю запись по портам, адресам, ENI и действию. REJECT повод проверить SG/NACL, не автоматический диагноз; не все виды трафика попадают в Flow Logs. Пример нежелательной активности — необычно большой исходящий объём из data или серия обращений к 5432 от непривычных адресов. Необходимо сопоставление с журналами приложения. Поскольку лабораторная проектная, журналы и скриншоты не имитируются.

## 7. Выводы и контрольный список

Проверка по маршрутам показала, почему одного факта размещения сервисов в VPC недостаточно: важны приоритеты ALB, направления SG и отдельные NAT. Развёртывание возможно на основе первой схемы без изменений IP-адресов. Платёжный webhook не попадает в общее API, а прямой доступ к базе закрыт.

- [x] CIDR /16 и девять /20 в трёх AZ, допущения о связанных сетях описаны.
- [x] Таблицы маршрутизации, IGW, NAT каждой зоны, S3 endpoint.
- [x] L7/L4, health checks, приоритеты правил и проверка примеров.
- [x] Ограничения БД, SG/NACL и Flow Logs предусмотрены.
- [x] Direct Connect и резерв VPN, сценарии отказов и схема.
- [ ] Реальный AWS-деплой и измерение недоступности не выполнялись в формате проекта.

## Контрольные вопросы

1. VLAN маркирует кадры L2 12-битным идентификатором, VXLAN использует инкапсуляцию L2 в IP/UDP и 24-битный VNI; overlay масштабируется поверх L3 без ограничений одного L2-домена.
2. ALB для HTTP-содержимого (gRPC HTTP/2 с корректной конфигурацией target group и WebSocket Upgrade), NLB для транспорта TCP, когда не нужна маршрутизация по HTTP.
3. Без Cache-Control применяется политика кэша CDN; неверный TTL приводит к устаревшим ценам или лишней нагрузке. Для персональных заказов кэширование выключается.
4. Для выбранной зональной схемы три NAT Gateway, чтобы не зависеть от одной AZ и не гнать штатный egress через другую зону.
5. SG применяется к сетевому интерфейсу и учитывает состояние соединения, NACL к подсети работает независимо для запросов и ответов, разрешает allow/deny.
6. БД не должна принимать прямой пользовательский трафик. Публичный IP + ошибочное правило SG создадут путь извне; в data с private адресами и SG нужных backend такой путь отсутствует.
7. Flow Logs показывают направление, объём, порты, IP, интерфейс и результат доступа; помогают расследовать REJECT и аномалии, но не записывают SQL-запросы или содержимое сообщений.

## Источники

- [Официальная методичка №3](https://github.com/KeladKaal/cloud-infrastructure/blob/main-rus/lecture-3-cloud-networking/lab.md)
- [AWS route table options](https://docs.aws.amazon.com/vpc/latest/userguide/route-table-options.html)
- [AWS ALB rules](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/listener-rules.html)
- [AWS target group algorithms](https://docs.aws.amazon.com/elasticloadbalancing/latest/application/edit-target-group-attributes.html)
- [AWS NAT gateway basics](https://docs.aws.amazon.com/vpc/latest/userguide/nat-gateway-basics.html)
- [AWS Flow Logs](https://docs.aws.amazon.com/vpc/latest/userguide/flow-logs.html)
