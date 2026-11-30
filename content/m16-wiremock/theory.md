# Модуль 16. Wiremock: стабы, моки, прокси

**Неделя 16 · ~6 часов · цель грейда: Middle**

## Зачем этот модуль

Соседний сервис лежит, отвечает 5 секунд или отдаёт прод-данные. Ваши тесты из-за этого красные — это не проверка вашего кода. WireMock поднимает HTTP-двойник с заданным поведением: успех, 500, задержка, битое тело.

## 1. Stub vs mock vs proxy

- **Stub** — «на этот запрос всегда такой ответ». Состояние не проверяем.
- **Mock** — stub плюс проверка, что нас **вызвали** как договаривались (`verify`).
- **Proxy** — проксируем реальный сервис и можем записывать ответы (record).

В разговоре «мок сервиса» обычно имеют в виду stub. На собеседовании лучше говорить точно.

## 2. Mapping

```json
{
  "request": {
    "method": "GET",
    "urlPath": "/scoring/ACC-1"
  },
  "response": {
    "status": 200,
    "jsonBody": { "score": 750, "risk": "LOW" },
    "headers": { "Content-Type": "application/json" }
  }
}
```

Сопоставление: метод, путь, query, заголовки, тело (JSON path, regex). Чем точнее request matcher, тем меньше «не тот стаб сработал».

Программный API:

```java
stubFor(get(urlEqualTo("/scoring/ACC-1"))
    .willReturn(okJson("{\"score\":750}")));
```

## 3. Ошибки и задержки

```java
stubFor(post("/pay")
    .willReturn(aResponse().withStatus(503).withFixedDelay(2000)));
```

Сценарии, которые обязаны быть в наборе:

- 200 валидный;
- 200 с пустым/битым JSON (контракт);
- 400/409 бизнес-ошибка;
- 401/403;
- 500/503;
- delay > таймаута клиента.

Без негативных стабов вы тестируете только счастливый путь соседа.

## 4. Response templating

Тело ответа зависит от запроса: `{{jsonPath request.body '$.id'}}`. Нужно, чтобы id в ответе совпадал с запросом. Не копируйте десять почти одинаковых mapping — шаблон.

## 5. Verify

```java
verify(postRequestedFor(urlEqualTo("/pay"))
    .withRequestBody(containing("ACC-1")));
verify(0, postRequestedFor(urlEqualTo("/pay")));
```

Verify превращает стаб в мок: «мы не просто получили ответ, мы вызвали соседа». Для идемпотентности: один вызов, не два.

## 6. Как встроить в фреймворк

- JUnit 5: `WireMockExtension` — поднятие на случайном порту, baseUri в спецификацию RestAssured.
- `@BeforeEach` reset всех стабов — изоляция.
- Фикстуры mapping в `src/test/resources/mappings`.
- В CI WireMock либо в том же JVM, либо контейнер (модуль 21).

Не оставляйте стабы от предыдущего теста: «зелёный не по тем данным».

## 7. Практика в этом модуле

- матчинг запроса (метод + путь + заголовок);
- выбор ответа по сценарию (ok/5xx/delay);
- подсчёт вызовов (verify);
- шаблон тела.

Big-задача — двойник скоринга: разные счета → разные ответы, неизвестный счёт → 404, повторный вызов считается, delay помечается как timeout.

## 8. Что проверяют на техническом собеседовании

- Чем stub отличается от mock.
- Как симулируете недоступность соседа.
- Где живёт mapping и как изолируете тесты.
- Когда лучше proxy/record, а когда ручной stub.

## Документация и видео

| Тип | Ресурс |
|---|---|
| Документация | [WireMock: Getting started](https://wiremock.org/docs/getting-started/) |
| Документация | [Stubbing](https://wiremock.org/docs/stubbing/) |
| Документация | [Verifying](https://wiremock.org/docs/verifying/) |
| Документация | [Response templating](https://wiremock.org/docs/response-templating/) |
| JUnit | [WireMock and JUnit 5](https://wiremock.org/docs/junit-jupiter/) |

@video _IarXJsFrtA Интеграционные тесты с WireMock — Oleh Pendrak. Стабы и JUnit 5. Детали API — в официальных docs, они короткие.

## Чек-лист выхода из модуля

- [ ] Поднимаю WireMock в тесте и направляю клиент на его порт.
- [ ] Симулирую 200, 4xx, 5xx и delay.
- [ ] Делаю verify числа вызовов.
- [ ] Сбрасываю стабы между тестами.
- [ ] Храню mapping в ресурсах, не в проде.
