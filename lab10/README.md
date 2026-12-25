# ЛР №10. GitLab для команды «ТехноМаркет»

Внутренний GitLab CE с Keycloak SSO, Nginx и мониторингом Nginx в Grafana. Для CI используется Orders API из ЛР №2.

## Выбор раннеров до запуска

- Постоянный Docker runner (static-docker): последовательная сборка и публикация Docker-образа, чтобы пользоваться локальным Docker-кэшем.
- Kubernetes runner (dynamic-k8s): две независимые проверки синтаксиса и API идут параллельно в отдельных временных подах. Подготовка подов требует времени, но рабочая среда каждой задачи изолирована и после выполнения удаляется.

## Конфигурация

Выполнить `python3 scripts/init.py` для создания отдельных локальных паролей, realm и самоподписанного сертификата. Файлы .env и runtime не коммитятся.

В учебной VM добавить в hosts (только для локальной демонстрации):

```text
127.0.0.1 gitlab.tm-lab.test registry.tm-lab.test sso.tm-lab.test grafana.tm-lab.test
```

Открыть в браузере:

- https://gitlab.tm-lab.test
- https://sso.tm-lab.test
- https://grafana.tm-lab.test

Самоподписанный сертификат предназначен только для отдельного стенда. Внешний доступ к GitLab, Keycloak и Grafana идёт через Nginx, порты 80/443 проброшены только на loopback. Доступ к /admin разрешён с адреса 172.30.10.20, на /users/sign_in действует ограничение частоты. Kubernetes и Docker socket используются только внутри учебной VM.

```bash
sudo docker compose up -d
sudo docker compose ps
```

Для CI используется профиль `ci` после подготовки конфигураций раннеров. Первоначальный запуск GitLab может занять несколько минут.

## Подготовка раннеров

После настройки SSO и запуска GitLab создать в локальном контейнере временный API-токен пользователя root со scopes `api, create_runner` и сохранить значение в `runtime/root-token`. Не публиковать его.

```bash
python3 scripts/enroll.py
sudo bash scripts/setup-k3s.sh
sudo docker compose --profile ci up -d runner-static runner-dynamic
python3 scripts/enroll.py publish
sudo docker compose --profile ci exec -T k3s kubectl get pods -n lab10-ci -w
```

Для публикации в локальный registry Docker-демон учебной VM должен доверять `runtime/certs/lab.crt` (файл `/etc/docker/certs.d/registry.tm-lab.test/ca.crt`). Конфиги раннеров генерируются из шаблонов с токенами локального GitLab. Kubeconfig хранится только в runtime.
