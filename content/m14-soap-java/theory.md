# Модуль 14. SOAP-тестирование на Java

**Неделя 14 · ~6 часов · цель грейда: Middle**

## Зачем этот модуль

В финтехе до сих пор живы шлюзы АБС, ФНС, карточные процессинги на SOAP. Вакансия пишет «SOAP UI» не для галочки. Кто умеет только REST, на таком проекте молчит первую неделю.

## 1. Чем SOAP отличается от REST

| | REST | SOAP |
|---|---|---|
| Транспорт | HTTP, любой метод | Обычно HTTP POST |
| Контракт | OpenAPI / «как договорились» | WSDL — обязательный |
| Тело | JSON / XML | XML-конверт |
| Ошибки | HTTP-коды | SOAP Fault внутри 500 (часто) |

SOAP может вернуть HTTP 200 с Fault в теле. Проверять только статус — гарантированный пропуск дефекта.

## 2. WSDL

WSDL описывает: сервис, порт, операции, сообщения, типы. Из него SOAP UI строит запрос.

Полезные куски:

- `wsdl:operation` — имена методов (`GetAccountBalance`);
- `soap:address location` — URL;
- `xsd:element` — поля.

Стенд курса отдаёт WSDL: `GET /bench/soap?wsdl`.

## 3. Конверт

```xml
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/"
                  xmlns:bank="http://bank.example/soap">
  <soapenv:Header/>
  <soapenv:Body>
    <bank:GetAccountBalance>
      <bank:accountId>ACC-1</bank:accountId>
    </bank:GetAccountBalance>
  </soapenv:Body>
</soapenv:Envelope>
```

Неймспейсы обязательны. Неверный xmlns — «не та операция», а не «опечатка в id».

Заголовок часто несёт WS-Security (логин, токен, подпись). В тестах это отдельная обвязка, не часть Body.

## 4. SOAP UI как инструмент исследования

1. New SOAP Project → указать WSDL.
2. Получить готовые запросы по операциям.
3. Подставить значения, увидеть ответ.
4. Assertions в SOAP UI — для ручного регресса, не замена Java-тестов.

Дальше конверт копируется в тест или генерируется из шаблона.

## 5. Вызов из Java

Варианты:

- `HttpClient` + шаблон XML (просто, контролируемо) — то, что вы делали в модуле 3;
- JAX-WS / CXF — генерация клиента из WSDL;
- RestAssured тоже умеет XML (`contentType(XML)`, `body` xpath).

Проверки:

- HTTP-код;
- нет `Fault`;
- xpath/неймспейс до нужного элемента;
- типы и бизнес-значения.

```java
assertFalse(xml.contains("<Fault>"));
assertTrue(xml.contains("<balance>"));
```

Для настоящего проекта — xpath с неймспейсами, не `contains`.

## 6. Типичные дефекты SOAP

- Сменили неймспейс, клиенты легли.
- Fault с кодом `Client` vs `Server` перепутан.
- Mandatory-элемент стал optional в XSD, продюсер перестал слать — потребитель NPE.
- MTOM/вложения: файл в ответе, тест ждал строку.

## 7. Практика в этом модуле

- разобрать конверт: найти Body и операцию;
- проверить неймспейс;
- отличить Fault от успеха;
- собрать запрос из шаблона.

Big-задача — клиент `GetAccountBalance`: валидный id, неизвестный id, Fault.

На стенде: `curl 'http://127.0.0.1:4173/bench/soap?wsdl'` и POST XML на `/bench/soap`.

## 8. Что проверяют на техническом собеседовании

- Что такое WSDL и зачем он, если есть XML.
- Структура Envelope/Header/Body.
- Чем SOAP Fault отличается от HTTP 500.
- Открыть SOAP UI и сделать запрос по WSDL.

## Документация и видео

| Тип | Ресурс |
|---|---|
| Стандарт | [W3C SOAP 1.2 Primer](https://www.w3.org/TR/soap12-part0/) |
| Стандарт | [WSDL 1.1](https://www.w3.org/TR/wsdl) |
| Инструмент | [ReadyAPI / SOAP UI documentation](https://www.soapui.org/docs/) |
| Стенд | `GET /bench/soap?wsdl` |

@video _cfmDnIIQTU Тестировщик с нуля. Урок 17: SOAP и XML, REST и JSON — Artsiom Rusau. SOAP едет поверх HTTP POST; Envelope и Fault — в Primer W3C.

## Чек-лист выхода из модуля

- [ ] Открываю WSDL и нахожу operation, address, поля.
- [ ] Собираю конверт с правильными неймспейсами.
- [ ] Не считаю HTTP 200 успехом, пока нет проверки Fault.
- [ ] Делаю запрос в SOAP UI по WSDL стенда.
- [ ] Вызываю ту же операцию из Java.
