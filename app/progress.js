import { loadContent } from './content.js';
import { all, get, run } from './db.js';

const WEIGHT = { question: 1, small: 3, big: 10 };

/** A task solved after its answer was revealed earns half weight. */
export const REVEAL_FACTOR = 0.5;

/**
 * Progress is weighted, not counted: a 10-point module project must not be worth
 * the same as a one-line quiz answer. The sidebar therefore reports earned/total
 * weight per task, per module, per block and overall.
 */
export function progressFor(userId) {
  const content = loadContent();
  const rows = all(
    'SELECT task_id, best_score, best_verdict, revealed FROM progress WHERE user_id = ?',
    [userId],
  );
  const byTask = new Map(rows.map((row) => [row.task_id, row]));

  const modules = content.modules.map((module) => {
    let earned = 0;
    let total = 0;
    const tasks = module.tasks.map((task) => {
      const weight = task.weight ?? WEIGHT[task.kind];
      total += weight;
      const row = byTask.get(task.id);
      const score = row ? row.best_score : 0;
      const revealed = row ? Boolean(row.revealed) : false;
      const factor = revealed && score > 0 ? REVEAL_FACTOR : 1;
      earned += weight * (score / 100) * factor;
      return {
        id: task.id,
        kind: task.kind,
        title: task.title,
        weight,
        score,
        revealed,
        verdict: row?.best_verdict ?? null,
        done: score >= 100,
      };
    });
    return {
      id: module.id,
      order: module.order,
      block: module.block,
      title: module.title,
      contentReady: module.contentReady,
      earned: round(earned),
      total,
      percent: total > 0 ? round((earned / total) * 100) : 0,
      tasks,
    };
  });

  const blocks = new Map();
  for (const module of modules) {
    const bucket = blocks.get(module.block) ?? { block: module.block, earned: 0, total: 0, moduleCount: 0 };
    bucket.earned += module.earned;
    bucket.total += module.total;
    bucket.moduleCount += 1;
    blocks.set(module.block, bucket);
  }

  const totals = modules.reduce(
    (acc, module) => ({ earned: acc.earned + module.earned, total: acc.total + module.total }),
    { earned: 0, total: 0 },
  );

  return {
    overall: {
      earned: round(totals.earned),
      total: totals.total,
      percent: totals.total > 0 ? round((totals.earned / totals.total) * 100) : 0,
    },
    blocks: [...blocks.values()].map((bucket) => ({
      block: bucket.block,
      earned: round(bucket.earned),
      total: bucket.total,
      percent: bucket.total > 0 ? round((bucket.earned / bucket.total) * 100) : 0,
      moduleCount: bucket.moduleCount,
    })),
    modules,
  };
}

export function recordAttempt({ userId, taskId, submitted, score, verdict, report }) {
  const insert = run(
    'INSERT INTO attempts(user_id, task_id, submitted, score, verdict, report) VALUES(?,?,?,?,?,?)',
    [userId, taskId, JSON.stringify(submitted), score, verdict, report ? JSON.stringify(report) : null],
  );

  const existing = get('SELECT best_score, best_verdict FROM progress WHERE user_id = ? AND task_id = ?', [
    userId,
    taskId,
  ]);

  if (!existing) {
    run(
      'INSERT INTO progress(user_id, task_id, best_score, best_verdict, attempts) VALUES(?,?,?,?,1)',
      [userId, taskId, score, verdict],
    );
  } else {
    const bestScore = Math.max(existing.best_score, score);
    const bestVerdict = score >= existing.best_score ? verdict : existing.best_verdict;
    run(
      `UPDATE progress
          SET best_score = ?, best_verdict = ?, attempts = attempts + 1, updated_at = datetime('now')
        WHERE user_id = ? AND task_id = ?`,
      [bestScore, bestVerdict, userId, taskId],
    );
  }
  return Number(insert.lastInsertRowid);
}

/** Keep the most recent submissions intact, blank older payloads to bound DB growth. */
export function pruneAttempts(userId, taskId, keepWithCode) {
  const rows = all('SELECT id FROM attempts WHERE user_id = ? AND task_id = ? ORDER BY id DESC', [userId, taskId]);
  for (const row of rows.slice(keepWithCode)) {
    run('UPDATE attempts SET submitted = ? WHERE id = ?', ['{"pruned":true}', row.id]);
  }
}

export function markRevealed({ userId, taskId, actorId, reason }) {
  run('INSERT INTO reveals(user_id, task_id, actor_id, reason) VALUES(?,?,?,?)', [
    userId,
    taskId,
    actorId,
    reason ?? null,
  ]);
  const existing = get('SELECT 1 AS ok FROM progress WHERE user_id = ? AND task_id = ?', [userId, taskId]);
  if (existing) {
    run("UPDATE progress SET revealed = 1, updated_at = datetime('now') WHERE user_id = ? AND task_id = ?", [
      userId,
      taskId,
    ]);
  } else {
    run('INSERT INTO progress(user_id, task_id, best_score, revealed) VALUES(?,?,0,1)', [userId, taskId]);
  }
}

export function revealedTasks(userId) {
  return new Set(all('SELECT task_id FROM progress WHERE user_id = ? AND revealed = 1', [userId]).map((r) => r.task_id));
}

function round(value) {
  return Math.round(value * 10) / 10;
}
