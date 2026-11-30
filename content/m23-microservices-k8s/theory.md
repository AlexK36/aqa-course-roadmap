# Модуль 23. Микросервисы, Kubernetes/OpenShift, кэш

**Неделя 23 · ~7 часов · цель грейда: Middle+**

## Зачем этот модуль

Тест упал. Где? На шлюзе, в сервисе счетов, в скоринге, в Redis, в сети между подами? Middle, который говорит «ну, 500 пришло», не локализует. Нужно понимать, где живёт сервис.

## 1. Микросервисы глазами QA

Вместо монолита — набор сервисов со своими БД. Плюс: независимый релиз. Минус: распределённые фейлы, eventual consistency, разные версии на стенде.

Spring Cloud (часто в банках):

- **Gateway** — единая точка входа, роутинг, авторизация;
- **Discovery** (Eureka/Consul/K8s DNS) — где инстанс;
- **Config** — конфигурация снаружи образа.

Тест бьёт в gateway, как клиент, или в сервис напрямую (обход шлюза для локализации). Оба способа нужны.

## 2. Kubernetes: минимум объектов

| Объект | Смысл |
|---|---|
| Pod | один или несколько контейнеров, минимальная единица |
| Deployment | сколько реплик пода, rolling update |
| Service | стабильный DNS/IP на поды |
| Ingress | вход снаружи (хост, TLS, путь) |
| ConfigMap / Secret | конфиг и секреты |
| Namespace | изоляция стенда (`qa`, `uat`) |

OpenShift — Kubernetes от Red Hat плюс Routes (аналог Ingress), проекты, SCC, встроенный registry. Команды `oc` ≈ `kubectl`.

```bash
kubectl get pods -n qa
kubectl logs deploy/accounts -n qa --tail=200
kubectl describe pod accounts-7f8d -n qa
kubectl exec -it accounts-7f8d -n qa -- sh
```

`describe` показывает events: OOMKill, probe failed, image pull. Это часто причина «тест 503», а не баг функциональности.

## 3. Почему тест упал «именно там»

Цепочка:

1. DNS/Ingress — 404, неверный хост.
2. Gateway — 401/429, нет роута.
3. Сервис — 500, смотри логи пода.
4. Зависимость — таймаут к БД/Kafka/соседу.
5. Кэш — отдал устаревшее.

Пробы: liveness (перезапуск), readiness (не готов принимать трафик). Пока readiness красный, Service не шлёт трафик — тесты видят обрывы во время выката. Это не флаки теста, это выкат. Стратегия: ретраи на 502/503 во время deploy или ждать `rollout status`.

## 4. Кэш в проде

Redis / Hazelcast рядом с сервисами. После релиза или ручного SQL на QA кэш врёт (модуль 11). В K8s часто отдельный StatefulSet Redis. Сброс: удалить ключ, рестарт пода кэша (осторожно на общем стенде), вызов admin-endpoint если есть.

## 5. Практика в этом модуле

- разобрать цепочку «кто ответил 503»;
- прочитать «логи» и найти причину (OOM, probe, app exception);
- решить, ждать ли rollout;
- смоделировать stale cache после апдейта.

Big-задача — локализатор падения: по коду, заголовкам (какой сервис), и тексту лога вернуть слой (ingress/gateway/service/cache/db).

## 6. Что проверяют на техническом собеседовании

- Что такое под, сервис, ингресс.
- Как смотрите логи на стенде.
- Что происходит при выкате (readiness).
- Как кэш влияет на ваши проверки.

## Документация и видео

| Тип | Ресурс |
|---|---|
| Документация | [Kubernetes: Pods, Services, Ingress](https://kubernetes.io/docs/concepts/) |
| Документация | [kubectl cheat sheet](https://kubernetes.io/docs/reference/kubectl/cheatsheet/) |
| Документация | [OpenShift: Routes](https://docs.openshift.com/container-platform/latest/networking/routes/route-configuration.html) |
| Документация | [Spring Cloud Gateway](https://spring.io/projects/spring-cloud-gateway) |
| Статья | [Fowler: Microservices](https://martinfowler.com/articles/microservices.html) |

@video Jp866ltZBSk Зачем нужен Kubernetes — вводный вебинар Слёрма. Поды, зачем оркестратор. OpenShift-специфику (Route ≈ Ingress) добирайте docs.

## Чек-лист выхода из модуля

- [ ] Называю pod, service, ingress своими словами.
- [ ] Смотрю логи и describe, не только тело HTTP.
- [ ] Отличаю падение приложения от непрошедшего readiness.
- [ ] Бью и в gateway, и в сервис при локализации.
- [ ] Учитываю кэш после ручных правок данных.
