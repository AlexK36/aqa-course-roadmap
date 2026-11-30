# Модуль 17. Selenium WebDriver: локаторы и ожидания

**Неделя 17 · ~8 часов · цель грейда: Junior+**

## Зачем этот модуль

UI всё ещё единственный способ увидеть то, что видит клиент банка: JS, редиректы, вёрстка. Selenium WebDriver — протокол «тест управляет браузером». Плохие UI-тесты мигают. Хорошие — без `Thread.sleep`.

Стенд: `GET /bench/ui`.

## 1. Архитектура

Тест → клиент WebDriver → драйвер браузера (ChromeDriver) → браузер. Selenium 4 говорит с браузером по W3C WebDriver. «Selenium IDE» для курса не нужен: это запись кликов, не фреймворк.

## 2. Локаторы

Ищите стабильное, не визуальное.

| Стратегия | Пример | Когда |
|---|---|---|
| `id` | `account` | Лучший, если id стабилен |
| `name` | `amount` | Формы |
| CSS | `#amount`, `.btn-primary`, `[data-testid='pay']` | Основной выбор |
| XPath | `//button[text()='Перевести']` | Текст, оси, сложная иерархия |
| link text | `Выйти` | Ссылки |

Правила:

- Не привязывайтесь к `div/div[3]/span[2]` — вёрстка живёт неделю.
- Просите у фронта `data-testid`.
- CSS проще и обычно быстрее; XPath — когда нужен текст или «родитель».

```java
By amount = By.cssSelector("[name='amount']");
By submit = By.xpath("//button[normalize-space()='Перевести']");
```

## 3. Ожидания

**Неявное** (`implicitlyWait`) — глобальный таймаут на поиск элемента. Смешивать с явным — источник путаницы. В новых проектах implicit = 0.

**Явное** — ждать условие:

```java
WebDriverWait wait = new WebDriverWait(driver, Duration.ofSeconds(10));
wait.until(ExpectedConditions.elementToBeClickable(submit)).click();
```

Частые условия: `visibilityOfElementLocated`, `elementToBeClickable`, `textToBePresentInElement`, `urlContains`, `invisibilityOf`.

`Thread.sleep` запрещён. Он либо мало (флаки), либо много (медленный сьют).

## 4. Формы, iframe, алерты, вкладки

- Форма: `clear` + `sendKeys`, не забывать, что React-поля иногда не слушают нативное clear — тогда JS или Actions.
- iframe: `driver.switchTo().frame(...)`, потом обратно `defaultContent()`. Без switch элемент «не находится».
- alert: `switchTo().alert().accept()`.
- вкладки: `getWindowHandles()`, переключиться на новую, закрыть, вернуться.

## 5. Почему тесты мигают

- ждали появления, кликнули до clickable (перекрытие спиннером);
- анимация;
- данные другого теста;
- нестабильный локатор;
- sleep «иногда хватает».

Лечение: явные ожидания, свои ExpectedConditions, изоляция данных, `data-testid`.

## 6. Практика в этом модуле

WebDriver в раннере не поднимаем — моделируем то, из-за чего падают тесты:

- выбрать лучший локатор из кандидатов;
- решить, готово ли условие ожидания;
- разобрать CSS vs XPath;
- смоделировать iframe-стек (нужен switch или нет).

Big-задача — планировщик шагов UI: последовательность «найти, ждать clickable, клик, ждать URL» без sleep, с таймаутом.

Локально: Chrome + Selenium, открыть `/bench/ui`, залогиниться и провести перевод без sleep.

## 7. Что проверяют на техническом собеседовании

- Написать CSS и XPath к кнопке.
- Чем explicit wait лучше sleep.
- Как работать с iframe и новой вкладкой.
- Почему тест «иногда падает» и что вы сделали.

## Документация и видео

| Тип | Ресурс |
|---|---|
| Документация | [Selenium WebDriver](https://www.selenium.dev/documentation/webdriver/) |
| Документация | [Locators](https://www.selenium.dev/documentation/webdriver/elements/locators/) |
| Документация | [Waits](https://www.selenium.dev/documentation/webdriver/waits/) |
| Документация | [Selenium 4 W3C](https://www.selenium.dev/documentation/webdriver/getting_started/) |

@video CC5wB4kKC8g Selenium и Selenide с нуля на Java. Урок 1 — IT UNLOCKED. Локаторы и первый тест. Waits учите по документации Selenium, не через `Thread.sleep`.

## Чек-лист выхода из модуля

- [ ] Пишу CSS и XPath, не зависящие от позиции в DOM.
- [ ] Использую WebDriverWait, не sleep.
- [ ] Переключаюсь в iframe и обратно.
- [ ] Объясняю причину flaky UI-теста.
- [ ] Прохожу сценарий на `/bench/ui` локально.
