/**
 * Scoring rules live here so that content authors, the API and the UI all agree
 * on what a percentage means. Nothing else in the codebase is allowed to invent
 * a score.
 */

/** A multiple-choice answer earns partial credit for partially correct selections. */
export function scoreQuestion(task, selected) {
  const correctIndexes = task.options
    .map((option, index) => (option.correct ? index : -1))
    .filter((index) => index >= 0);
  const selectedSet = new Set(
    (Array.isArray(selected) ? selected : [selected])
      .map((value) => Number(value))
      .filter((value) => Number.isInteger(value) && value >= 0 && value < task.options.length),
  );

  const hits = correctIndexes.filter((index) => selectedSet.has(index)).length;
  const misses = [...selectedSet].filter((index) => !correctIndexes.includes(index)).length;
  const raw = (hits - misses) / correctIndexes.length;
  const score = Math.max(0, Math.min(100, Math.round(raw * 100)));

  return {
    score,
    verdict: score === 100 ? 'passed' : score > 0 ? 'partial' : 'failed',
    detail: {
      correctIndexes,
      selected: [...selectedSet],
      hits,
      misses,
      explanation: task.explanation ?? '',
    },
  };
}

/**
 * Practice tasks are graded in the three steps a reviewer would use:
 * does it compile, do the visible tests pass, do the hidden tests and the
 * conventions hold. Only the last step reaches 100, which is what "done" means.
 */
export function scorePractice(runResult) {
  if (!runResult) return { score: 0, verdict: 'failed', level: 'none' };

  if (runResult.verdict === 'invalid') {
    return { score: 0, verdict: 'invalid', level: 'input', error: runResult.error };
  }
  if (runResult.verdict === 'infra') {
    return { score: 0, verdict: 'infra', level: 'infra', error: runResult.error };
  }
  if (runResult.verdict === 'compile-error') {
    return { score: 0, verdict: 'compile-error', level: 'compile', error: runResult.error };
  }
  if (runResult.verdict === 'api-mismatch') {
    return { score: 20, verdict: 'api-mismatch', level: 'compile', error: runResult.error };
  }
  if (runResult.verdict === 'timeout') {
    return { score: 15, verdict: 'timeout', level: runResult.stage ?? 'run', error: runResult.error };
  }

  const summary = runResult.summary ?? { found: 0, successful: 0, failed: 0 };
  const total = Math.max(summary.found, 1);
  const ratio = summary.successful / total;
  const findings = runResult.findings ?? [];

  if (runResult.verdict === 'weak-tests') {
    // The suite is green, but it stays green on broken code: it asserts nothing
    // meaningful. Credited as "almost there" so the gap is visible and fixable.
    return { score: 70, verdict: 'weak-tests', level: 'quality-gate', summary, findings, mutation: runResult.mutation };
  }

  if (!runResult.ok) {
    // Partial credit up to 60 keeps "compiles and half works" visible in the sidebar
    // without ever looking like completion.
    const score = Math.min(60, Math.round(ratio * 60));
    return { score, verdict: 'failed', level: 'tests', summary, findings };
  }

  if (findings.length > 0) {
    return { score: 80, verdict: 'style', level: 'style', summary, findings };
  }

  return { score: 100, verdict: 'passed', level: 'done', summary, findings };
}

export function isDone(score) {
  return score >= 100;
}
