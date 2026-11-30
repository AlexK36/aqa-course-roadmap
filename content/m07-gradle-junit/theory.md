# Модуль 7. Gradle, структура проекта, JUnit 5

**Неделя 7 · ~8 часов · цель грейда: Junior+**

## Зачем этот модуль

До сих пор тесты жили «в воздухе»: платформа компилировала ваши файлы сама. В команде тесты живут в проекте: `src/test/java`, `build.gradle`, `./gradlew test`. Без этого не будет ни RestAssured, ни CI.

К концу модуля вы собираете проект одной командой и понимаете, что делает каждая аннотация JUnit 5.

## 1. Зачем сборщик

Java-проект — это не «папка с `.java`». Это исходники, зависимости, тесты, отчёты. Сборщик (Gradle или Maven) знает, как это склеить.

**Gradle wrapper** (`gradlew` / `gradlew.bat`) — скрипт, который скачивает нужную версию Gradle. Коллега клонирует репозиторий и запускает `./gradlew test` без установки Gradle руками. Это стандарт: wrapper коммитят в git.

```
project/
  gradle/wrapper/
  gradlew
  build.gradle
  settings.gradle
  src/
    main/java/          # прод-код (клиенты, модели)
    test/java/          # тесты
    test/resources/     # json, yaml, схемы
```

Правило: тесты не лежат рядом с прод-кодом. Пакет теста обычно зеркалит пакет класса: `com.bank.api.TransferClient` → `com.bank.api.TransferClientTest`.

## 2. Зависимости

Координата Maven/Gradle: `group:name:version`.

```gradle
plugins {
    id 'java'
}

repositories { mavenCentral() }

dependencies {
    testImplementation 'org.junit.jupiter:junit-jupiter:5.11.4'
    testRuntimeOnly 'org.junit.platform:junit-platform-launcher'
}

test {
    useJUnitPlatform()
}
```

- `implementation` — нужно в проде (Jackson, RestAssured).
- `testImplementation` — только в тестах (JUnit, WireMock).
- `testRuntimeOnly` — нужно запустить, но не компилировать (launcher).

Версии фиксируйте. `latest.release` в тестах — способ сломать пайплайн в пятницу вечером.

## 3. Жизненный цикл JUnit 5

Порядок на один тестовый класс:

```
@BeforeAll          // один раз на класс, метод static
  @BeforeEach       // перед каждым @Test
    @Test
  @AfterEach
@AfterAll
```

```java
class TransferTest {

    @BeforeEach
    void resetBench() {
        // подготовка данных
    }

    @Test
    void completesTransfer() {
        assertEquals(201, status);
    }
}
```

Имена методов — поведение, не `test1`. Префикс `test` запрещён правилами курса: `completesTransfer`, не `testTransfer`.

`@Nested` группирует сценарии внутри класса: «успех», «ошибки валидации», «авторизация». На ревью так проще читать.

## 4. Assertions

```java
assertEquals(201, status);
assertTrue(body.contains("COMPLETED"));
assertThrows(IllegalArgumentException.class, () -> parse("-1"));
assertAll(
    () -> assertEquals("RUB", currency),
    () -> assertTrue(amount > 0)
);
```

`assertAll` собирает все провалы, а не падает на первом. Для ответа API это важно: иначе чините поля по одному.

Сообщение assertion — третьим аргументом или лямбдой, если оно дорогое: `() -> "body=" + body`.

## 5. Параметризованные тесты

Один тест, много входов. Это и есть классы эквивалентности из модуля 1, только исполняемые.

```java
@ParameterizedTest
@CsvSource({
    "17, false",
    "18, true",
    "65, true",
    "66, false"
})
void ageBoundary(int age, boolean valid) {
    assertEquals(valid, AgeRules.isAdult(age));
}
```

Источники: `@ValueSource`, `@CsvSource`, `@MethodSource`, `@EnumSource`. Если копируете `@Test` пять раз с разными числами — это должен быть parameterized.

## 6. Теги и порядок

```java
@Tag("smoke")
@Tag("api")
```

В CI дымовые тесты гоняют на каждый PR, полный набор — ночью. Порядок методов по умолчанию **не определён**. Если тесты зависят друг от друга — это дефект дизайна, не «надо @Order».

## 7. Практика в этом модуле

Gradle в браузере не установишь, поэтому задачи моделируют то, что делает сборка и раннер:

- разобрать координату зависимости;
- вычислить порядок lifecycle-хуков;
- разобрать строки `@CsvSource`;
- собрать отчёт прогона (passed/failed/skipped).

Big-задача — мини-раннер: список методов с аннотациями, порядок вызова, итог. Это упрощённый JUnit.

На своём компьютере дополнительно: `gradle init`, один тестовый класс, `./gradlew test`. Это не проверяется платформой, но без этого модуль не закрыт «по-настоящему».

## 8. Что проверяют на техническом собеседовании

- Зачем wrapper и чем `testImplementation` отличается от `implementation`.
- Порядок `@BeforeEach` / `@AfterEach`.
- Когда parameterized лучше пяти копий `@Test`.
- Как гонять smoke-набор по тегу.

## Документация и видео

| Тип | Ресурс |
|---|---|
| Документация | [JUnit 5 User Guide](https://docs.junit.org/current/user-guide/) |
| Документация | [Gradle User Manual: Java Testing](https://docs.gradle.org/current/userguide/java_testing.html) |
| Документация | [Gradle Wrapper](https://docs.gradle.org/current/userguide/gradle_wrapper.html) |
| Справочник | [JUnit 5 Assertions](https://docs.junit.org/current/user-guide/#writing-tests-assertions) |

@video xUb5Ntz8JWM JUnit 5 с нуля: первый тест, ассерты и lifecycle — Oleh Pendrak. Gradle смотрите по официальному User Guide: `./gradlew test` важнее длинного «курса по сборщику».

## Чек-лист выхода из модуля

- [ ] Собираю Java-проект через `./gradlew test` локально.
- [ ] Объясняю разницу `implementation` и `testImplementation`.
- [ ] Называю порядок lifecycle-аннотаций.
- [ ] Пишу parameterized-тест вместо копипасты.
- [ ] Именую тесты как поведение, без префикса `test`.
- [ ] Знаю, зачем `@Tag("smoke")` в CI.
