# Модуль 10. SQL: SELECT, JOIN, агрегаты, подзапросы

**Неделя 10 · ~7 часов · цель грейда: Junior+**

## Зачем этот модуль

API сказал 200 и `status: COMPLETED`. Это ещё не доказательство. Доказательство — строка в `transfers` и уменьшенный `balance` в `accounts`. Автотестировщик, который не пишет JOIN, проверяет только фасад.

К концу модуля вы пишете запрос, которым подтверждаете перевод по двум таблицам.

## 1. Что такое таблица и ключ

Реляционная БД — набор таблиц. Строка — факт, столбец — поле.

- **PRIMARY KEY** — уникальный идентификатор строки.
- **FOREIGN KEY** — ссылка на ключ другой таблицы.
- **NULL** — «значения нет», это не `0` и не `''`.

Типичная схема банка в учебном стенде:

```
accounts(id, owner, currency, balance, blocked)
transfers(id, from_id, to_id, amount, status)
```

`from_id` и `to_id` ссылаются на `accounts.id`.

## 2. SELECT, WHERE, ORDER BY

```sql
SELECT id, balance
FROM accounts
WHERE currency = 'RUB' AND blocked = 0
ORDER BY balance DESC;
```

- `WHERE` фильтрует **строки**.
- `AND` / `OR` / `NOT`, скобки как в Java.
- `LIKE 'IVAN%'` — префикс, `%` — любой хвост.
- `IN ('ACC-1', 'ACC-2')`, `BETWEEN 100 AND 500`.
- `IS NULL` / `IS NOT NULL` — не `= NULL`.

`SELECT *` в тестах допустим для отладки, в регрессе лучше явный список: иначе новый столбец ломает разбор.

## 3. JOIN

JOIN склеивает строки по условию.

| Вид | Что останется |
|---|---|
| `INNER JOIN` | только пары, где ключ нашёлся с обеих сторон |
| `LEFT JOIN` | все слева, справа — NULL если нет пары |
| `RIGHT JOIN` | наоборот |
| `FULL JOIN` | все из обеих (SQLite не умеет) |

```sql
SELECT t.id, a.owner, t.amount
FROM transfers t
INNER JOIN accounts a ON a.id = t.from_id
WHERE t.status = 'COMPLETED';
```

Ошибка новичка: забыть `ON` и получить декартово произведение (каждая строка с каждой).

Self-join — когда таблица соединяется сама с собой: перевод с двух сторон, иерархия.

## 4. Агрегаты и GROUP BY

```sql
SELECT currency, COUNT(*) AS n, SUM(balance) AS total
FROM accounts
GROUP BY currency
HAVING SUM(balance) > 0;
```

`WHERE` фильтрует до группировки, `HAVING` — после. `COUNT(*)` считает строки, `COUNT(col)` — не-NULL значения.

Агрегаты: `COUNT`, `SUM`, `AVG`, `MIN`, `MAX`. В SELECT без агрегата можно брать только столбцы из `GROUP BY`.

## 5. Подзапросы, EXISTS, UNION

```sql
SELECT id FROM accounts
WHERE balance > (SELECT AVG(balance) FROM accounts);

SELECT id FROM accounts a
WHERE EXISTS (
    SELECT 1 FROM transfers t WHERE t.from_id = a.id
);
```

`EXISTS` останавливается на первой найденной строке — часто быстрее, чем `IN (большой SELECT)`.

`UNION` склеивает результаты и убирает дубли; `UNION ALL` дубли оставляет и быстрее.

## 6. Как этим проверяют API

Минимальный набор после `POST /transfers`:

1. В `transfers` появилась строка с нужными `from`, `to`, `amount`, `status`.
2. Баланс отправителя уменьшился, получателя — увеличился.
3. Повтор с тем же `Idempotency-Key` не создал вторую строку.

Тест, который проверяет только JSON, пропускает «ответили 200, в БД не записали».

## 7. Практика в этом модуле

Задания гоняются на настоящем SQLite через JDBC:

- выбрать счета по условию;
- JOIN перевода и владельца;
- агрегат по валюте;
- подзапрос «счета без переводов».

Big-задача — проверка инварианта перевода одним запросом (или двумя, которые тест склеит): кто, сколько, какой статус, сходимость балансов.

## 8. Что проверяют на техническом собеседовании

- Написать JOIN двух-трёх таблиц на бумаге.
- Разница `WHERE` и `HAVING`.
- `INNER` vs `LEFT` на примере «счета без переводов».
- Почему `= NULL` не работает.

## Документация и видео

| Тип | Ресурс |
|---|---|
| Учебник | [SQLite Language](https://www.sqlite.org/lang.html) — диалект стенда |
| Учебник | [PostgreSQL Tutorial: SELECT / JOIN](https://www.postgresql.org/docs/current/tutorial-select.html) |
| Практика | [SQLBolt](https://sqlbolt.com/) — интерактивные упражнения |
| Справочник | [SQLite: NULL Handling](https://www.sqlite.org/nulls.html) |

@video 5sG9kmXYsKU SQL для начинающих за 1 час — Влад Мишустин. Таблицы, SELECT, JOIN. Установку MySQL можно пропустить: в курсе SQLite.

## Чек-лист выхода из модуля

- [ ] Пишу `SELECT` с `WHERE`, `ORDER BY` и явным списком столбцов.
- [ ] Соединяю две таблицы `INNER JOIN` и объясняю, когда нужен `LEFT`.
- [ ] Отличаю `WHERE` от `HAVING`.
- [ ] Нахожу строки через `EXISTS` / подзапрос.
- [ ] Проверяю перевод не только по API, но и по БД.
