/**
 * HTTP + SOAP + UI surface of the practice bench.
 *
 * Mounted as a Fastify plugin so it shares the course server's port but lives on
 * its own path prefix (/bench). Students point RestAssured, Postman and Selenium
 * at it exactly as they would at a real service.
 */
import { createBench, BENCH_ACCOUNTS } from './service.js';
import path from 'node:path';
import { config } from '../app/config.js';

const BENCH_DOC = `# Practice bench

Небольшой банковский сервис для практики. Детерминированный: \`POST /bench/__reset\`
возвращает данные к исходным, поэтому каждый прогон тестов начинается одинаково.

## Счета (после сброса)

| id | owner | currency | balance | blocked |
|---|---|---|---|---|
${BENCH_ACCOUNTS.map((a) => `| ${a.id} | ${a.owner} | ${a.currency} | ${a.balance} | ${a.blocked ? 'да' : 'нет'} |`).join('\n')}

## REST

| Метод | Путь | Описание |
|---|---|---|
| GET | /bench/api/accounts | все счета |
| GET | /bench/api/accounts/:id | один счёт, 404 если нет |
| GET | /bench/api/accounts/:id/cards | карты счёта |
| GET | /bench/api/transfers | все переводы |
| GET | /bench/api/transfers/:id | один перевод |
| POST | /bench/api/transfers | создать перевод |
| GET | /bench/api/events?topic=transfer.completed | события очереди |
| POST | /bench/api/events/:id/ack | подтвердить обработку события |

### POST /bench/api/transfers

\`\`\`json
{ "from": "ACC-1", "to": "ACC-2", "amount": 1000 }
\`\`\`

Заголовок \`Idempotency-Key\` делает вызов повторяемым: второй запрос с тем же ключом
вернёт 200 и тот же перевод вместо создания нового.

Коды ответа: 201 создан, 200 повтор по ключу, 404 счёт не найден,
409 счёт заблокирован, 422 невалидная сумма / одинаковые счета / не хватает средств.

## Управление стендом

| Метод | Путь | Описание |
|---|---|---|
| POST | /bench/__reset | сброс к исходным данным |
| POST | /bench/__fault | \`{"path":"/api/accounts","status":503}\` — инъекция ошибки |
| GET | /bench/__health | состояние стенда |

## SOAP

\`GET /bench/soap?wsdl\` — описание, \`POST /bench/soap\` — вызов \`GetAccountBalance\`.

## UI

\`GET /bench/ui\` — простая страница входа и перевода для UI-автоматизации.
Логин: \`ivanov\` / \`password123\`.
`;

export function registerBench(app) {
  const bench = createBench({ dbFile: path.join(config.dataDir, 'bench.db') });
  app.decorate('bench', bench);

  app.get('/bench', async (request, reply) => {
    reply.type('text/markdown; charset=utf-8');
    return BENCH_DOC;
  });

  app.get('/bench/__health', async () => ({
    ok: true,
    stats: bench.stats(),
    accounts: bench.accounts().length,
  }));

  app.post('/bench/__reset', async () => {
    bench.reset();
    return { ok: true, stats: bench.stats() };
  });

  app.post('/bench/__fault', async (request, reply) => {
    const { path: routePath, status } = request.body ?? {};
    if (typeof routePath !== 'string') {
      return reply.code(400).send({ error: 'path is required' });
    }
    bench.setFault(routePath, status ?? null);
    return { ok: true, fault: { path: routePath, status: status ?? null } };
  });

  // Fault injection is checked before any handler so it applies to every route.
  app.addHook('onRequest', async (request, reply) => {
    if (!request.url.startsWith('/bench/api/')) return;
    const suffix = request.url.replace('/bench', '').split('?')[0];
    const status = bench.faultFor(suffix);
    if (status && status >= 400) {
      return reply.code(status).send({ error: 'INJECTED_FAULT', status });
    }
  });

  app.get('/bench/api/accounts', async () => ({ accounts: bench.accounts() }));

  app.get('/bench/api/accounts/:id', async (request, reply) => {
    const account = bench.account(request.params.id);
    if (!account) return reply.code(404).send({ error: 'ACCOUNT_NOT_FOUND' });
    return account;
  });

  app.get('/bench/api/accounts/:id/cards', async (request, reply) => {
    if (!bench.account(request.params.id)) return reply.code(404).send({ error: 'ACCOUNT_NOT_FOUND' });
    return { cards: bench.cards(request.params.id) };
  });

  app.get('/bench/api/transfers', async () => ({ transfers: bench.transfers() }));

  app.get('/bench/api/transfers/:id', async (request, reply) => {
    const transfer = bench.transfer(request.params.id);
    if (!transfer) return reply.code(404).send({ error: 'TRANSFER_NOT_FOUND' });
    return transfer;
  });

  app.post('/bench/api/transfers', async (request, reply) => {
    const body = request.body ?? {};
    const amount = Number(body.amount);
    const idempotencyKey = request.headers['idempotency-key'];

    if (!body.from || !body.to) {
      return reply.code(400).send({ error: 'from and to are required' });
    }

    const result = bench.transferMoney({
      from: String(body.from),
      to: String(body.to),
      amount: Number.isFinite(amount) ? Math.trunc(amount) : NaN,
      idempotencyKey: typeof idempotencyKey === 'string' ? idempotencyKey : null,
    });
    return reply.code(result.status).send(result.body);
  });

  app.get('/bench/api/events', async (request) => ({
    events: bench.events(request.query?.topic ?? null),
  }));

  app.post('/bench/api/events/:id/ack', async (request, reply) => {
    const ok = bench.ackEvent(Number(request.params.id));
    if (!ok) return reply.code(404).send({ error: 'EVENT_NOT_FOUND' });
    return { ok: true };
  });

  /* ------------------------------- SOAP ---------------------------------- */

  const WSDL = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://schemas.xmlsoap.org/wsdl/"
             xmlns:soap="http://schemas.xmlsoap.org/wsdl/soap/"
             xmlns:tns="http://bench.aqa.local/account"
             xmlns:xsd="http://www.w3.org/2001/XMLSchema"
             targetNamespace="http://bench.aqa.local/account">
  <types>
    <xsd:schema targetNamespace="http://bench.aqa.local/account" elementFormDefault="qualified">
      <xsd:element name="GetAccountBalanceRequest">
        <xsd:complexType><xsd:sequence>
          <xsd:element name="accountId" type="xsd:string"/>
        </xsd:sequence></xsd:complexType>
      </xsd:element>
      <xsd:element name="GetAccountBalanceResponse">
        <xsd:complexType><xsd:sequence>
          <xsd:element name="accountId" type="xsd:string"/>
          <xsd:element name="balance" type="xsd:long"/>
          <xsd:element name="currency" type="xsd:string"/>
        </xsd:sequence></xsd:complexType>
      </xsd:element>
    </xsd:schema>
  </types>
  <message name="GetAccountBalanceInput"><part name="parameters" element="tns:GetAccountBalanceRequest"/></message>
  <message name="GetAccountBalanceOutput"><part name="parameters" element="tns:GetAccountBalanceResponse"/></message>
  <portType name="AccountPortType">
    <operation name="GetAccountBalance">
      <input message="tns:GetAccountBalanceInput"/>
      <output message="tns:GetAccountBalanceOutput"/>
    </operation>
  </portType>
  <binding name="AccountBinding" type="tns:AccountPortType">
    <soap:binding style="document" transport="http://schemas.xmlsoap.org/soap/http"/>
    <operation name="GetAccountBalance">
      <soap:operation soapAction="http://bench.aqa.local/account/GetAccountBalance"/>
      <input><soap:body use="literal"/></input>
      <output><soap:body use="literal"/></output>
    </operation>
  </binding>
  <service name="AccountService">
    <port name="AccountPort" binding="tns:AccountBinding">
      <soap:address location="/bench/soap"/>
    </port>
  </service>
</definitions>`;

  app.get('/bench/soap', async (request, reply) => {
    if (String(request.query?.wsdl ?? '').toLowerCase() === 'true' || request.query?.wsdl === '') {
      if (request.query && 'wsdl' in request.query) {
        reply.type('text/xml; charset=utf-8');
        return WSDL;
      }
    }
    reply.type('text/xml; charset=utf-8');
    return WSDL;
  });

  app.post('/bench/soap', async (request, reply) => {
    reply.type('text/xml; charset=utf-8');
    const raw = typeof request.body === 'string' ? request.body : JSON.stringify(request.body ?? '');
    const match = raw.match(/<(?:\w+:)?accountId>([^<]+)</);
    const accountId = match ? match[1].trim() : null;

    if (!accountId) {
      return reply.code(500).send(soapFault('Client', 'accountId is required'));
    }
    const account = bench.account(accountId);
    if (!account) {
      return reply.code(500).send(soapFault('Client', `Account ${accountId} not found`));
    }
    return `<?xml version="1.0" encoding="UTF-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <GetAccountBalanceResponse xmlns="http://bench.aqa.local/account">
      <accountId>${account.id}</accountId>
      <balance>${account.balance}</balance>
      <currency>${account.currency}</currency>
    </GetAccountBalanceResponse>
  </soap:Body>
</soap:Envelope>`;
  });

  /* --------------------------------- UI ---------------------------------- */

  app.get('/bench/ui', async (request, reply) => {
    reply.type('text/html; charset=utf-8');
    return `<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><title>Bench — интернет-банк</title>
<style>
body{font:15px/1.6 -apple-system,sans-serif;background:#f5f6f8;margin:0;padding:40px;color:#1a1d23}
.card{background:#fff;border-radius:10px;padding:24px;max-width:460px;margin:0 auto 16px;box-shadow:0 1px 4px rgba(0,0,0,.08)}
h1{font-size:20px;margin:0 0 16px}label{display:block;font-size:13px;color:#5a6472;margin:10px 0 4px}
input,select{width:100%;padding:9px 11px;border:1px solid #ccd2dc;border-radius:7px;font:inherit;box-sizing:border-box}
button{margin-top:16px;width:100%;padding:10px;border:0;border-radius:7px;background:#2563eb;color:#fff;font:inherit;cursor:pointer}
.msg{margin-top:14px;padding:10px;border-radius:7px;font-size:14px}
.ok{background:#e7f7ee;color:#14663c}.err{background:#fdeaea;color:#8f1f1f}
</style></head><body>
<div class="card" id="login-card">
  <h1>Вход в интернет-банк</h1>
  <form id="login-form">
    <label for="username">Логин</label>
    <input id="username" name="username" autocomplete="username">
    <label for="password">Пароль</label>
    <input id="password" name="password" type="password" autocomplete="current-password">
    <button type="submit" id="login-submit">Войти</button>
  </form>
  <div id="login-msg"></div>
</div>
<div class="card" id="transfer-card" hidden>
  <h1>Перевод между счетами</h1>
  <form id="transfer-form">
    <label for="from">Счёт списания</label>
    <select id="from" name="from"></select>
    <label for="to">Счёт зачисления</label>
    <select id="to" name="to"></select>
    <label for="amount">Сумма</label>
    <input id="amount" name="amount" type="number" value="1000">
    <button type="submit" id="transfer-submit">Перевести</button>
  </form>
  <div id="transfer-msg"></div>
</div>
<script>
const api = (p, o) => fetch(p, o).then(async r => ({ status: r.status, body: await r.json().catch(()=>null) }));

document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const u = document.getElementById('username').value.trim();
  const p = document.getElementById('password').value;
  const msg = document.getElementById('login-msg');
  if (u === 'ivanov' && p === 'password123') {
    msg.className = 'msg ok'; msg.textContent = 'Добро пожаловать, IVANOV IVAN';
    document.getElementById('login-card').hidden = true;
    document.getElementById('transfer-card').hidden = false;
    const { body } = await api('/bench/api/accounts');
    const from = document.getElementById('from'), to = document.getElementById('to');
    for (const a of body.accounts.filter(x => !x.blocked && x.currency === 'RUB')) {
      from.insertAdjacentHTML('beforeend', '<option value="'+a.id+'">'+a.id+' — '+a.balance+' RUB</option>');
      to.insertAdjacentHTML('beforeend', '<option value="'+a.id+'">'+a.id+' — '+a.balance+' RUB</option>');
    }
    to.selectedIndex = 1;
  } else {
    msg.className = 'msg err'; msg.textContent = 'Неверный логин или пароль';
  }
});

document.getElementById('transfer-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const msg = document.getElementById('transfer-msg');
  const payload = {
    from: document.getElementById('from').value,
    to: document.getElementById('to').value,
    amount: Number(document.getElementById('amount').value)
  };
  const r = await api('/bench/api/transfers', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (r.status === 201) {
    msg.className = 'msg ok';
    msg.textContent = 'Перевод ' + r.body.id + ' выполнен на ' + r.body.amount + ' RUB';
  } else {
    msg.className = 'msg err';
    msg.textContent = 'Ошибка: ' + (r.body?.error ?? r.status);
  }
});
</script>
</body></html>`;
  });
}

function soapFault(code, message) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">
  <soap:Body>
    <soap:Fault>
      <faultcode>soap:${code}</faultcode>
      <faultstring>${message}</faultstring>
    </soap:Fault>
  </soap:Body>
</soap:Envelope>`;
}
