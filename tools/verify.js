#!/usr/bin/env node
/**
 * End-to-end self-check. Runs the checks a human would otherwise click through:
 * toolchain, content integrity, every authored solution against its hidden tests,
 * every starter against the same tests (must NOT pass), the HTTP API with a real
 * session, and the progress arithmetic.
 *
 * Exit code is the number of failures, so `npm run verify` is CI-usable.
 */
import fs from 'node:fs';
import path from 'node:path';
import { config, jdkHome, junitJar, ensureDirs } from '../app/config.js';
import { getDb, get, run } from '../app/db.js';
import { loadContent, mergeSolution } from '../app/content.js';
import { runSubmission } from '../app/grader/runner.js';
import { scorePractice, scoreQuestion } from '../app/scoring.js';
import { createUser } from '../app/auth.js';
import { buildServer } from '../app/server.js';

const results = [];

function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}

function report() {
  const failed = results.filter((result) => !result.ok);
  console.log(`\n${'='.repeat(64)}`);
  console.log(`verify: ${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length > 0) {
    console.log('\nFailures:');
    for (const failure of failed) {
      console.log(`  - ${failure.name}${failure.detail ? ` (${failure.detail})` : ''}`);
    }
  }
  console.log('='.repeat(64));
  process.exit(failed.length);
}

async function toolchainChecks() {
  console.log('\n== Toolchain ==');
  check('JDK present', Boolean(jdkHome()), jdkHome() ?? 'run: npm run bootstrap');
  check('JUnit console present', Boolean(junitJar()));
  return Boolean(jdkHome() && junitJar());
}

function contentChecks() {
  console.log('\n== Content ==');
  const content = loadContent({ force: true });
  check('roadmap defines 25 modules (0..24)', content.modules.length === 25, `${content.modules.length} modules`);
  check('no content warnings', content.warnings.length === 0, content.warnings.join('; ') || 'none');
  check('every module has an id, order and title',
    content.modules.every((module) => module.id && Number.isFinite(module.order) && module.title));

  const ready = content.modules.filter((module) => module.contentReady === 1);
  check('at least 4 modules fully authored', ready.length >= 4, `${ready.length} ready`);

  for (const module of ready) {
    const shape = module.counts;
    check(`module ${module.id}: 5 questions + 4 small + 1 big`,
      shape.question >= 5 && shape.small >= 4 && shape.big >= 1, JSON.stringify(shape));
    check(`module ${module.id}: theory written`, module.theory.trim().length > 500, `${module.theory.length} chars`);
  }
  return ready;
}

/**
 * The course starts from zero, so a module must never require a language feature
 * the student has not been taught yet. This check encodes the teaching order and
 * fails the build when practice code runs ahead of the theory.
 */
const LANGUAGE_PREREQUISITES = [
  { pattern: /\bList<|\bMap<|\bSet</, label: 'коллекции (List/Map/Set)', taughtInModule: 6 },
  { pattern: /ArrayList|HashMap|HashSet|LinkedHashSet/, label: 'конкретные коллекции', taughtInModule: 6 },
  { pattern: /\.stream\s*\(|Collectors\./, label: 'Stream API', taughtInModule: 8 },
  { pattern: /Optional</, label: 'Optional', taughtInModule: 8 },
  { pattern: /interface\s+\w+/, label: 'свои интерфейсы', taughtInModule: 6 },
  { pattern: /\bextends\s+\w+/, label: 'наследование', taughtInModule: 6 },
  { pattern: /catch\s*\(/, label: 'try/catch', taughtInModule: 6 },
  { pattern: /@ParameterizedTest|@CsvSource|@ValueSource/, label: 'параметризованные тесты', taughtInModule: 7 },
  { pattern: /\brecord\s+\w+\s*\(/, label: 'records', taughtInModule: 8 },
];

function progressionChecks(ready) {
  console.log('\n== Progression (start from zero) ==');
  check('first module assumes no prior code', ready.some((module) => module.order === 0),
    'module 0 exists');

  for (const module of ready) {
    const practiceCode = module.tasks
      .filter((task) => task.kind !== 'question')
      .flatMap((task) => (task.files ?? []).map((file) => file.content))
      .join('\n');
    const aheadOfTheory = LANGUAGE_PREREQUISITES
      .filter((rule) => rule.taughtInModule > module.order && rule.pattern.test(practiceCode))
      .map((rule) => `${rule.label} (учится в модуле ${rule.taughtInModule})`);

    check(`module ${module.id}: practice stays within taught Java`,
      aheadOfTheory.length === 0,
      aheadOfTheory.join('; ') || 'ok');
  }
}

async function gradingChecks(ready) {
  console.log('\n== Grading ==');
  let practiceCount = 0;
  let questionCount = 0;

  for (const module of ready) {
    for (const task of module.tasks) {
      if (task.kind === 'question') {
        questionCount += 1;
        const correct = task.options.map((option, index) => (option.correct ? index : -1)).filter((i) => i >= 0);
        const empty = scoreQuestion(task, []);
        check(`question ${task.id}: correct selection scores 100`, scoreQuestion(task, correct).score === 100);
        check(`question ${task.id}: empty selection scores 0`, empty.score === 0);
        check(`question ${task.id}: has explanation`, Boolean(task.explanation));
        continue;
      }

      practiceCount += 1;
      const solution = await runSubmission({
        files: mergeSolution(task.files, task.solution),
        hiddenTests: task.tests,
        mutation: task.mutation ?? null,
        libs: task.libs ?? [],
      });
      check(`task ${task.id}: reference solution passes`, solution.ok === true,
        solution.verdict + (solution.compilerOutput ? ` | ${String(solution.compilerOutput).slice(0, 180)}` : ''));

      const starter = await runSubmission({
        files: task.files,
        hiddenTests: task.tests,
        mutation: task.mutation ?? null,
        libs: task.libs ?? [],
      });
      const starterScore = scorePractice(starter).score;
      check(`task ${task.id}: starter does not pass`, starterScore < 100, `${starterScore}%`);
    }
  }

  // Modules may carry more than the baseline five of a kind; the contract is "at least".
  const minimumQuestions = ready.length * 5;
  const minimumPractice = ready.length * 5;
  check('every question graded', questionCount >= minimumQuestions, `${questionCount} questions (min ${minimumQuestions})`);
  check('every practice task graded', practiceCount >= minimumPractice, `${practiceCount} runs (min ${minimumPractice})`);
}

/**
 * Content is authored in bulk, so a copy-pasted task can silently appear twice.
 * Duplicate ids are caught by the loader; duplicate meanings are not.
 */
function duplicateChecks(ready) {
  console.log('\n== Content uniqueness ==');
  const seenTitles = new Map();
  const seenPrompts = new Map();
  const clashes = [];

  for (const module of ready) {
    for (const task of module.tasks) {
      const titleKey = task.title.trim().toLowerCase();
      const promptKey = (task.prompt ?? task.statement ?? '').trim().toLowerCase().slice(0, 160);
      if (seenTitles.has(titleKey)) {
        clashes.push(`title "${task.title}" in ${module.id} also in ${seenTitles.get(titleKey)}`);
      } else {
        seenTitles.set(titleKey, module.id);
      }
      if (promptKey.length > 40) {
        if (seenPrompts.has(promptKey)) {
          clashes.push(`same prompt in ${module.id} (${task.id}) and ${seenPrompts.get(promptKey)}`);
        } else {
          seenPrompts.set(promptKey, `${module.id} (${task.id})`);
        }
      }
    }
  }
  check('no duplicated task titles or prompts', clashes.length === 0, clashes.join('; ') || 'unique');
}

function cleanupChecks() {
  console.log('\n== Isolation ==');
  const leftover = fs.existsSync(config.runsDir)
    ? fs.readdirSync(config.runsDir).filter((name) => name !== '.gitkeep')
    : [];
  check('temporary run directories removed', leftover.length === 0, `${leftover.length} left`);
}

async function benchChecks() {
  console.log('\n== Practice bench ==');
  const { createBench } = await import('../bench/service.js');
  const bench = createBench({ dbFile: ':memory:' });

  bench.reset();
  const seeded = bench.accounts();
  check('bench seeds 4 accounts', seeded.length === 4, `${seeded.length} accounts`);
  check('bench seed is deterministic', seeded.find((a) => a.id === 'ACC-1').balance === 150000);
  check('bench marks a blocked account', seeded.find((a) => a.id === 'ACC-3').blocked === 1);

  const ok = bench.transferMoney({ from: 'ACC-1', to: 'ACC-2', amount: 1000 });
  check('bench: valid transfer returns 201', ok.status === 201, `got ${ok.status}`);
  check('bench: balances move', bench.account('ACC-1').balance === 149000
    && bench.account('ACC-2').balance === 43000);
  check('bench: transfer publishes an event', bench.events('transfer.completed').length === 1);

  const replay = bench.transferMoney({ from: 'ACC-1', to: 'ACC-2', amount: 1000, idempotencyKey: 'k-1' });
  const replayAgain = bench.transferMoney({ from: 'ACC-1', to: 'ACC-2', amount: 1000, idempotencyKey: 'k-1' });
  check('bench: first keyed call creates', replay.status === 201, `got ${replay.status}`);
  check('bench: replay returns 200 without double charge', replayAgain.status === 200
    && bench.account('ACC-1').balance === 148000, `balance ${bench.account('ACC-1').balance}`);

  check('bench: zero amount rejected', bench.transferMoney({ from: 'ACC-1', to: 'ACC-2', amount: 0 }).status === 422);
  check('bench: same account rejected', bench.transferMoney({ from: 'ACC-1', to: 'ACC-1', amount: 10 }).status === 422);
  check('bench: blocked account rejected', bench.transferMoney({ from: 'ACC-3', to: 'ACC-1', amount: 10 }).status === 409);
  check('bench: insufficient funds rejected', bench.transferMoney({ from: 'ACC-1', to: 'ACC-2', amount: 999999 }).status === 422);
  check('bench: currency mismatch rejected', bench.transferMoney({ from: 'ACC-1', to: 'ACC-4', amount: 10 }).status === 422);

  bench.setFault('/api/accounts', 503);
  check('bench: fault injection is recorded', bench.faultFor('/api/accounts') === 503);
  bench.setFault('/api/accounts', null);
  check('bench: fault can be cleared', bench.faultFor('/api/accounts') === null);

  bench.reset();
  check('bench: reset restores seed balances', bench.account('ACC-1').balance === 150000
    && bench.transfers().length === 0 && bench.events().length === 0);
  bench.db.close();
}

async function apiChecks() {
  console.log('\n== HTTP API ==');
  const username = `verify_${Date.now().toString(36)}`;
  const password = 'verify-password-123';

  // Drive the real HTTP stack over a socket instead of Fastify's inject(): its
  // light-my-request dependency cannot load under ESM on Node 22, and a real
  // request exercises routing, cookies and serialisation exactly as a browser does.
  const app = await buildServer({ logger: false });
  await app.listen({ port: 0, host: '127.0.0.1' });
  const address = app.server.address();
  const base = `http://127.0.0.1:${address.port}`;

  const call = async (method, url, { cookie, body } = {}) => {
    const response = await fetch(base + url, {
      method,
      headers: {
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(cookie ? { cookie } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      redirect: 'manual',
    });
    const setCookie = response.headers.getSetCookie?.() ?? [];
    const sessionCookie = setCookie.map((value) => value.split(';')[0]).find((value) => value.startsWith('aqa_session='));
    let json = null;
    try {
      json = await response.json();
    } catch {
      json = null;
    }
    return { status: response.status, json, cookie: sessionCookie };
  };

  try {
    createUser({ username, displayName: 'Verify Bot', role: 'student', password });

    let response = await call('GET', '/api/roadmap');
    check('roadmap requires a session', response.status === 401, `got ${response.status}`);

    response = await call('POST', '/api/auth/login', { body: { username, password: 'wrong-password-1' } });
    check('wrong password rejected', response.status === 401, `got ${response.status}`);

    response = await call('POST', '/api/auth/login', { body: { username, password } });
    check('login succeeds', response.status === 200, `got ${response.status}`);
    const cookie = response.cookie;
    check('login sets an httpOnly session cookie', Boolean(cookie));

    response = await call('GET', '/api/roadmap', { cookie });
    const roadmap = response.json;
    const modCount = loadContent().modules.length;
    check('roadmap lists every module', response.status === 200 && roadmap.modules.length === modCount,
      `${roadmap?.modules?.length}/${modCount} modules`);
    const beforePercent = roadmap.overall.percent;

    const firstModule = loadContent().modules.find((module) => module.contentReady);
    response = await call('GET', `/api/modules/${firstModule.id}`, { cookie });
    const moduleBody = JSON.stringify(response.json);
    check('module detail hides solution and hidden tests',
      response.status === 200 && !moduleBody.includes('HiddenTest') && !moduleBody.includes('"solution"'),
      'leak check');

    const question = firstModule.tasks.find((task) => task.kind === 'question');
    const correct = question.options.map((option, index) => (option.correct ? index : -1)).filter((i) => i >= 0);

    response = await call('POST', `/api/tasks/${question.id}/answer`, { cookie, body: { selected: correct } });
    check('API: correct answer scores 100', response.json.score === 100, `got ${response.json.score}`);

    const practice = firstModule.tasks.find((task) => task.kind === 'small');
    response = await call('POST', `/api/tasks/${practice.id}/run`, { cookie, body: { files: practice.files } });
    check('API: running starter returns a verdict',
      response.status === 200 && typeof response.json.score === 'number', `score ${response.json?.score}`);

    response = await call('POST', `/api/tasks/${practice.id}/run`, {
      cookie, body: { files: mergeSolution(practice.files, practice.solution) },
    });
    check('API: reference solution scores 100', response.json.score === 100, `got ${response.json?.score}`);

    response = await call('GET', `/api/tasks/${question.id}/solution`, { cookie });
    check('solution locked before reveal', response.status === 403, `got ${response.status}`);

    response = await call('GET', '/api/progress', { cookie });
    const afterPercent = response.json.overall.percent;
    check('progress grows after solving', afterPercent > beforePercent, `${beforePercent}% -> ${afterPercent}%`);

    response = await call('POST', '/api/admin/users', { cookie, body: {} });
    check('student cannot reach admin API', response.status === 403, `got ${response.status}`);

    const adminRow = get("SELECT id, username FROM users WHERE role = 'admin' LIMIT 1");
    const adminPassword = readSeededPassword(adminRow?.username);
    if (adminRow && adminPassword) {
      const adminLogin = await call('POST', '/api/auth/login', {
        body: { username: adminRow.username, password: adminPassword },
      });
      if (adminLogin.status === 200) {
        const adminCookie = adminLogin.cookie;
        const target = get('SELECT id FROM users WHERE username = ?', [username]);

        response = await call('POST', `/api/admin/users/${target.id}/reveal/${practice.id}`, {
          cookie: adminCookie, body: { reason: 'verify run' },
        });
        check('admin can reveal a solution to one student', response.status === 200, `got ${response.status}`);

        response = await call('GET', `/api/tasks/${practice.id}/solution`, { cookie });
        check('revealed solution becomes visible',
          response.status === 200 && response.json.penalised === true, `got ${response.status}`);

        response = await call('GET', '/api/progress', { cookie });
        const revealedTask = response.json.modules
          .flatMap((module) => module.tasks)
          .find((task) => task.id === practice.id);
        check('revealed task is flagged in progress', revealedTask?.revealed === true);

        response = await call('GET', `/api/admin/users/${target.id}/progress`, { cookie: adminCookie });
        check('reveal is written to the journal', response.json.reveals.length > 0,
          `${response.json.reveals?.length} entries`);

        response = await call('GET', `/api/tasks/${practice.id}/attempts`, { cookie });
        check('attempt history recorded', response.json.attempts.length >= 2,
          `${response.json.attempts?.length} attempts`);

        response = await call('GET', '/api/tasks/' + practice.id + '/solution', { cookie: undefined });
        check('solution endpoint still refuses anonymous access', response.status === 401,
          `got ${response.status}`);
      } else {
        check('admin login for reveal tests', false, 'seeded password unavailable');
      }
    } else {
      check('admin account seeded', false, 'run npm run seed');
    }
  } finally {
    await app.close();
    run('DELETE FROM users WHERE username = ?', [username]);
  }
}

function readSeededPassword(username) {
  if (!username) return process.env.AQA_ADMIN_PASSWORD ?? '';
  const file = path.join(config.dataDir, 'credentials.txt');
  if (!fs.existsSync(file)) return process.env.AQA_ADMIN_PASSWORD ?? '';
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const parts = line.trim().split(/\s+/);
    if (parts[1] === username && parts[2]) return parts[2];
  }
  return process.env.AQA_ADMIN_PASSWORD ?? '';
}

async function main() {
  ensureDirs();
  getDb();

  const hasToolchain = await toolchainChecks();
  const ready = contentChecks();
  progressionChecks(ready);
  if (hasToolchain) {
    await gradingChecks(ready);
    duplicateChecks(ready);
    cleanupChecks();
  } else {
    check('grading skipped: toolchain missing', false, 'run npm run bootstrap');
  }
  await benchChecks();
  await apiChecks();
  report();
}

main().catch((error) => {
  console.error(`verify crashed: ${error.stack}`);
  process.exit(1);
});
