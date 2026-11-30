# Модуль 8. Generics, Stream API, Optional, лямбды

**Неделя 8 · ~7 часов · цель грейда: Junior+**

## Зачем этот модуль

Ответ API — это список объектов. Фильтровать статусы циклом `for` можно, но на ревью ждут три строки Stream API. Optional убирает половину NPE. Generics заставляют компилятор ловить «положили Integer в список строк».

Это язык, на котором написаны современные тестовые утилиты.

## 1. Generics: тип в угловых скобках

```java
List<String> ids = new ArrayList<>();
ids.add("ACC-1");
// ids.add(1);  // не скомпилируется
```

`List<String>` — «список строк», не «список чего угодно». Без дженерика (`List` сырой) компилятор молчит, а вы получите `ClassCastException` в рантайме.

Wildcard:

- `List<? extends Account>` — можно читать как `Account`, нельзя класть (кроме `null`).
- `List<? super Account>` — можно класть `Account`, читать только как `Object`.

Правило PECS: Producer Extends, Consumer Super. Для тестов достаточно: «если достаю элементы — `extends`, если кладу — `super`».

## 2. Лямбды и функциональные интерфейсы

Лямбда — метод без имени:

```java
Predicate<Integer> adult = age -> age >= 18;
Function<String, Integer> parse = Integer::parseInt;
```

Интерфейс с одним абстрактным методом — функциональный. Важные:

| Интерфейс | Смысл |
|---|---|
| `Predicate<T>` | `T → boolean` |
| `Function<T, R>` | `T → R` |
| `Consumer<T>` | `T → void` |
| `Supplier<T>` | `() → T` |

Method reference `Integer::parseInt` — та же лямбда, короче.

## 3. Stream API

Поток — не коллекция. Это конвейер: источник → промежуточные операции → терминальная.

```java
List<String> completed = transfers.stream()
    .filter(t -> t.status().equals("COMPLETED"))
    .map(Transfer::id)
    .toList();
```

| Операция | Что делает |
|---|---|
| `filter` | оставить по условию |
| `map` | преобразовать элемент |
| `flatMap` | «разгладить» вложенные коллекции |
| `distinct` | уникальные |
| `sorted` | сортировка |
| `limit` / `skip` | срез |
| `collect` / `toList` | собрать результат |
| `reduce` | свернуть в одно значение |
| `anyMatch` / `allMatch` / `noneMatch` | предикат на весь поток |
| `count` | количество |

Промежуточные операции ленивые: без терминальной ничего не выполнится. Поток одноразовый: второй `collect` на том же `Stream` бросит исключение.

`Collectors.groupingBy`, `joining`, `toMap` — то, чем группируют ответы API в отчёте.

## 4. Optional

`Optional<T>` — коробка, в которой значение может не быть. Возвращайте его из методов поиска, не из полей и не из параметров.

```java
Optional<Account> found = service.find("ACC-1");
int balance = found.map(Account::getBalance).orElse(-1);
Account required = found.orElseThrow(() -> new IllegalArgumentException("missing"));
```

Запрещено: `optional.get()` без проверки, `optional == null`, `return null` вместо `Optional.empty()`.

`orElseGet` вычисляет запасное значение только если пусто — для дорогих операций это важно.

## 5. Record (с Java 16)

Короткая неизменяемая модель:

```java
public record Transfer(String id, int amount, String status) {}
```

Компилятор сам даст конструктор, геттеры (`id()`, не `getId()`), `equals`, `hashCode`, `toString`. Для DTO ответа API — идеально.

## 6. Практика в этом модуле

- фильтр и map по списку переводов;
- groupingBy статусов;
- Optional вместо null;
- обобщённый метод, который работает для любого типа.

Big-задача — конвейер: из сырых строк ответа получить статистику по статусам, сумму completed и список id без циклов `for`. Если напишете цикл — задание пройдёт по смыслу, но вы потеряете смысл модуля.

## 7. Что проверяют на техническом собеседовании

- Чем `map` отличается от `flatMap`.
- Почему Stream одноразовый.
- Когда Optional уместен, а когда это маскировка плохого API.
- PECS хотя бы на уровне «читаю / пишу».

## Документация и видео

| Тип | Ресурс |
|---|---|
| Документация | [Oracle: Generics](https://docs.oracle.com/javase/tutorial/java/generics/) |
| Документация | [Oracle: Lambda Expressions](https://docs.oracle.com/javase/tutorial/java/javaOO/lambdaexpressions.html) |
| Документация | [Oracle: Aggregate Operations / Streams](https://docs.oracle.com/javase/tutorial/collections/streams/) |
| Справочник | [Java SE 21 API: Stream](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/stream/Stream.html) |
| Справочник | [Java SE 21 API: Optional](https://docs.oracle.com/en/java/javase/21/docs/api/java.base/java/util/Optional.html) |

@video 4PWfSmgiHKs Stream API максимально простым языком — Игорь Мешалкин. map/filter/collect. Затем сверьтесь с Oracle trail — это первоисточник.

## Чек-лист выхода из модуля

- [ ] Пишу `filter → map → collect` без цикла.
- [ ] Объясняю, почему нельзя дважды терминалить один Stream.
- [ ] Использую `Optional.orElse` / `orElseThrow`, не `get()`.
- [ ] Выбираю wildcard `extends` vs `super` по направлению данных.
- [ ] Описываю DTO через `record`.
