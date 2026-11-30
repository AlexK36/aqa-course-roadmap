#!/usr/bin/env node
/**
 * Builds a static showcase of the roadmap into dist-site/.
 *
 * The showcase is for publishing the course structure (modules, goals, task titles,
 * theory) while the interactive platform - code execution, progress, accounts -
 * stays local. It also strips every answer, hidden test and solution, so a static
 * export can never leak the grading keys.
 */
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../app/config.js';
import { loadContent } from '../app/content.js';

// Cloudflare Pages needs the site committed (or built in CI). `dist-site/` is for
// local inspection and is gitignored; `docs/` is the published copy.
const outDir = path.join(config.root, process.env.SITE_OUT || 'dist-site');

const ESCAPE = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const escapeHtml = (value) => String(value).replace(/[&<>"]/g, (char) => ESCAPE[char]);

function renderMarkdown(markdown) {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let index = 0;
  let listType = null;
  const closeList = () => { if (listType) { out.push(`</${listType}>`); listType = null; } };

  const youtubeId = (raw) => {
    const value = String(raw || '').trim();
    const fromUrl = value.match(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?v=|embed\/|shorts\/))([A-Za-z0-9_-]{11})/);
    if (fromUrl) return fromUrl[1];
    if (/^[A-Za-z0-9_-]{11}$/.test(value)) return value;
    return null;
  };
  const inline = (text) => escapeHtml(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');

  while (index < lines.length) {
    const line = lines[index];

    const video = line.match(/^@video\s+(\S+)(?:\s+(.*))?$/);
    if (video) {
      const id = youtubeId(video[1]);
      if (id) {
        closeList();
        const title = (video[2] || '').trim();
        const caption = title ? `<figcaption>${escapeHtml(title)}</figcaption>` : '';
        out.push(`<figure class="video"><iframe src="https://www.youtube-nocookie.com/embed/${id}" title="${escapeHtml(title || 'Video')}" allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe>${caption}</figure>`);
        index++;
        continue;
      }
    }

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
      const split = (row) => row.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
      const header = split(line);
      index += 2;
      const rows = [];
      while (index < lines.length && /^\s*\|/.test(lines[index])) {
        rows.push(split(lines[index]));
        index++;
      }
      out.push('<table><thead><tr>' + header.map((c) => `<th>${inline(c)}</th>`).join('') + '</tr></thead><tbody>');
      for (const row of rows) out.push('<tr>' + row.map((c) => `<td>${inline(c)}</td>`).join('') + '</tr>');
      out.push('</tbody></table>');
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    if (heading) {
      closeList();
      out.push(`<h${heading[1].length}>${inline(heading[2])}</h${heading[1].length}>`);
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

    if (!line.trim()) { closeList(); index++; continue; }

    closeList();
    const paragraph = [line];
    index++;
    while (index < lines.length && lines[index].trim()
      && !/^(\s*[-*]\s|\s*\d+\.\s|#{1,6}\s|\s*```|\s*\||\s*>)/.test(lines[index])) {
      paragraph.push(lines[index]);
      index++;
    }
    out.push(`<p>${inline(paragraph.join(' '))}</p>`);
  }
  closeList();
  return out.join('\n');
}

const STYLE = `
:root{--bg:#0f1115;--panel:#161a22;--panel2:#1c212b;--border:#262c38;--text:#e6e9ef;--muted:#8b93a3;--accent:#4f8cff;--ok:#35c07a;--mono:ui-monospace,Menlo,monospace}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:16px/1.7 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
.wrap{max-width:900px;margin:0 auto;padding:48px 24px 96px}
a{color:var(--accent);text-decoration:none}a:hover{text-decoration:underline}
h1{font-size:34px;line-height:1.25;margin:0 0 10px}
h2{font-size:23px;margin:40px 0 12px;padding-bottom:8px;border-bottom:1px solid var(--border)}
h3{font-size:18px;margin:26px 0 8px}
.lead{color:var(--muted);font-size:17px;margin:0 0 28px}
.chip{display:inline-block;font-size:12px;padding:3px 10px;border-radius:99px;background:var(--panel2);border:1px solid var(--border);color:var(--muted);margin:0 6px 6px 0}
.card{background:var(--panel);border:1px solid var(--border);border-radius:12px;padding:22px;margin:16px 0}
.card h3{margin-top:0}
.tasks{font-size:14px;color:var(--muted);margin:10px 0 0}
.tasks li{margin:3px 0}
code{font-family:var(--mono);font-size:.9em;background:var(--panel2);padding:1px 5px;border-radius:4px;border:1px solid var(--border)}
pre{background:#0b0e13;border:1px solid var(--border);border-radius:10px;padding:16px;overflow-x:auto}
pre code{background:none;border:none;padding:0;font-size:13px;line-height:1.6}
table{border-collapse:collapse;width:100%;margin:16px 0;font-size:14.5px}
th,td{border:1px solid var(--border);padding:8px 12px;text-align:left;vertical-align:top}
th{background:var(--panel2)}
blockquote{margin:16px 0;padding:12px 18px;border-left:3px solid var(--accent);background:#1e2b45;border-radius:0 8px 8px 0}
hr{border:none;border-top:1px solid var(--border);margin:28px 0}
ul,ol{padding-left:24px}
.video{margin:16px 0 20px;background:#0b0e13;border:1px solid var(--border);border-radius:8px;overflow:hidden}
.video iframe{display:block;width:100%;aspect-ratio:16/9;border:0;background:#000}
.video figcaption{padding:8px 12px;font-size:13px;color:var(--muted)}
footer{margin-top:60px;padding-top:22px;border-top:1px solid var(--border);color:var(--muted);font-size:13.5px}
`;

function page({ title, body, back = true, depth = 0 }) {
  // Relative links: Cloudflare Pages may serve the site under a sub-path, and an
  // absolute "/modules/..." would then point at the domain root and 404.
  const toRoot = depth === 0 ? './' : '../';
  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>${STYLE}</style>
</head>
<body>
<div class="wrap">
${back ? `<p style="margin:0 0 20px"><a href="${toRoot}index.html">← К роадмапу</a></p>` : ''}
${body}
<footer>
Учебный проект. Материалы написаны самостоятельно по публичной документации.
Интерактивная версия с исполняемыми задачами запускается локально.
</footer>
</div>
</body>
</html>`;
}

function build() {
  const content = loadContent({ force: true });
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  const blocks = new Map();
  for (const module of content.modules) {
    if (!blocks.has(module.block)) blocks.set(module.block, []);
    blocks.get(module.block).push(module);
  }

  const totalTasks = content.modules.reduce((sum, module) => sum + module.tasks.length, 0);
  const readyModules = content.modules.filter((module) => module.contentReady === 1);
  const totalHours = content.modules.reduce((sum, module) => sum + (module.hours ?? 0), 0);

  const indexBody = `
<h1>Роадмап AQA: с нуля до оффера в финтех</h1>
<p class="lead">25 модулей по одному в неделю. От техник тест-дизайна до своего фреймворка
автоматизации, CI и микросервисов.</p>
<div>
  <span class="chip">${content.modules.length} модулей</span>
  <span class="chip">${totalTasks} заданий</span>
  <span class="chip">~${totalHours} часов</span>
  <span class="chip">${readyModules.length} модулей с заданиями</span>
</div>
${[...blocks.entries()].map(([block, modules]) => `
<h2>${escapeHtml(block)}</h2>
${modules.map((module) => `
<div class="card">
  <h3><a href="./modules/${module.id}.html">${module.order}. ${escapeHtml(module.title)}</a></h3>
  <p style="margin:0 0 8px;color:#c3cbd9">${escapeHtml(module.goal ?? '')}</p>
  <div>
    <span class="chip">${escapeHtml(module.weekLabel || '')}</span>
    ${module.hours ? `<span class="chip">~${module.hours} ч</span>` : ''}
    ${module.gradeTarget ? `<span class="chip">${escapeHtml(module.gradeTarget)}</span>` : ''}
    <span class="chip">${module.contentReady ? `${module.tasks.length} заданий` : 'в разработке'}</span>
  </div>
</div>`).join('')}`).join('')}`;

  fs.writeFileSync(path.join(outDir, 'index.html'), page({ title: 'Роадмап AQA', body: indexBody, back: false }));

  fs.mkdirSync(path.join(outDir, 'modules'), { recursive: true });
  for (const module of content.modules) {
    const taskList = module.tasks
      .map((task) => {
        const kind = { question: 'вопрос', small: 'практика', big: 'большая задача' }[task.kind] ?? task.kind;
        return `<li>${escapeHtml(task.title)} <span style="opacity:.7">(${kind})</span></li>`;
      })
      .join('');

    const body = `
<h1>${module.order}. ${escapeHtml(module.title)}</h1>
<p class="lead">${escapeHtml(module.goal ?? '')}</p>
<div>
  <span class="chip">${escapeHtml(module.block)}</span>
  ${module.weekLabel ? `<span class="chip">${escapeHtml(module.weekLabel)}</span>` : ''}
  ${module.hours ? `<span class="chip">~${module.hours} ч</span>` : ''}
  ${module.gradeTarget ? `<span class="chip">${escapeHtml(module.gradeTarget)}</span>` : ''}
</div>
${module.theory ? `<div>${renderMarkdown(module.theory)}</div>` : '<p class="lead">Теория ещё пишется.</p>'}
${module.tasks.length ? `<h2>Задания модуля</h2><ul class="tasks">${taskList}</ul>
<p style="color:var(--muted);font-size:14px">Условия, тесты и эталонные решения доступны
в интерактивной версии курса: она запускается локально и проверяет код реальным прогоном.</p>` : ''}`;

    fs.writeFileSync(
      path.join(outDir, 'modules', `${module.id}.html`),
      page({ title: `${module.order}. ${module.title}`, body, depth: 1 }),
    );
  }

  // A static export must never contain grading material. Note that assertEquals in
  // theory text is legitimate teaching material, so only real leaks are forbidden:
  // hidden test class names, the grader jar, and the solution payload key.
  const forbidden = ['HiddenTest', '"solution"', 'junit-console', 'reference-solution'];
  let leaks = 0;
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { walk(full); continue; }
      if (!entry.name.endsWith('.html')) continue;
      const text = fs.readFileSync(full, 'utf8');
      for (const needle of forbidden) {
        if (text.includes(needle)) {
          console.error(`  leak: ${path.relative(outDir, full)} contains ${needle}`);
          leaks++;
        }
      }
    }
  };
  walk(outDir);

  console.log(`export-static: ${content.modules.length + 3} pages -> ${path.relative(config.root, outDir)}/`);
  console.log(`  modules: ${content.modules.length}, with tasks: ${readyModules.length}, total tasks: ${totalTasks}`);
  console.log(`  reference-solution leak check: ${leaks === 0 ? 'clean' : `${leaks} LEAKS`}`);
  // Pages needs a 404 page so unknown paths do not show the platform default.
  fs.writeFileSync(
    path.join(outDir, '404.html'),
    page({
      title: 'Страница не найдена',
      body: '<h1>404</h1><p class="lead">Такой страницы нет. Вернитесь к роадмапу.</p>',
      back: true,
      depth: 0,
    }),
  );
  // Jekyll processing must stay off so files are served verbatim.
  fs.writeFileSync(path.join(outDir, '.nojekyll'), '');

  if (leaks > 0) process.exit(1);
}

build();
