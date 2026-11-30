# Модуль 18. Selenide, PageObject, Allure

**Неделя 18 · ~8 часов · цель грейда: Middle**

## Зачем этот модуль

Сырой Selenium многословен: wait, driver, By. Selenide прячет это: `$("#amount").shouldBe(visible).setValue("100")`. PageObject раскладывает страницы по классам. Allure делает отчёт, который можно показать на собеседовании.

Так выглядят UI-проекты в вакансиях, не `test1.java` на 400 строк.

## 1. Selenide vs Selenium

Selenide — обёртка над WebDriver:

- `$` / `$$` — поиск;
- умные ожидания на каждом действии и `should*`;
- скриншот и html при падении;
- понятные ошибки.

```java
open("/bench/ui");
$("#login").setValue("ivan");
$("#password").setValue("secret");
$("[type=submit]").click();
$(".balance").shouldHave(text("150000"));
```

Конфиг: `baseUrl`, таймаут, браузер — через `Configuration` или properties (модуль 9).

Selenium всё ещё нужен: понять протокол, редкие API, Grid. Selenide не отменяет модуль 17.

## 2. Page Object и компоненты

Страница — класс. Локаторы и действия — внутри. Тест говорит языком бизнеса.

```java
public class LoginPage {
    private final SelenideElement login = $("#login");
    private final SelenideElement password = $("#password");
    private final SelenideElement submit = $("[type=submit]");

    public TransferPage loginAs(String user, String pass) {
        login.setValue(user);
        password.setValue(pass);
        submit.click();
        return new TransferPage();
    }
}
```

Правила:

- тест не знает CSS;
- одна страница — один класс, повторяющийся виджет — компонент (`Header`, `AccountCard`);
- методы возвращают следующую страницу или this для fluent;
- ассерты либо в page (`shouldBeLoggedIn`), либо в тесте — выберите одно и держитесь.

Page Factory (`@FindBy`) в чистом Selenium — родственник. В Selenide достаточно полей-элементов.

## 3. Allure

Allure собирает шаги, статусы, вложения.

```java
@Step("Логин как {user}")
public TransferPage loginAs(String user, String pass) { ... }

@Attachment(value = "response", type = "application/json")
public String attach(String body) { return body; }
```

При падении Selenide + адаптер кладут скриншот. В CI отчёт — артефакт job (модуль 20).

Шаги должны читаться как сценарий: «Открыл перевод», «Ввёл 1000», «Увидел статус COMPLETED». Не «клик div.btn».

## 4. Слои проекта

```
tests/          # сценарии, @DisplayName, @Tag
pages/          # PageObject
components/     # куски UI
api/            # RestAssured-клиенты (смешанный e2e)
config/
```

UI-тест, который ходит только в UI, медленный. Часто логин делают API-вызовом, UI проверяет одну форму. Это нормально и ближе к пирамиде.

## 5. Практика в этом модуле

- разобрать, какой код принадлежит page, а какой — тесту;
- собрать цепочку шагов отчёта;
- пометить, что должно попасть во вложение при падении;
- выбрать компонент vs страница.

Big-задача — мини-PageObject логина и перевода: методы возвращают страницы, шаг Allure именуется по-деловому, локаторы не торчат в тесте.

## 6. Что проверяют на техническом собеседовании

- Показать структуру UI-проекта.
- Зачем PageObject, чем плох «весь сценарий в одном тесте».
- Как устроен Allure-отчёт, что прикладываете при падении.
- Чем Selenide помог со стабильностью.

## Документация и видео

| Тип | Ресурс |
|---|---|
| Документация | [Selenide: Quick start](https://selenide.org/quick-start.html) |
| Документация | [Selenide: Javadoc / API](https://selenide.org/documentation.html) |
| Документация | [Allure Report](https://allurereport.org/docs/) |
| Документация | [Allure JUnit 5](https://allurereport.org/docs/junit5/) |
| Паттерн | [Martin Fowler: PageObject](https://martinfowler.com/bliki/PageObject.html) |

@video pbvJ8rmh7Ws Андрей Солнцев — воркшоп: проект автоматизации с нуля (Heisenbug). Selenide, JUnit, Allure. Если мелькнёт Selenoid — это Docker, его разберём в модуле 21. Автор библиотеки — первоисточник практики.

## Чек-лист выхода из модуля

- [ ] Пишу сценарий через PageObject, без CSS в тесте.
- [ ] Выделяю повторяющийся виджет в компонент.
- [ ] Вешаю `@Step` так, что Allure читается как чек-лист.
- [ ] При падении есть скриншот.
- [ ] Логин по возможности выношу из UI на API.
