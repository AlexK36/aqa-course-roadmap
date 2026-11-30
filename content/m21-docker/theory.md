# Модуль 21. Docker: Dockerfile, compose, Selenoid

**Неделя 21 · ~7 часов · цель грейда: Middle**

## Зачем этот модуль

«На моей машине работает» — конец карьеры в команде с CI. Docker даёт тот же JDK, ту же БД, те же браузеры. В модуле 19 remote WebDriver был идеей; здесь вы поднимаете **Selenoid** — Grid, где каждая сессия браузера это контейнер. Стенд «приложение + БД + WireMock + браузеры» поднимается одной командой.

## 1. Образ и контейнер

- **Образ** — неизменяемый снимок (слои).
- **Контейнер** — запущенный экземпляр образа.
- **Реестр** — Docker Hub, GitLab Registry, внутренний Artifactory.

```bash
docker build -t aqa-tests:1.0 .
docker run --rm aqa-tests:1.0
docker ps
docker logs <id>
```

## 2. Dockerfile

```dockerfile
FROM eclipse-temurin:21-jdk
WORKDIR /app
COPY gradlew settings.gradle build.gradle ./
COPY gradle gradle
RUN ./gradlew --version
COPY src src
CMD ["./gradlew", "test"]
```

Слои кэшируются сверху вниз. Сначала копируйте файлы зависимостей, потом исходники — иначе каждая правка теста качает мир заново.

**Multi-stage**: в одном этапе собираете, в другом — только JRE + jar. Для тестов часто оставляют JDK, потому что нужен компилятор.

Не кладите секреты в образ. `ENV PASSWORD=...` попадёт в историю слоёв.

`.dockerignore`: `build/`, `.gradle/`, `.git/` — меньше контекст, быстрее сборка.

## 3. docker-compose для стенда

```yaml
services:
  db:
    image: postgres:16
    environment:
      POSTGRES_PASSWORD: test
  wiremock:
    image: wiremock/wiremock:3.3.1
    volumes: ["./mappings:/home/wiremock/mappings"]
  app:
    build: ./app
    depends_on: [db, wiremock]
  tests:
    build: .
    depends_on: [app]
    environment:
      BASE_URI: http://app:8080
```

Сервисы видят друг друга по имени хоста (`http://app:8080`). С хоста — через порты `ports`. Путаница «localhost внутри контейнера» — классика: localhost там сам контейнер, не ваш ноут.

## 4. Тесты в контейнере и Selenoid

Варианты прогона:

1. Тесты на агенте CI, приложение в compose.
2. Тесты тоже контейнер в той же сети.
3. Браузеры — Selenoid в той же сети, `remoteUrl=http://selenoid:4444/wd/hub`.

**Selenoid** — это Selenium Grid на Docker: хаб читает `browsers.json` и на каждую сессию поднимает контейнер с нужной версией Chrome/Firefox. Не отдельный продукт «вместо WebDriver», а реализация remote из модуля 19.

```json
{
  "chrome": {
    "default": "120.0",
    "versions": {
      "120.0": {
        "image": "selenoid/chrome:120.0",
        "port": "4444",
        "path": "/"
      }
    }
  }
}
```

В compose Selenoid видит Docker socket (чтобы стартовать браузеры) и ту же сеть, что тесты:

```yaml
services:
  selenoid:
    image: aerokube/selenoid:1.11.3
    volumes:
      - /var/run/docker.sock:/var/run/docker.sock
      - ./browsers.json:/etc/selenoid/browsers.json:ro
      - ./video:/opt/selenoid/video
    command: ["-conf", "/etc/selenoid/browsers.json", "-limit", "4"]
    shm_size: "2gb"
  tests:
    build: .
    depends_on: [app, selenoid]
    environment:
      BASE_URI: http://app:8080
      REMOTE_URL: http://selenoid:4444/wd/hub
```

С хоста `localhost:4444` — если пробросили порт. Из контейнера `tests` — только `http://selenoid:4444/wd/hub`, не localhost: это тот же урок, что с `app`.

Chrome в контейнере часто просит `--no-sandbox` и `shm_size` 2g — иначе падает по памяти, и это не баг теста. Видео сессии (`enableVNC` / video) кладут в volume и забирают в CI как артефакт вместе со скриншотами из модуля 20.

Лимит `-limit` — те же слоты пула из модуля 19, только теперь это реальные контейнеры, а не вкладки на ноутбуке.

## 5. Практика в этом модуле

- порядок слоёв Dockerfile (что инвалидирует кэш);
- резолв хостов в compose (когда localhost нельзя — в том числе `REMOTE_URL` на Selenoid);
- `.dockerignore`;
- отличить секреты в ENV от runtime-переменных CI.

Big-задача — валидатор compose-стенда: все сервисы, которые тесты вызывают, объявлены; нет `localhost` в BASE_URI внутри сети; порты не конфликтуют.

Локально: установите Docker, поднимите `hello-world`, потом любой compose из документации Postgres. Без этого теория пустая.

## 6. Что проверяют на техническом собеседовании

- Чем образ отличается от контейнера.
- Зачем слои и multi-stage.
- Как тесты ходят в сервис в compose (имя хоста, не localhost).
- Что такое Selenoid и зачем `browsers.json` + `remoteUrl`.

## Документация и видео

| Тип | Ресурс |
|---|---|
| Документация | [Docker: Get started](https://docs.docker.com/get-started/) |
| Документация | [Dockerfile reference](https://docs.docker.com/engine/reference/builder/) |
| Документация | [Compose file](https://docs.docker.com/compose/compose-file/) |
| Образ JDK | [Eclipse Temurin](https://hub.docker.com/_/eclipse-temurin) |
| WireMock | [WireMock Docker](https://hub.docker.com/r/wiremock/wiremock) |
| Selenoid | [Aerokube Selenoid](https://aerokube.com/selenoid/latest/) |
| Конфиг браузеров | [browsers.json](https://aerokube.com/selenoid/latest/#_browsers_json) |

@video _uZQtRyF6Eg Docker для начинающих — Богдан Стащук. Образы, контейнеры, Dockerfile, volumes, compose. После просмотра соберите свой образ с `./gradlew test --help`.

## Чек-лист выхода из модуля

- [ ] Собираю и запускаю образ.
- [ ] Пишу Dockerfile, где кэш зависимостей не сбрасывается правкой теста.
- [ ] Поднимаю два сервиса в compose и стучусь по имени хоста.
- [ ] Не использую localhost из контейнера к соседнему сервису.
- [ ] Не вшиваю пароли в образ.
- [ ] Объясняю Selenoid: контейнер на сессию, `browsers.json`, `remoteUrl` в той же сети.
