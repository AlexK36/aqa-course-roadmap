# Модуль 13. RestAssured: матчеры, JSON Schema, авторизация

**Неделя 13 · ~7 часов · цель грейда: Middle**

## Зачем этот модуль

Код 200 с телом `{"status":"COMPLITED"}` (опечатка) — зелёный тест, если вы проверяете только статус. Контрактные проверки ловят изменение схемы раньше, чем бизнес это заметит.

## 1. Hamcrest-матчеры

```java
.then()
    .body("amount", equalTo(1000))
    .body("status", anyOf(equalTo("COMPLETED"), equalTo("PENDING")))
    .body("tags", hasItem("internal"))
    .body("items.size()", greaterThan(0))
    .body("id", not(emptyOrNullString()));
```

Частые: `equalTo`, `notNullValue`, `hasItem`, `hasSize`, `everyItem`, `greaterThan`, `matchesRegex`.

`jsonPath` — язык путей:

- `accounts[0].id`
- `accounts.find { it.currency == 'RUB' }.balance`
- `accounts.collect { it.id }`

```java
int balance = response.jsonPath().getInt("balance");
List<String> ids = response.jsonPath().getList("accounts.id");
```

## 2. JSON Schema

Схема — контракт: какие поля, какие типы, что обязательно.

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "required": ["id", "balance", "currency"],
  "properties": {
    "id": { "type": "string" },
    "balance": { "type": "integer", "minimum": 0 },
    "currency": { "type": "string", "enum": ["RUB", "USD", "EUR"] }
  }
}
```

```java
.then().body(matchesJsonSchemaInClasspath("schemas/account.json"));
```

Падение по схеме означает: бэкенд сломал договор. Это ценнее падения по `equalTo(150000)` — конкретное значение на QA-стенде завтра другое.

Храните схемы в `src/test/resources/schemas`. Версионируйте вместе с тестами. Когда бэкенд сознательно меняет контракт — меняется схема, и это видно в PR.

## 3. Авторизация в тестах

- **Basic**: `given().auth().basic(user, pass)` или заголовок.
- **Bearer / JWT**: логин один раз в `@BeforeAll`, токен в спецификацию. Не логиньтесь в каждом тесте без нужды.
- **OAuth2 client credentials**: служебный клиент для автотестов, не личный аккаунт сотрудника.

Протухший токен → 401. Нет прав → 403. Оба сценария — обязательные негативные тесты, не «потом».

Фильтры RestAssured: можно добавить `Filter`, который подставляет токен и ретраит 401 один раз. Это инфраструктура фреймворка, не копипаста в каждом классе.

## 4. Таймауты и ретраи

```java
given().config(RestAssured.config()
    .httpClient(HttpClientConfig.httpClientConfig()
        .setParam("http.connection.timeout", 5000)));
```

Ретраи имеют смысл на 429/503 и на сетевой обрыв. Ретраи на 400 — маскировка бага. Idempotency-Key на POST при ретрае обязателен, иначе двойное списание (модуль 3).

## 5. Практика в этом модуле

- матчер по jsonPath;
- упрощённая проверка схемы (required + types);
- разбор JWT payload без проверки подписи (в тестах payload читается);
- решение «ретраить или нет» по коду ответа.

Big-задача — цепочка: логин → токен в spec → создание ресурса → schema + бизнес-проверки → негатив без токена.

## 6. Что проверяют на техническом собеседовании

- Зачем схема, если уже есть assert на поля.
- jsonPath для массива.
- Как храните токен и как обновляете.
- 401 vs 403 на вашем проекте.

## Документация и видео

| Тип | Ресурс |
|---|---|
| Документация | [Rest Assured: JSON Schema validation](https://github.com/rest-assured/rest-assured/wiki/Usage#json-schema-validation) |
| Стандарт | [JSON Schema](https://json-schema.org/learn/getting-started-step-by-step) |
| Документация | [Hamcrest matchers](https://hamcrest.org/JavaHamcrest/javadoc/2.2/org/hamcrest/Matchers.html) |
| JWT | [jwt.io](https://jwt.io/) — разобрать payload |

@video mkpJIZWQlHY Что такое REST API: HTTP, контракт, Swagger/OpenAPI — Максим Иглин. Затем Usage Guide RestAssured про schema и jsonPath.

## Чек-лист выхода из модуля

- [ ] Падаю на изменении типа поля, не только на 500.
- [ ] Храню JSON Schema рядом с тестами.
- [ ] Выношу токен в спецификацию, не в каждый метод.
- [ ] Ретраю только идемпотентные и «временные» ошибки.
- [ ] Достаю вложенные поля через jsonPath.
