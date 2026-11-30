# Модуль 12. RestAssured: база и спецификации

**Неделя 12 · ~7 часов · цель грейда: Junior+**

## Зачем этот модуль

Модуль 3 научил делать запрос руками. Теперь тот же запрос — в JUnit, читаемый как спецификация: given / when / then. RestAssured — стандарт API-автоматизации на Java в финтехе.

## 1. Анатомия вызова

```java
given()
    .baseUri("http://127.0.0.1:4173")
    .header("Authorization", "Bearer " + token)
    .contentType(ContentType.JSON)
    .body(payload)
.when()
    .post("/api/v1/transfers")
.then()
    .statusCode(201)
    .body("status", equalTo("COMPLETED"));
```

- **given** — предусловия: URI, заголовки, тело, параметры.
- **when** — действие: метод и путь.
- **then** — проверки.

Логирование на время отладки: `given().log().all()` и `then().log().ifValidationFails()`. В CI постоянный `log().all()` на тысяче тестов утопит артефакт.

## 2. Спецификации — вынести повтор

```java
RequestSpecification req = new RequestSpecBuilder()
    .setBaseUri(config.baseUri())
    .setContentType(ContentType.JSON)
    .addHeader("X-Request-Id", UUID.randomUUID().toString())
    .build();

ResponseSpecification ok = new ResponseSpecBuilder()
    .expectStatusCode(200)
    .expectContentType(ContentType.JSON)
    .build();

given().spec(req).when().get("/api/accounts/ACC-1").then().spec(ok);
```

Без спецификаций каждый тест копирует baseUri и заголовки. Завтра сменится префикс `/api/v1` — правите одно место.

## 3. Параметры и пути

```java
given()
    .pathParam("id", "ACC-1")
    .queryParam("include", "cards")
.when()
    .get("/api/accounts/{id}");
```

Тело: строка JSON, `Map`, или объект Jackson — RestAssured сериализует сам, если Jackson на classpath.

Файлы и multipart — для загрузки документов, не для JSON API.

## 4. Извлечение для цепочки

```java
String id = given().spec(req)
    .body(payload)
.when().post("/api/v1/transfers")
.then().statusCode(201)
.extract().path("id");

given().spec(req).when().get("/api/v1/transfers/{id}", id)
.then().body("status", equalTo("COMPLETED"));
```

Цепочка «создал → прочитал → удалил» — нормальный API-сценарий. Не тащите состояние между тестовыми методами через static-поля: это и есть флаки.

## 5. Что проверять (повторение модуля 3, уже в коде)

1. Код ответа.
2. Тип и наличие ключевых полей.
3. Бизнес-инвариант (сумма, статус).
4. Негатив: 400/401/403/404/409.
5. Идемпотентность, если заявлена.

Проверять только `statusCode(200)` — работа не сделана.

## 6. Практика в этом модуле

Библиотеки RestAssured в раннере нет — вы реализуете тот же контракт: сборка запроса (URI, метод, заголовки, тело), слияние со спецификацией, решение «какой URL получится». Это учит модели, а не магии статических импортов.

На своём проекте поставьте RestAssured в `build.gradle` и пробейте стенд курса: `GET /bench/__health`, `POST /bench/__reset`, перевод.

## 7. Что проверяют на техническом собеседовании

- Написать given/when/then на доске.
- Зачем RequestSpecification.
- Как вытащить поле и пойти в следующий запрос.
- Чем RestAssured лучше «голого» HttpClient для тестов.

## Документация и видео

| Тип | Ресурс |
|---|---|
| Документация | [Rest Assured Usage Guide](https://github.com/rest-assured/rest-assured/wiki/Usage) |
| Документация | [Rest Assured Getting Started](https://github.com/rest-assured/rest-assured/wiki/GettingStarted) |
| Стенд курса | `GET http://127.0.0.1:4173/bench` — описание API |

@video 8oqkB9XN8RM RestAssured. Автотесты API. Основы — Code&Test. given/when/then. Сверьтесь с Usage Guide — это первоисточник синтаксиса.

## Чек-лист выхода из модуля

- [ ] Пишу читаемый given/when/then без копипасты URI.
- [ ] Выношу Request/Response Specification.
- [ ] Извлекаю id и использую в следующем запросе.
- [ ] Логирую только при падении.
- [ ] Проверяю не только код, но и тело.
