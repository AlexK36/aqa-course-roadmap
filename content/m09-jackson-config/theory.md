# Модуль 9. Jackson, конфиги, работа с файлами

**Неделя 9 · ~6 часов · цель грейда: Junior+**

## Зачем этот модуль

API отдаёт JSON. Тест должен превратить его в объект, проверить поля и при необходимости собрать тело запроса обратно. Хардкод URL и токенов в классе — дефект: стенд, логин и таймаут живут в конфиге.

Jackson — де-факто стандарт JSON в Java. Его использует Spring, RestAssured (под капотом), почти каждый финтех-проект.

## 1. Сериализация и десериализация

- **Сериализация** — объект → JSON (отправка запроса).
- **Десериализация** — JSON → объект (разбор ответа).

```java
ObjectMapper mapper = new ObjectMapper();
Account account = mapper.readValue(json, Account.class);
String body = mapper.writeValueAsString(account);
```

Модель:

```java
public class Account {
    public String id;
    public int balance;
    public String currency;
}
```

Поля `public` — для учебного кода нормально. В проекте чаще геттеры/`record` плюс аннотации.

## 2. Аннотации, без которых ломаются тесты

| Аннотация | Зачем |
|---|---|
| `@JsonProperty("account_id")` | имя в JSON ≠ имя поля |
| `@JsonIgnore` | не сериализовать (токен, внутренности) |
| `@JsonIgnoreProperties(ignoreUnknown = true)` | сервер добавил поле — тест не падает |
| `@JsonFormat(pattern = "yyyy-MM-dd")` | даты |
| `@JsonInclude(Include.NON_NULL)` | не слать `null` в запросе |

`FAIL_ON_UNKNOWN_PROPERTIES` по умолчанию `true`. Для контрактных тестов это хорошо: лишнее поле — сигнал. Для e2e часто выключают, иначе каждый релиз бэкенда краснит UI-прогон.

Вложенные объекты и списки Jackson мапит сам, если типы указаны:

```java
public List<Item> items;
public Details details;
```

Для `Map` и коллекций с дженериками нужен `TypeReference`:

```java
List<Account> list = mapper.readValue(json, new TypeReference<List<Account>>() {});
```

## 3. Конфигурация окружений

Три слоя, которые путают новички:

1. **Код** — логика теста.
2. **Конфиг** — URL, логин, таймаут, флаги.
3. **Секреты** — пароли и токены. Не в git.

Форматы: `.properties`, YAML, JSON. Properties проще всего:

```
env=qa
baseUri=http://127.0.0.1:4173
timeoutMs=5000
```

Чтение:

```java
Properties props = new Properties();
try (InputStream in = Config.class.getResourceAsStream("/config.properties")) {
    props.load(in);
}
String uri = props.getProperty("baseUri");
```

Ресурс кладётся в `src/test/resources`. Это classpath, не «файл рядом с ноутбуком»: в CI относительный путь `./config.properties` не найдётся.

Профили: `config-qa.properties`, `config-prod.properties`, выбор через `-Denv=qa` или переменную окружения. Прод-секреты — в CI Variables, не в файле.

## 4. Файлы и ресурсы

```java
Path path = Path.of("src/test/resources/payload.json"); // хрупко
InputStream in = getClass().getResourceAsStream("/payload.json"); // правильно
String json = new String(in.readAllBytes(), StandardCharsets.UTF_8);
```

`Files.readString`, `Files.writeString` — для временных артефактов (скачанный отчёт). Для фикстур теста — только classpath.

Кодировка всегда UTF-8. Windows-1251 в JSON — источник «кракозябр» в Allure.

## 5. Практика в этом модуле

Платформа подключает Jackson как библиотеку задания (`libs: jackson`):

- разобрать JSON счёта в объект;
- сериализовать перевод и проверить ключи;
- прочитать properties и выбрать профиль;
- вытащить вложенное поле и список.

Big-задача — конфиг нескольких окружений плюс модель ответа с игнором неизвестных полей и переименованием `account_id` → `id`.

## 6. Что проверяют на техническом собеседовании

- Чем сериализация отличается от десериализации.
- Зачем `TypeReference` для списка.
- Куда класть тестовые JSON и почему не на диск рядом с классом.
- Как не закоммитить пароль.

## Документация и видео

| Тип | Ресурс |
|---|---|
| Документация | [Jackson Databind wiki](https://github.com/FasterXML/jackson-databind) |
| Документация | [Jackson annotations](https://github.com/FasterXML/jackson-annotations/wiki/Jackson-Annotations) |
| Документация | [Oracle: Properties](https://docs.oracle.com/javase/tutorial/essential/environment/properties.html) |
| Документация | [Oracle: File I/O](https://docs.oracle.com/javase/tutorial/essential/io/file.html) |

@video TUy_THnSHAA JSON в модель Java через Jackson — Vitaly Shalaev. Аннотации и вложенные объекты добирайте по Jackson wiki выше.

## Чек-лист выхода из модуля

- [ ] Десериализую JSON в класс и обратно без ручного парсера.
- [ ] Использую `TypeReference` для `List<T>`.
- [ ] Кладу фикстуры в `src/test/resources` и читаю через classpath.
- [ ] Выношу URL и таймаут в properties, секреты — не в git.
- [ ] Понимаю, когда игнорировать неизвестные поля, а когда падать.
