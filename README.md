# cloud-infrastructure

Автор работ: Зубов Алексей

Учебный проект «ТехноМаркет» (интернет-магазин электроники). Работы используют единую проектную VPC 10.250.0.0/16 в AWS, три зоны доступности и одну модель компонентов. Проектные решения не означают, что облачные ресурсы фактически созданы.

## Лабораторные

| № | Тема | Материалы | Статус |
|---|---|---|---|
| 1 | Сетевая архитектура | [README](lab1/README.md) / [отчёт](lab1/report.md) | Проект |
| 2 | Мониторинг и observability | [README](lab2/README.md) / [отчёт](lab2/report.md) | Стенд проверен в Debian; мониторинг и три алерта проверены, скриншоты приложены |
| 3 | Сетевая архитектура и связность | [README](lab3/README.md) / [отчёт](lab3/report.md) | Проект |
| 4 | Kafka для двух сервисов | [README](lab4/README.md) / [отчёт](lab4/report.md) | Шесть сценариев проверены в Debian, мониторинг и скриншоты приложены |
| 5 | Хранилища данных | [README](lab5/README.md) / [отчёт](lab5/report.md) | Проект |
| 6 | Репликация PostgreSQL | [README](lab6/README.md) / [отчёт](lab6/report.md) | Репликация, lag и ручной failover проверены в Debian |
| 7 | Безопасность (актуальная методичка преподавателя) | [README](lab7/README.md) / [отчёт](lab7/report.md) | Проект |
| 8 | Elasticsearch и Kibana | [README](lab8/README.md) / [отчёт](lab8/report.md) | Поиск, визуализация, ILM rollover и мониторинг проверены в Debian |
| 9 | FinOps | [README](lab9/README.md) / [отчёт](lab9/report.md) | Расчётная модель и выполненная локальная эмуляция; без платного облака |
| 10 | GitLab, SSO и CI/CD | [README](lab10/README.md) / [отчёт](lab10/report.md) | GitLab и Grafana через Keycloak, Nginx, оба раннера, Registry и мониторинг проверены в Debian |
| 11 | Disaster Recovery | [README](lab11/README.md) / [отчёт](lab11/report.md) | Проект и воспроизводимая модель сценариев; реальный chaos-тест не проведён |
| 12 | Автоматизация devops в n8n | [README](lab12/README.md) / [отчёт](lab12/report.md) | Два сценария, локальная Qwen, MCP и мониторинг проверены в Debian |

Ветвь для проверки и доработки. Номер №3 в отдельной теоретической методичке соответствует №7 в общем списке. Отчёты не подтверждают сдачу или оценку.

Ссылки на исходные материалы: [курс](https://github.com/KeladKaal/cloud-infrastructure/tree/main-rus), [ЛР 1](https://github.com/KeladKaal/cloud-infrastructure/blob/main-rus/lecture-1-introduction/lab.md), [ЛР 2](https://github.com/KeladKaal/cloud-infrastructure/blob/main-rus/lecture-2-monitoring-observability/lab.md), [ЛР 4](https://github.com/KeladKaal/cloud-infrastructure/blob/main-rus/lecture-4-brokers-cache/lab.md), [ЛР 5](https://github.com/KeladKaal/cloud-infrastructure/blob/main-rus/lecture-5-cloud-storage/lab.md), [ЛР 6](https://github.com/KeladKaal/cloud-infrastructure/blob/main-rus/lecture-6-databases/lab.md), [ЛР 7](https://github.com/KeladKaal/cloud-infrastructure/blob/main-rus/lecture-7-cloud-security/lab.md), [ЛР 8](https://github.com/KeladKaal/cloud-infrastructure/blob/main-rus/lecture-8-search-logging/lab.md), [ЛР 9](https://github.com/KeladKaal/cloud-infrastructure/blob/main-rus/lecture-9-finops/lab.md), [ЛР 10](https://github.com/KeladKaal/cloud-infrastructure/blob/main-rus/lecture-10-gitlab-nginx-access/lab.md), [ЛР 11](https://github.com/KeladKaal/cloud-infrastructure/blob/main-rus/lecture-11-disaster-recovery/lab.md), [ЛР 12](https://github.com/KeladKaal/cloud-infrastructure/blob/main-rus/lecture-12-ai-infrastructure/lab.md). Файл актуального задания по безопасности (№3 теоретической серии, №7 общего списка) от 15.09.2026 был предоставлен отдельно преподавателем.
