import { loadContent, findModule, findTask, publicTask, solutionFor } from '../content.js';
import { progressFor, recordAttempt, pruneAttempts, revealedTasks } from '../progress.js';
import { scoreQuestion, scorePractice } from '../scoring.js';
import { runSubmission } from '../grader/runner.js';
import { config } from '../config.js';
import { roleAtLeast } from '../auth.js';
import { audit, all } from '../db.js';

export default function registerLearnRoutes(app) {
  app.get('/api/roadmap', async (request, reply) => {
    if (!request.user) return reply.code(401).send({ error: 'Not authenticated' });
    const content = loadContent();
    const progress = progressFor(request.user.id);
    const progressById = new Map(progress.modules.map((module) => [module.id, module]));
    // Students see the whole roadmap, including modules that are not authored yet,
    // so the course structure is visible from day one. Opening a locked module is
    // refused by /api/modules/:id - the sidebar only greys it out.
    const visible = content.modules;

    return {
      user: request.user,
      overall: progress.overall,
      blocks: progress.blocks,
      modules: visible.map((module) => {
        const stats = progressById.get(module.id);
        return {
          id: module.id,
          order: module.order,
          block: module.block,
          title: module.title,
          goal: module.goal,
          gradeTarget: module.gradeTarget,
          weekLabel: module.weekLabel,
          hours: module.hours,
          contentReady: module.contentReady,
          counts: module.counts,
          percent: stats?.percent ?? 0,
          tasks: stats?.tasks ?? [],
        };
      }),
    };
  });

  app.get('/api/modules/:moduleId', async (request, reply) => {
    if (!request.user) return reply.code(401).send({ error: 'Not authenticated' });
    const module = findModule(request.params.moduleId);
    if (!module) return reply.code(404).send({ error: 'Module not found' });
    if (!roleAtLeast(request.user.role, 'mentor') && !module.contentReady) {
      return reply.code(403).send({ error: 'This module is not published yet' });
    }

    const progress = progressFor(request.user.id).modules.find((item) => item.id === module.id);
    const taskStats = new Map((progress?.tasks ?? []).map((task) => [task.id, task]));

    return {
      module: {
        id: module.id,
        order: module.order,
        block: module.block,
        title: module.title,
        goal: module.goal,
        gradeTarget: module.gradeTarget,
        weekLabel: module.weekLabel,
        hours: module.hours,
        theory: module.theory,
        contentReady: module.contentReady,
        percent: progress?.percent ?? 0,
        tasks: module.tasks.map((task) => ({
          ...publicTask(task),
          status: taskStats.get(task.id) ?? { score: 0, verdict: null, revealed: false, done: false },
        })),
      },
    };
  });

  app.post('/api/tasks/:taskId/answer', async (request, reply) => {
    if (!request.user) return reply.code(401).send({ error: 'Not authenticated' });
    const found = findTask(request.params.taskId);
    if (!found) return reply.code(404).send({ error: 'Task not found' });
    if (found.task.kind !== 'question') return reply.code(400).send({ error: 'Not a question task' });

    const { selected } = request.body ?? {};
    const result = scoreQuestion(found.task, selected);
    recordAttempt({
      userId: request.user.id,
      taskId: found.task.id,
      submitted: { selected },
      score: result.score,
      verdict: result.verdict,
      report: { detail: result.detail },
    });

    return {
      score: result.score,
      verdict: result.verdict,
      correct: result.score === 100,
      // The explanation is safe to return once the student has answered.
      explanation: found.task.explanation ?? '',
      detail: result.detail,
    };
  });

  app.post('/api/tasks/:taskId/run', async (request, reply) => {
    if (!request.user) return reply.code(401).send({ error: 'Not authenticated' });
    const found = findTask(request.params.taskId);
    if (!found) return reply.code(404).send({ error: 'Task not found' });
    if (found.task.kind === 'question') return reply.code(400).send({ error: 'Question tasks are not runnable' });
    if (!config.executorEnabled) {
      return reply.code(503).send({ error: 'Code execution is disabled on this deployment (EXECUTOR_ENABLED=0)' });
    }

    const files = request.body?.files;
    const runResult = await runSubmission({
      files,
      hiddenTests: found.task.tests,
      extraClasspath: found.task.classpath ?? [],
      expectedClasses: found.task.expectedClasses ?? [],
      mutation: found.task.mutation ?? null,
      libs: found.task.libs ?? [],
    });

    if (runResult.verdict === 'invalid') {
      return reply.code(400).send({ verdict: 'invalid', error: runResult.error });
    }

    const scored = scorePractice(runResult);
    const attemptId = recordAttempt({
      userId: request.user.id,
      taskId: found.task.id,
      submitted: { files },
      score: scored.score,
      verdict: scored.verdict,
      report: {
        level: scored.level,
        summary: scored.summary,
        findings: scored.findings,
      },
    });
    pruneAttempts(request.user.id, found.task.id, config.limits.keepAttemptsWithCode);

    return {
      attemptId,
      verdict: scored.verdict,
      score: scored.score,
      level: scored.level,
      done: scored.score >= 100,
      error: scored.error ?? runResult.error ?? null,
      compilerOutput: runResult.compilerOutput ?? null,
      summary: runResult.summary ?? null,
      tests: runResult.tests ?? [],
      findings: runResult.findings ?? [],
      qualityGate: runResult.mutation ?? null,
      timedOut: runResult.verdict === 'timeout',
    };
  });

  app.get('/api/tasks/:taskId/attempts', async (request, reply) => {
    if (!request.user) return reply.code(401).send({ error: 'Not authenticated' });
    const rows = all(
      `SELECT id, score, verdict, created_at, submitted, report
         FROM attempts WHERE user_id = ? AND task_id = ? ORDER BY id DESC LIMIT 20`,
      [request.user.id, request.params.taskId],
    );
    return {
      attempts: rows.map((row) => ({
        id: row.id,
        score: row.score,
        verdict: row.verdict,
        createdAt: row.created_at,
        submitted: safeJson(row.submitted),
        report: safeJson(row.report),
      })),
    };
  });

  /**
   * Revealing a solution is a deliberate teaching act by a mentor, not a student
   * escape hatch: only mentor/admin can reveal, it is scoped to one student and one
   * task, and it is written to the audit log and to the student's progress.
   */
  app.post('/api/admin/users/:userId/reveal/:taskId', async (request, reply) => {
    if (!request.user) return reply.code(401).send({ error: 'Not authenticated' });
    if (!roleAtLeast(request.user.role, 'mentor')) return reply.code(403).send({ error: 'Mentor role required' });

    const targetUserId = Number(request.params.userId);
    const found = findTask(request.params.taskId);
    if (!found) return reply.code(404).send({ error: 'Task not found' });

    const { markRevealed } = await import('../progress.js');
    markRevealed({
      userId: targetUserId,
      taskId: found.task.id,
      actorId: request.user.id,
      reason: request.body?.reason ?? '',
    });
    audit(request.user.id, 'reveal.solution', `${targetUserId}:${found.task.id}`, request.body?.reason ?? null);

    return { ok: true };
  });

  app.get('/api/tasks/:taskId/solution', async (request, reply) => {
    if (!request.user) return reply.code(401).send({ error: 'Not authenticated' });
    const found = findTask(request.params.taskId);
    if (!found) return reply.code(404).send({ error: 'Task not found' });

    const revealed = roleAtLeast(request.user.role, 'mentor')
      || revealedTasks(request.user.id).has(found.task.id);
    if (!revealed) {
      return reply.code(403).send({
        error: 'Solution is locked. Ask your mentor to open it for you on this task.',
      });
    }
    audit(request.user.id, 'solution.view', found.task.id);
    return { solution: solutionFor(found.task), penalised: !roleAtLeast(request.user.role, 'mentor') };
  });

  app.get('/api/progress', async (request, reply) => {
    if (!request.user) return reply.code(401).send({ error: 'Not authenticated' });
    return progressFor(request.user.id);
  });
}

function safeJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
