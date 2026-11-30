/**
 * Frontend is deliberately dependency-free apart from the vendored CodeMirror
 * bundle: no build step, no CDN, works offline. All state comes from the API.
 */

const state = {
  user: null,
  roadmap: null,
  moduleId: null,
  module: null,
  editor: null,        // CodeMirror view
  buffers: new Map(),  // fileName -> current source
  activeFile: null,
};

const el = (id) => document.getElementById(id);
const app = el('app');

/* ------------------------------- utilities ------------------------------- */

async function api(path, options = {}) {
  const response = await fetch(path, {
    credentials: 'same-origin',
    headers: { 'content-type': 'application/json', ...(options.headers ?? {}) },
    ...options,
  });
  let body = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  if (!response.ok) {
    const error = new Error(body?.error ?? `HTTP ${response.status}`);
    error.status = response.status;
    error.body = body;
    throw error;
  }
  return body;
}

function toast(message, kind = '') {
  const node = el('toast');
  node.textContent = message;
  node.className = `toast ${kind}`;
  node.hidden = false;
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => { node.hidden = true; }, 4200);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/**
 * Minimal Markdown renderer for theory.md: headings, lists, tables, code fences,
 * inline code, bold, links. Enough for authored lesson text, and it never
 * injects raw HTML from content.
 */
function renderMarkdown(markdown) {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let index = 0;
  let listType = null;

  const closeList = () => {
    if (listType) { out.push(`</${listType}>`); listType = null; }
  };

  while (index < lines.length) {
    const line = lines[index];

    if (line.trimStart().startsWith('```')) {
      closeList();
      const code = [];
      index++;
      while (index < lines.length && !lines[index].trimStart().startsWith('```')) {
        code.push(lines[index]);
        index++;
      }
      index++;
      out.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`);
      continue;
    }

    if (/^\s*\|/.test(line) && /^\s*\|?[\s:-]+\|/.test(lines[index + 1] ?? '')) {
      closeList();
      const header = splitRow(line);
      index += 2;
      const rows = [];
      while (index < lines.length && /^\s*\|/.test(lines[index])) {
        rows.push(splitRow(lines[index]));
        index++;
      }
      out.push('<table><thead><tr>');
      for (const cell of header) out.push(`<th>${inline(cell)}</th>`);
      out.push('</tr></thead><tbody>');
      for (const row of rows) {
        out.push('<tr>');
        for (const cell of row) out.push(`<td>${inline(cell)}</td>`);
        out.push('</tr>');
      }
      out.push('</tbody></table>');
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      closeList();
      const level = heading[1].length;
      out.push(`<h${level}>${inline(heading[2])}</h${level}>`);
      index++;
      continue;
    }

    if (/^\s*[-*]\s+/.test(line)) {
      if (listType !== 'ul') { closeList(); out.push('<ul>'); listType = 'ul'; }
      out.push(`<li>${inline(line.replace(/^\s*[-*]\s+/, ''))}</li>`);
      index++;
      continue;
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      if (listType !== 'ol') { closeList(); out.push('<ol>'); listType = 'ol'; }
      out.push(`<li>${inline(line.replace(/^\s*\d+\.\s+/, ''))}</li>`);
      index++;
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      closeList();
      out.push(`<blockquote>${inline(line.replace(/^\s*>\s?/, ''))}</blockquote>`);
      index++;
      continue;
    }

    if (/^\s*(---|___|\*\*\*)\s*$/.test(line)) {
      closeList();
      out.push('<hr>');
      index++;
      continue;
    }

    if (!line.trim()) {
      closeList();
      index++;
      continue;
    }

    closeList();
    const paragraph = [line];
    index++;
    while (index < lines.length && lines[index].trim() && !/^(\s*[-*]\s|\s*\d+\.\s|#{1,6}\s|\s*```|\s*\||\s*>)/.test(lines[index])) {
      paragraph.push(lines[index]);
      index++;
    }
    out.push(`<p>${inline(paragraph.join(' '))}</p>`);
  }
  closeList();
  return out.join('\n');
}

function splitRow(line) {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim());
}

function inline(text) {
  let html = escapeHtml(text);
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  html = html.replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  return html;
}

async function loadCodeMirror() {
  try {
    return await import('/vendor/codemirror.bundle.js');
  } catch {
    return null;
  }
}

function destroyEditor() {
  if (state.editor) {
    state.editor.destroy();
    state.editor = null;
  }
}

/* -------------------------------- shell --------------------------------- */

function renderLogin(message = '') {
  destroyEditor();
  document.title = 'Вход — AQA Course';
  app.innerHTML = `
    <div class="login-wrap">
      <form class="login-card" id="login-form">
        <h1>AQA Course</h1>
        <p>Роадмап автотестирования: 24 модуля, исполняемые задачи, прогресс.</p>
        <label for="username">Логин</label>
        <input id="username" name="username" type="text" autocomplete="username" required autofocus>
        <label for="password">Пароль</label>
        <input id="password" name="password" type="password" autocomplete="current-password" required>
        <div class="btn-row"><button class="btn primary" type="submit" style="width:100%">Войти</button></div>
        <div id="login-error">${message ? `<div class="msg err">${escapeHtml(message)}</div>` : ''}</div>
      </form>
    </div>`;
  el('login-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = event.target.querySelector('button');
    button.disabled = true;
    try {
      const body = await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: el('username').value.trim(), password: el('password').value }),
      });
      state.user = body.user;
      await boot();
    } catch (error) {
      el('login-error').innerHTML = `<div class="msg err">${escapeHtml(error.message)}</div>`;
      button.disabled = false;
    }
  });
}

function renderShell() {
  const isStaff = state.user.role === 'admin' || state.user.role === 'mentor';
  app.innerHTML = `
    <div class="shell">
      <aside class="sidebar" id="sidebar"></aside>
      <main class="main">
        <div class="topbar">
          <div class="who">Вы вошли как <b>${escapeHtml(state.user.displayName)}</b>
            <span class="chip">${escapeHtml(state.user.role)}</span></div>
          <div class="btn-row" style="margin:0">
            ${isStaff ? '<button class="btn" id="nav-admin">Админка</button>' : ''}
            <button class="btn" id="btn-logout">Выйти</button>
          </div>
        </div>
        <div id="view"></div>
      </main>
    </div>`;

  el('btn-logout').addEventListener('click', async () => {
    await api('/api/auth/logout', { method: 'POST' }).catch(() => {});
    state.user = null;
    state.roadmap = null;
    renderLogin();
  });
  if (isStaff) el('nav-admin').addEventListener('click', () => renderAdmin());
}

function renderSidebar() {
  const sidebar = el('sidebar');
  if (!sidebar || !state.roadmap) return;
  const { overall, blocks, modules } = state.roadmap;
  const byBlock = new Map();
  for (const module of modules) {
    if (!byBlock.has(module.block)) byBlock.set(module.block, []);
    byBlock.get(module.block).push(module);
  }

  const blockPercent = new Map(blocks.map((block) => [block.block, block.percent]));

  sidebar.innerHTML = `
    <h2>Прогресс курса</h2>
    <div class="progress-block">
      <div class="progress-label">
        <span>Всего</span>
        <strong>${overall.percent}%</strong>
      </div>
      <div class="bar ${overall.percent >= 100 ? 'ok' : ''}" role="progressbar"
           aria-valuenow="${overall.percent}" aria-valuemin="0" aria-valuemax="100">
        <span style="width:${overall.percent}%"></span>
      </div>
      <div class="progress-label" style="margin-top:6px;font-size:12px;color:var(--muted)">
        <span>${overall.earned} из ${overall.total} баллов</span>
      </div>
    </div>
    ${[...byBlock.entries()].map(([block, items]) => `
      <div class="block-head">${escapeHtml(block)} · ${blockPercent.get(block) ?? 0}%</div>
      ${items.map((module) => {
        const active = module.id === state.moduleId ? 'active' : '';
        const locked = module.contentReady ? '' : 'locked';
        const done = module.percent >= 100 ? '<span class="dot" title="Модуль закрыт"></span>' : '';
        return `<button class="mod-link ${active} ${locked}" data-module="${module.id}"
                  ${module.contentReady ? '' : 'disabled title="Ещё не опубликован"'}>
            <span class="num">${module.order}</span>
            <span class="title">${escapeHtml(module.title)}</span>
            ${done || `<span class="pct">${module.percent}%</span>`}
          </button>`;
      }).join('')}
    `).join('')}`;

  sidebar.querySelectorAll('.mod-link[data-module]').forEach((button) => {
    button.addEventListener('click', () => {
      if (button.disabled) return;
      openModule(button.dataset.module);
    });
  });
}

/* -------------------------------- module -------------------------------- */

async function openModule(moduleId) {
  state.moduleId = moduleId;
  renderSidebar();
  const view = el('view');
  view.innerHTML = '<div class="empty">Загрузка модуля…</div>';
  try {
    const data = await api(`/api/modules/${moduleId}`);
    state.module = data.module;
    renderModulePage();
  } catch (error) {
    view.innerHTML = `<div class="msg err">${escapeHtml(error.message)}</div>`;
  }
}

function renderModulePage() {
  const module = state.module;
  destroyEditor();
  state.buffers.clear();
  document.title = `${module.order}. ${module.title} — AQA Course`;

  const view = el('view');
  view.innerHTML = `
    <h1 class="page-title">${module.order}. ${escapeHtml(module.title)}</h1>
    <div class="meta-row">
      <span class="chip">${escapeHtml(module.block)}</span>
      ${module.weekLabel ? `<span class="chip">${escapeHtml(module.weekLabel)}</span>` : ''}
      ${module.hours ? `<span class="chip">~${module.hours} ч</span>` : ''}
      ${module.gradeTarget ? `<span class="chip">${escapeHtml(module.gradeTarget)}</span>` : ''}
      <span class="chip ${module.percent >= 100 ? 'ok' : 'warn'}">${module.percent}% пройдено</span>
    </div>
    ${module.goal ? `<div class="card"><h3>Цель модуля</h3><p style="margin:0;color:#c3cbd9">${escapeHtml(module.goal)}</p></div>` : ''}
    <div class="card theory">${renderMarkdown(module.theory || '_Теория ещё не написана._')}</div>
    <h3 style="margin:26px 0 12px;font-size:16px">Задания модуля</h3>
    <div id="tasks"></div>`;

  const tasksHost = el('tasks');
  for (const task of module.tasks) {
    tasksHost.appendChild(renderTask(task));
  }
}

function renderTask(task) {
  const wrapper = document.createElement('div');
  wrapper.className = 'task';
  wrapper.dataset.taskId = task.id;

  const status = task.status ?? { score: 0, verdict: null, revealed: false, done: false };
  const scoreClass = status.done ? 'ok' : status.score > 0 ? 'partial' : '';
  const kindLabel = { question: 'вопрос', small: 'практика', big: 'большая' }[task.kind] ?? task.kind;

  wrapper.innerHTML = `
    <div class="task-head">
      <span class="task-kind ${task.kind}">${kindLabel}</span>
      <span class="task-title">${escapeHtml(task.title)}</span>
      ${status.revealed ? '<span class="chip warn" title="Ответ был раскрыт наставником">с подсказкой</span>' : ''}
      <span class="task-score ${scoreClass}">${status.score > 0 ? `${status.score}%` : ''}</span>
    </div>
    <div class="task-body" hidden></div>`;

  const head = wrapper.querySelector('.task-head');
  const body = wrapper.querySelector('.task-body');
  let mounted = false;

  head.addEventListener('click', () => {
    body.hidden = !body.hidden;
    if (!body.hidden && !mounted) {
      mounted = true;
      if (task.kind === 'question') mountQuestion(body, task, status);
      else mountPractice(body, task, status);
    }
  });

  return wrapper;
}

/* ------------------------------- question ------------------------------- */

function mountQuestion(host, task, status) {
  const inputType = task.multiple ? 'checkbox' : 'radio';
  host.innerHTML = `
    <p style="margin:0 0 6px;color:#c3cbd9">${escapeHtml(task.prompt)}</p>
    ${task.multiple ? '<p style="margin:0;font-size:12.5px;color:var(--muted)">Можно выбрать несколько вариантов</p>' : ''}
    <div class="options">
      ${task.options.map((option) => `
        <label class="option" data-index="${option.index}">
          <input type="${inputType}" name="opt-${task.id}" value="${option.index}">
          <span>${escapeHtml(option.text)}</span>
        </label>`).join('')}
    </div>
    <div class="btn-row">
      <button class="btn primary" data-action="submit">Ответить</button>
      <span class="task-score" data-role="verdict"></span>
    </div>
    <div data-role="feedback"></div>`;

  const options = host.querySelectorAll('.option');
  options.forEach((label) => {
    label.addEventListener('click', () => {
      if (!task.multiple) options.forEach((other) => other.classList.remove('sel'));
      const input = label.querySelector('input');
      setTimeout(() => label.classList.toggle('sel', input.checked), 0);
    });
  });

  host.querySelector('[data-action=submit]').addEventListener('click', async (event) => {
    const selected = [...host.querySelectorAll('input:checked')].map((input) => Number(input.value));
    if (selected.length === 0) { toast('Выберите хотя бы один вариант', 'err'); return; }
    event.target.disabled = true;
    try {
      const result = await api(`/api/tasks/${task.id}/answer`, {
        method: 'POST',
        body: JSON.stringify({ selected }),
      });
      showQuestionResult(host, task, result);
      await refreshProgress();
    } catch (error) {
      toast(error.message, 'err');
      event.target.disabled = false;
    }
  });
}

function showQuestionResult(host, task, result) {
  const feedback = host.querySelector('[data-role=feedback]');
  const verdict = host.querySelector('[data-role=verdict]');
  verdict.textContent = result.correct ? 'Верно, 100%' : `${result.score}%`;
  verdict.className = `task-score ${result.correct ? 'ok' : 'partial'}`;

  const correct = new Set(result.detail?.correctIndexes ?? []);
  host.querySelectorAll('.option').forEach((label) => {
    const index = Number(label.dataset.index);
    label.classList.remove('sel');
    const input = label.querySelector('input');
    if (correct.has(index)) label.classList.add('right');
    else if (input.checked) label.classList.add('wrong');
    input.disabled = true;
  });

  feedback.innerHTML = result.explanation
    ? `<div class="msg ${result.correct ? 'ok' : ''}"
            style="background:var(--panel-2);border:1px solid var(--border);color:#c3cbd9">
         <strong>Разбор.</strong> ${escapeHtml(result.explanation)}
       </div>`
    : '';
}

/* ------------------------------- practice ------------------------------- */

function mountPractice(host, task, status) {
  for (const file of task.files) state.buffers.set(file.name, file.content);
  state.activeFile = task.files[0]?.name ?? null;

  host.innerHTML = `
    <pre class="statement">${escapeHtml(task.statement)}</pre>
    ${(task.requirements ?? []).length ? `
      <div style="font-size:13px;color:var(--muted);margin-top:12px">Требования</div>
      <ul class="reqs">${task.requirements.map((req) => `<li>${escapeHtml(req)}</li>`).join('')}</ul>` : ''}
    ${task.qualityGate ? `<div class="findings"><div class="finding">
        <strong>Контроль качества тестов.</strong> ${escapeHtml(task.qualityGate.description)}
      </div></div>` : ''}
    <div class="files-tabs" data-role="tabs"></div>
    <div class="editor-wrap"><div class="editor" data-role="editor"></div></div>
    <div class="btn-row">
      <button class="btn primary" data-action="run">Запустить</button>
      <button class="btn" data-action="reset">Сбросить файлы</button>
      <button class="btn" data-action="solution">Показать решение</button>
      <span class="task-score" data-role="verdict"></span>
    </div>
    <div class="run-output" data-role="output"></div>`;

  renderTabs(host, task);
  mountEditor(host, task);

  host.querySelector('[data-action=run]').addEventListener('click', (event) => runPractice(host, task, event.target));
  host.querySelector('[data-action=reset]').addEventListener('click', () => {
    for (const file of task.files) state.buffers.set(file.name, file.content);
    state.activeFile = task.files[0]?.name ?? null;
    renderTabs(host, task);
    mountEditor(host, task);
    toast('Файлы сброшены к исходным');
  });
  host.querySelector('[data-action=solution]').addEventListener('click', (event) => {
    revealSolution(host, task, event.currentTarget);
  });
}

function renderTabs(host, task) {
  const tabs = host.querySelector('[data-role=tabs]');
  tabs.innerHTML = task.files.map((file) => `
    <button class="file-tab ${file.name === state.activeFile ? 'active' : ''}" data-file="${file.name}">
      ${escapeHtml(file.name)}
    </button>`).join('');
  tabs.querySelectorAll('.file-tab').forEach((button) => {
    button.addEventListener('click', async () => {
      if (state.editor) state.buffers.set(state.activeFile, state.editor.state.doc.toString());
      state.activeFile = button.dataset.file;
      renderTabs(host, task);
      mountEditor(host, task);
    });
  });
}

async function mountEditor(host, task) {
  const container = host.querySelector('[data-role=editor]');
  if (!container) return;
  destroyEditor();
  const source = state.buffers.get(state.activeFile) ?? '';
  const cm = await loadCodeMirror();

  if (cm) {
    container.innerHTML = '';
    state.editor = new cm.EditorView({
      doc: source,
      extensions: [
        cm.basicSetup,
        cm.java(),
        cm.oneDark,
        cm.keymap.of([cm.indentWithTab]),
        cm.EditorView.updateListener.of((update) => {
          if (update.docChanged && state.activeFile) {
            state.buffers.set(state.activeFile, update.state.doc.toString());
          }
        }),
      ],
      parent: container,
    });
    return;
  }

  // Fallback keeps the form usable even if the vendored bundle is missing.
  container.innerHTML = `<textarea spellcheck="false" data-role="fallback">${escapeHtml(source)}</textarea>`;
  const textarea = container.querySelector('textarea');
  textarea.addEventListener('input', () => state.buffers.set(state.activeFile, textarea.value));
  textarea.addEventListener('keydown', (event) => {
    if (event.key === 'Tab') {
      event.preventDefault();
      const { selectionStart: start, selectionEnd: end, value } = textarea;
      textarea.value = `${value.slice(0, start)}    ${value.slice(end)}`;
      textarea.selectionStart = textarea.selectionEnd = start + 4;
      state.buffers.set(state.activeFile, textarea.value);
    }
  });
}

async function runPractice(host, task, button) {
  if (state.editor && state.activeFile) {
    state.buffers.set(state.activeFile, state.editor.state.doc.toString());
  }
  const files = task.files.map((file) => ({ name: file.name, content: state.buffers.get(file.name) ?? '' }));
  const output = host.querySelector('[data-role=output]');
  const verdict = host.querySelector('[data-role=verdict]');

  button.disabled = true;
  button.textContent = 'Выполняется…';
  output.innerHTML = '<div class="empty">Компиляция и прогон тестов…</div>';

  try {
    const result = await api(`/api/tasks/${task.id}/run`, {
      method: 'POST',
      body: JSON.stringify({ files }),
    });
    verdict.textContent = `${result.score}%`;
    verdict.className = `task-score ${result.done ? 'ok' : result.score > 0 ? 'partial' : ''}`;
    renderRunResult(output, result);
    await refreshProgress();
  } catch (error) {
    output.innerHTML = `<div class="msg err">${escapeHtml(error.message)}</div>`;
  } finally {
    button.disabled = false;
    button.textContent = 'Запустить';
  }
}

function renderRunResult(host, result) {
  const parts = [];
  const levelText = {
    done: ['ok', 'Задача решена'],
    style: ['warn', 'Логика верна, есть замечания по стилю'],
    tests: ['err', 'Тесты не проходят'],
    'quality-gate': ['warn', 'Тесты ничего не проверяют'],
    compile: ['err', 'Ошибка компиляции'],
    run: ['err', 'Ошибка выполнения'],
    'test-compile': ['err', 'Не найдено ожидаемое API'],
  };
  const [kind, label] = levelText[result.level] ?? ['info', result.verdict ?? 'Результат'];
  parts.push(`<div class="out-head"><span class="badge ${kind}">${escapeHtml(label)}</span>
    <span style="color:var(--muted)">${result.score}%</span></div>`);

  if (result.summary) {
    const { found, successful, failed } = result.summary;
    parts.push(`<div style="font-size:13px;color:var(--muted)">Тестов: ${found}, прошло: ${successful}, упало: ${failed}</div>`);
  }

  if (result.error) parts.push(`<pre class="out err">${escapeHtml(result.error)}</pre>`);
  if (result.compilerOutput) parts.push(`<pre class="out err">${escapeHtml(result.compilerOutput)}</pre>`);

  if ((result.findings ?? []).length) {
    parts.push(`<div class="findings">${result.findings.map((finding) => `
      <div class="finding"><code>${escapeHtml(finding.rule)}</code> · ${escapeHtml(finding.file)}<br>
        ${escapeHtml(finding.message)}</div>`).join('')}</div>`);
  }

  if (result.qualityGate) {
    const gate = result.qualityGate;
    parts.push(`<div class="findings"><div class="finding">
      <strong>Контроль качества тестов:</strong>
      ${gate.detected
        ? 'ваши тесты падают на сломанной реализации — это правильно.'
        : 'ваши тесты проходят даже на сломанной реализации. Добавьте проверки, которые ловят ошибку.'}
    </div></div>`);
  }

  if ((result.tests ?? []).length) {
    parts.push(`<div class="test-list">${result.tests.map((test) => `
      <div class="test-row ${test.status}">
        <span class="mark">${test.status === 'passed' ? '✔' : test.status === 'failed' ? '✘' : '↷'}</span>
        <span>${escapeHtml(test.name)}${test.detail ? ` — ${escapeHtml(test.detail)}` : ''}</span>
      </div>`).join('')}</div>`);
  }

  host.innerHTML = parts.join('');
}

async function revealSolution(host, task, button) {
  // Toggle: clicking again hides the solution instead of stacking another copy.
  const existing = host.querySelector('.solution-box');
  if (existing) {
    existing.remove();
    button.dataset.open = '';
    button.textContent = 'Показать решение';
    return;
  }

  // Guard against double-clicks firing two requests before the first resolves:
  // without this the user gets one box per click that landed inside the request.
  if (button.dataset.busy === '1') return;
  button.dataset.busy = '1';
  button.disabled = true;

  try {
    const data = await api(`/api/tasks/${task.id}/solution`);
    const solution = data.solution;
    const box = document.createElement('div');
    box.className = 'solution-box';
    let body = '';
    if (solution.kind === 'question') {
      body = `<ul>${(solution.correct ?? []).map((item) => `<li>${escapeHtml(item.text)}</li>`).join('')}</ul>`;
    } else {
      body = (solution.files ?? []).map((file) => `
        <div style="font-family:var(--mono);font-size:12px;color:var(--muted);margin-top:8px">${escapeHtml(file.name)}</div>
        <pre>${escapeHtml(file.content)}</pre>`).join('');
    }
    box.innerHTML = `<h4>Эталонное решение</h4>${body}
      ${solution.explanation ? `<p style="font-size:13px;color:#c3cbd9">${escapeHtml(solution.explanation)}</p>` : ''}
      ${data.penalised ? '<p style="font-size:12.5px;color:var(--warn);margin-bottom:0">Задание помечено «с подсказкой»: при повторном решении вес составит 50%.</p>' : ''}`;
    host.appendChild(box);
    button.dataset.open = '1';
    button.textContent = 'Скрыть решение';
    await refreshProgress();
  } catch (error) {
    toast(error.message, 'err');
  } finally {
    button.dataset.busy = '';
    button.disabled = false;
  }
}

/* -------------------------------- progress ------------------------------- */

async function refreshProgress() {
  try {
    const [roadmap, module] = await Promise.all([
      api('/api/roadmap'),
      state.moduleId ? api(`/api/modules/${state.moduleId}`) : Promise.resolve(null),
    ]);
    state.roadmap = roadmap;
    renderSidebar();
    if (module) {
      state.module = module.module;
      const chip = document.querySelector('.meta-row .chip:last-child');
      if (chip) {
        chip.textContent = `${module.module.percent}% пройдено`;
        chip.className = `chip ${module.module.percent >= 100 ? 'ok' : 'warn'}`;
      }
      for (const task of module.module.tasks) {
        const wrapper = document.querySelector(`.task[data-task-id="${task.id}"]`);
        if (!wrapper) continue;
        const score = wrapper.querySelector('.task-score');
        if (score && task.status?.score > 0) {
          score.textContent = `${task.status.score}%`;
          score.className = `task-score ${task.status.done ? 'ok' : 'partial'}`;
        }
      }
    }
  } catch {
    /* progress refresh must never break the page */
  }
}

/* --------------------------------- admin -------------------------------- */

async function renderAdmin() {
  destroyEditor();
  document.title = 'Админка — AQA Course';
  const view = el('view');
  view.innerHTML = '<div class="empty">Загрузка…</div>';
  try {
    const [users, content] = await Promise.all([
      api('/api/admin/users'),
      api('/api/admin/content').catch(() => ({ modules: [], warnings: [] })),
    ]);
    const isAdmin = state.user.role === 'admin';

    view.innerHTML = `
      <h1 class="page-title">Админка</h1>
      <div class="meta-row">
        <span class="chip">${users.users.length} пользователей</span>
        <span class="chip">${content.modules.filter((m) => m.contentReady).length} модулей готово</span>
        ${content.warnings?.length ? `<span class="chip warn">${content.warnings.length} предупреждений контента</span>` : ''}
      </div>

      <div class="card">
        <h3>Пользователи</h3>
        <table class="grid">
          <thead><tr><th>Логин</th><th>Роль</th><th>Прогресс</th><th>Последний вход</th><th></th></tr></thead>
          <tbody>
            ${users.users.map((user) => `
              <tr>
                <td>${escapeHtml(user.username)}<br><span style="color:var(--muted);font-size:12px">${escapeHtml(user.display_name)}</span></td>
                <td><span class="chip">${escapeHtml(user.role)}</span></td>
                <td>${user.percent}%<br><span style="color:var(--muted);font-size:12px">${user.earned}/${user.total}</span></td>
                <td style="font-size:12.5px;color:var(--muted)">${escapeHtml(user.last_login_at ?? '—')}</td>
                <td><button class="btn" data-open-user="${user.id}" data-username="${escapeHtml(user.username)}">Открыть</button></td>
              </tr>`).join('')}
          </tbody>
        </table>
        ${isAdmin ? `
        <div style="margin-top:18px;border-top:1px solid var(--border);padding-top:16px">
          <h3 style="font-size:14px">Создать пользователя</h3>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
            <div><label>Логин</label><input id="new-username" type="text"></div>
            <div><label>Имя</label><input id="new-display" type="text"></div>
            <div><label>Роль</label>
              <select id="new-role"><option value="student">student</option><option value="mentor">mentor</option><option value="admin">admin</option></select>
            </div>
            <div><label>Пароль (мин. 10 символов)</label><input id="new-password" type="password"></div>
          </div>
          <div class="btn-row"><button class="btn primary" id="btn-create-user">Создать</button></div>
        </div>` : ''}
      </div>
      <div id="user-detail"></div>`;

    view.querySelectorAll('[data-open-user]').forEach((button) => {
      button.addEventListener('click', () => openUserDetail(button.dataset.openUser, button.dataset.username));
    });

    if (isAdmin) {
      el('btn-create-user').addEventListener('click', async (event) => {
        event.target.disabled = true;
        try {
          await api('/api/admin/users', {
            method: 'POST',
            body: JSON.stringify({
              username: el('new-username').value.trim(),
              displayName: el('new-display').value.trim(),
              role: el('new-role').value,
              password: el('new-password').value,
            }),
          });
          toast('Пользователь создан', 'ok');
          renderAdmin();
        } catch (error) {
          toast(error.message, 'err');
          event.target.disabled = false;
        }
      });
    }
  } catch (error) {
    view.innerHTML = `<div class="msg err">${escapeHtml(error.message)}</div>`;
  }
}

async function openUserDetail(userId, username) {
  const host = el('user-detail');
  host.innerHTML = '<div class="empty">Загрузка…</div>';
  try {
    const data = await api(`/api/admin/users/${userId}/progress`);
    const tasks = data.progress.modules.flatMap((module) => module.tasks.map((task) => ({ module, task })));

    host.innerHTML = `
      <div class="card">
        <h3>${escapeHtml(username)} · ${data.progress.overall.percent}%</h3>
        <p style="color:var(--muted);font-size:13px;margin:0">
          ${data.progress.overall.earned} из ${data.progress.overall.total} баллов
        </p>
        <p style="color:var(--muted);font-size:13px">
          Раскрытых заданий: ${data.reveals.length}
        </p>
        <table class="grid">
          <thead><tr><th>Задание</th><th>Балл</th><th>Статус</th><th></th></tr></thead>
          <tbody>
            ${tasks.map(({ module, task }) => `
              <tr>
                <td>${module.order}. ${escapeHtml(task.title)}</td>
                <td>${task.score}%</td>
                <td>${task.revealed ? '<span class="chip warn">с подсказкой</span>' : task.done ? '<span class="chip ok">закрыто</span>' : '<span class="chip">—</span>'}</td>
                <td><button class="btn" data-reveal="${escapeHtml(task.id)}" ${task.revealed ? 'disabled' : ''}>
                  ${task.revealed ? 'Уже раскрыто' : 'Показать ответ'}</button></td>
              </tr>`).join('')}
          </tbody>
        </table>
        ${data.reveals.length ? `
          <h3 style="font-size:13px;margin-top:18px">Журнал раскрытий</h3>
          <table class="grid">
            <thead><tr><th>Задание</th><th>Кто</th><th>Когда</th><th>Причина</th></tr></thead>
            <tbody>${data.reveals.map((row) => `
              <tr><td>${escapeHtml(row.task_id)}</td><td>${escapeHtml(row.actor ?? '—')}</td>
                  <td>${escapeHtml(row.created_at)}</td><td>${escapeHtml(row.reason || '—')}</td></tr>`).join('')}
            </tbody>
          </table>` : ''}
      </div>`;

    host.querySelectorAll('[data-reveal]').forEach((button) => {
      button.addEventListener('click', async () => {
        const reason = prompt('Причина раскрытия (ученик увидит пометку «с подсказкой»):', 'Застрял, разбираем вместе');
        if (reason === null) return;
        button.disabled = true;
        try {
          await api(`/api/admin/users/${userId}/reveal/${button.dataset.reveal}`, {
            method: 'POST',
            body: JSON.stringify({ reason }),
          });
          toast('Ответ раскрыт этому ученику', 'ok');
          openUserDetail(userId, username);
        } catch (error) {
          toast(error.message, 'err');
          button.disabled = false;
        }
      });
    });
  } catch (error) {
    host.innerHTML = `<div class="msg err">${escapeHtml(error.message)}</div>`;
  }
}

/* --------------------------------- boot --------------------------------- */

async function boot() {
  renderShell();
  try {
    const roadmap = await api('/api/roadmap');
    state.roadmap = roadmap;
    renderSidebar();
    const firstReady = roadmap.modules.find((module) => module.contentReady);
    if (firstReady) {
      await openModule(firstReady.id);
    } else {
      el('view').innerHTML = '<div class="empty">Пока нет опубликованных модулей.</div>';
    }
  } catch (error) {
    if (error.status === 401) { renderLogin(); return; }
    el('view').innerHTML = `<div class="msg err">${escapeHtml(error.message)}</div>`;
  }
}

(async function start() {
  try {
    const body = await api('/api/auth/me');
    state.user = body.user;
    await boot();
  } catch (error) {
    // 401 here just means "no session yet" - that is the normal first visit,
    // not an error worth showing or logging.
    if (error.status !== 401) toast(error.message, 'err');
    renderLogin();
  }
})();

window.addEventListener('beforeunload', destroyEditor);
