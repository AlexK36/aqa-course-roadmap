import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';

/**
 * Content is authored as files, not in the database: a module is a folder with
 * module.json (metadata + tasks), theory.md (the lesson) and optional assets.
 * The loader validates strictly so a typo in a JSON file fails loudly at boot
 * instead of silently dropping a task from the roadmap.
 */
const TASK_WEIGHTS = { question: 1, small: 3, big: 10 };
const REQUIRED_PER_MODULE = { question: 5, small: 4, big: 1 };

let cache = null;

export function loadContent({ force = false } = {}) {
  if (cache && !force) return cache;
  const modules = [];
  if (!fs.existsSync(config.contentDir)) {
    cache = { modules, warnings: ['content/ directory is missing'] };
    return cache;
  }

  const warnings = [];
  const dirs = fs
    .readdirSync(config.contentDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  for (const dir of dirs) {
    const moduleDir = path.join(config.contentDir, dir);
    const metaPath = path.join(moduleDir, 'module.json');
    if (!fs.existsSync(metaPath)) {
      warnings.push(`${dir}: module.json is missing, skipped`);
      continue;
    }
    let meta;
    try {
      meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    } catch (error) {
      warnings.push(`${dir}: invalid module.json (${error.message})`);
      continue;
    }

    const theoryPath = path.join(moduleDir, 'theory.md');
    const theory = fs.existsSync(theoryPath) ? fs.readFileSync(theoryPath, 'utf8') : '';

    const tasks = Array.isArray(meta.tasks) ? meta.tasks : [];
    const counts = { question: 0, small: 0, big: 0 };
    const ids = new Set();
    const normalised = [];

    for (const task of tasks) {
      const problem = validateTask(task, dir, ids);
      if (problem) {
        warnings.push(`${dir}/${task?.id ?? '?'}: ${problem}`);
        continue;
      }
      ids.add(task.id);
      counts[task.kind] += 1;
      normalised.push({
        ...task,
        moduleId: meta.id,
        weight: task.weight ?? TASK_WEIGHTS[task.kind],
      });
    }

    const ready = counts.question >= REQUIRED_PER_MODULE.question
      && counts.small >= REQUIRED_PER_MODULE.small
      && counts.big >= REQUIRED_PER_MODULE.big
      && theory.trim().length > 0;

    modules.push({
      id: meta.id,
      order: Number(meta.order ?? 999),
      block: meta.block ?? 'Other',
      title: meta.title ?? dir,
      goal: meta.goal ?? '',
      gradeTarget: meta.gradeTarget ?? '',
      weekLabel: meta.weekLabel ?? '',
      hours: meta.hours ?? null,
      theory,
      tasks: normalised,
      counts,
      contentReady: ready ? 1 : 0,
      dir,
    });
  }

  modules.sort((a, b) => a.order - b.order);
  const totalWeight = modules.reduce(
    (sum, module) => sum + module.tasks.reduce((inner, task) => inner + task.weight, 0),
    0,
  );

  cache = { modules, warnings, totalWeight, loadedAt: new Date().toISOString() };
  return cache;
}

function validateTask(task, dir, seenIds) {
  if (!task || typeof task !== 'object') return 'task is not an object';
  if (typeof task.id !== 'string' || !/^[a-z0-9][a-z0-9-]{2,63}$/.test(task.id)) {
    return 'id must be kebab-case, 3-64 chars';
  }
  if (seenIds.has(task.id)) return 'duplicate id inside module';
  if (!['question', 'small', 'big'].includes(task.kind)) return 'kind must be question|small|big';
  if (typeof task.title !== 'string' || !task.title.trim()) return 'title is required';

  if (task.kind === 'question') {
    if (!Array.isArray(task.options) || task.options.length < 2) return 'question needs >= 2 options';
    const correct = new Set(
      task.options.map((option, index) => (option.correct ? index : -1)).filter((index) => index >= 0),
    );
    if (correct.size === 0) return 'question needs at least one correct option';
  }

  if (Array.isArray(task.libs)) {
    for (const lib of task.libs) {
      if (typeof lib !== 'string' || !/^[a-z0-9_-]+$/.test(lib)) {
        return `libs entry "${lib}" must be a lowercase name`;
      }
    }
  }
  if (task.initialSql !== undefined && typeof task.initialSql !== 'string') {
    return 'initialSql must be a string of SQL statements';
  }

  if (task.kind === 'small' || task.kind === 'big') {
    if (!Array.isArray(task.files) || task.files.length === 0) return 'practice task needs starter files';
    for (const file of task.files) {
      if (!/^[A-Za-z_][\w$]*\.java$/.test(file.name ?? '')) return `starter file name invalid: ${file.name}`;
    }
    if (!Array.isArray(task.tests) || task.tests.length === 0) return 'practice task needs hidden tests';
    for (const test of task.tests) {
      if (typeof test.filename !== 'string' || typeof test.content !== 'string') {
        return 'hidden test entries need filename and content';
      }
    }
  }
  return null;
}

export function findModule(moduleId) {
  return loadContent().modules.find((module) => module.id === moduleId) ?? null;
}

export function findTask(taskId) {
  for (const module of loadContent().modules) {
    const task = module.tasks.find((candidate) => candidate.id === taskId);
    if (task) return { module, task };
  }
  return null;
}

/** Strip solutions and hidden tests before anything goes to the browser. */
export function publicTask(task) {
  const base = {
    id: task.id,
    kind: task.kind,
    title: task.title,
    weight: task.weight,
    moduleId: task.moduleId,
  };
  if (task.kind === 'question') {
    return {
      ...base,
      prompt: task.prompt ?? '',
      options: task.options.map((option, index) => ({ index, text: option.text })),
      multiple: task.options.filter((option) => option.correct).length > 1,
    };
  }
  return {
    ...base,
    prompt: task.prompt ?? task.statement ?? '',
    statement: task.statement ?? '',
    requirements: task.requirements ?? [],
    files: task.files.map((file) => ({ name: file.name, content: file.content })),
    visibleTests: (task.visibleTests ?? []).map((test) => ({
      name: test.name ?? test.filename,
      content: test.content,
    })),
    runnable: Boolean(task.runnable),
    // The mutation is announced, never shipped: the student knows the quality bar
    // ("your tests must fail on broken code") but not the mutant itself.
    qualityGate: task.mutation
      ? { enabled: true, description: task.mutation.description ?? '' }
      : null,
    hints: task.hints ?? [],
  };
}

export function solutionFor(task) {
  if (task.kind === 'question') {
    return {
      kind: 'question',
      correct: task.options
        .map((option, index) => (option.correct ? { index, text: option.text } : null))
        .filter(Boolean),
      explanation: task.explanation ?? '',
    };
  }
  return {
    kind: task.kind,
    files: mergeSolution(task.files ?? [], task.solution ?? []),
    tests: task.tests ?? [],
    explanation: task.explanation ?? '',
  };
}

/**
 * A solution only lists the files it rewrites; everything else comes from the
 * starter set. Merging here keeps content files short and guarantees the shown
 * solution actually compiles as a whole submission.
 */
export function mergeSolution(starterFiles, solutionFiles) {
  const byName = new Map(starterFiles.map((file) => [file.name, { ...file }]));
  for (const file of solutionFiles) byName.set(file.name, { ...file });
  return [...byName.values()];
}
