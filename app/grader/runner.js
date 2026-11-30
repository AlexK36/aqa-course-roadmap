import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config, jdkHome, junitJar, resolveLibs } from '../config.js';

/**
 * Static rules run before compilation. They are deliberately shallow: they catch
 * habits the course explicitly forbids, not general code smells. Each rule returns
 * findings the UI shows next to the compiler output.
 */
const STATIC_RULES = [
  {
    id: 'no-system-out',
    message: 'Do not print with System.out/System.err - use assertions or a logger instead.',
    test: (source) => /System\s*\.\s*(out|err)\s*\./.test(source),
  },
  {
    id: 'no-thread-sleep',
    message: 'Thread.sleep is a flaky-wait antipattern - use an explicit wait or Awaitility.',
    test: (source) => /Thread\s*\.\s*sleep\s*\(/.test(source),
  },
  {
    id: 'no-print-stack-trace',
    message: 'Do not swallow exceptions with printStackTrace() - assert or rethrow.',
    test: (source) => /\.printStackTrace\s*\(/.test(source),
  },
  {
    id: 'no-empty-catch',
    message: 'Empty catch blocks hide failures. Handle the exception or let the test fail.',
    test: (source) => /catch\s*\([^)]*\)\s*\{\s*\}/.test(source),
  },
  {
    id: 'no-wildcard-import',
    message: 'Wildcard imports hurt readability in test code - import explicitly.',
    test: (source) => /^\s*import\s+[\w.]+\*\s*;/m.test(source),
  },
  {
    id: 'naming-test-methods',
    message: 'Test methods should read as behaviour: use lowerCamelCase names without "test" prefix.',
    test: (source) => /@Test[\s\S]{0,200}?void\s+test[A-Z_]/.test(source),
  },
];

export function checkStaticRules(files) {
  const findings = [];
  for (const file of files) {
    for (const rule of STATIC_RULES) {
      if (rule.test(file.content)) {
        findings.push({ rule: rule.id, file: file.name, message: rule.message });
      }
    }
  }
  return findings;
}

function safeRunId() {
  return crypto.randomBytes(8).toString('hex');
}

function killTree(child) {
  try {
    child.kill('SIGKILL');
  } catch {
    /* already gone */
  }
}

function execute(command, args, { cwd, timeoutMs, env }) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(command, args, {
      cwd,
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;

    const hardStop = setTimeout(() => {
      timedOut = true;
      killTree(child);
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      if (stdout.length < 400_000) stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk) => {
      if (stderr.length < 400_000) stderr += chunk.toString('utf8');
    });

    const finish = (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(hardStop);
      resolve({
        code: code ?? -1,
        signal,
        stdout,
        stderr,
        timedOut,
        ms: Date.now() - started,
      });
    };

    child.on('close', finish);
    child.on('error', (error) => {
      stderr += `\n[spawn error] ${error.message}`;
      finish(-1, null);
    });
  });
}

export function validateSubmission(files) {
  if (!Array.isArray(files) || files.length === 0) {
    return 'No files submitted.';
  }
  if (files.length > config.limits.maxFiles) {
    return `Too many files: ${files.length} (limit ${config.limits.maxFiles}).`;
  }
  let total = 0;
  for (const file of files) {
    if (typeof file?.name !== 'string' || typeof file?.content !== 'string') {
      return 'Each file needs a "name" and "content" string.';
    }
    if (!/^[A-Za-z_][\w$]*\.java$/.test(file.name)) {
      return `File name "${file.name}" must be a simple Java class file such as LoginTest.java.`;
    }
    if (!file.content.trim()) return `File ${file.name} is empty.`;
    const bytes = Buffer.byteLength(file.content, 'utf8');
    if (bytes > config.limits.maxFileBytes) {
      return `File ${file.name} is ${bytes} bytes (limit ${config.limits.maxFileBytes}).`;
    }
    total += bytes;
  }
  if (total > config.limits.maxTotalBytes) {
    return `Submission is ${total} bytes (limit ${config.limits.maxTotalBytes}).`;
  }
  const names = new Set();
  for (const file of files) {
    if (names.has(file.name)) return `Duplicate file ${file.name}.`;
    names.add(file.name);
  }
  return null;
}

/**
 * Compile + run one submission against a task's hidden tests.
 * Layout per run: <runs>/<id>/{src,out,tst,logs}. Everything except a short log is
 * deleted afterwards; the JVM never sees the repository root as its CWD.
 *
 * `mutation` turns on a quality gate for tasks where the student writes tests:
 * the same tests are re-run against a deliberately broken implementation. Tests
 * that still pass on broken code assert nothing, so the task is not credited.
 */
export async function runSubmission({
  files,
  hiddenTests,
  extraClasspath = [],
  expectedClasses = [],
  mutation = null,
  libs = [],
}) {
  const java = jdkHome();
  const jar = junitJar();
  if (!java) return { ok: false, verdict: 'infra', error: 'JDK not found. Run: npm run bootstrap' };
  if (!jar) return { ok: false, verdict: 'infra', error: 'JUnit console jar not found. Run: npm run bootstrap' };

  const invalid = validateSubmission(files);
  if (invalid) return { ok: false, verdict: 'invalid', error: invalid };

  // A task may need extra jars (JDBC driver, Jackson). A missing jar is an
  // infrastructure problem, not a student error.
  const { jars, missing } = resolveLibs(libs);
  if (missing.length > 0) {
    return {
      ok: false,
      verdict: 'infra',
      error: `Отсутствуют библиотеки: ${missing.join(', ')}. Запустите: npm run bootstrap`,
    };
  }
  const libraries = [...jars, ...extraClasspath];

  const findings = checkStaticRules(files);
  const runId = safeRunId();
  const runDir = path.join(config.runsDir, runId);
  const srcDir = path.join(runDir, 'src');
  const outDir = path.join(runDir, 'out');
  const testDir = path.join(runDir, 'tst');

  await fs.mkdir(srcDir, { recursive: true });
  await fs.mkdir(outDir, { recursive: true });
  await fs.mkdir(testDir, { recursive: true });

  const javac = path.join(java, 'bin', 'javac');
  const javaBin = path.join(java, 'bin', 'java');
  const classpathOut = path.join(runDir, 'out');

  try {
    for (const file of files) {
      await fs.writeFile(path.join(srcDir, file.name), file.content, 'utf8');
    }

    // 1. Compile the student's own classes.
    // JUnit is on the classpath because several modules ask the student to write
    // tests, not just production code.
    const userClasses = files.map((f) => path.join(srcDir, f.name));
    const compile = await execute(
      javac,
      ['-encoding', 'UTF-8', '-cp', [classpathOut, jar, ...libraries].join(path.delimiter), '-d', classpathOut, ...userClasses],
      { cwd: runDir, timeoutMs: config.limits.compileMs },
    );

    if (compile.timedOut) {
      return { ok: false, verdict: 'timeout', stage: 'compile', findings, error: 'Compilation timed out.' };
    }
    if (compile.code !== 0) {
      return {
        ok: false,
        verdict: 'compile-error',
        stage: 'compile',
        findings,
        error: 'Compilation failed.',
        compilerOutput: cleanCompilerOutput(compile.stdout + compile.stderr, runDir),
      };
    }

    const missing = expectedClasses.filter(
      (cls) => !fsSync.existsSync(path.join(classpathOut, `${cls.replaceAll('.', path.sep)}.class`)),
    );
    if (missing.length > 0) {
      return {
        ok: false,
        verdict: 'compile-error',
        stage: 'compile',
        findings,
        error: `Expected class ${missing.join(', ')} was not produced. Check the class name matches the file name.`,
      };
    }

    // 2. Compile the hidden tests against the student's classes.
    // The file keeps its own name (javac requires a public class to match its file)
    // but lives in a separate source tree so it cannot be overwritten by a submission.
    const testSources = [];
    for (const test of hiddenTests) {
      const fileName = test.filename ?? test.name ?? 'HiddenTest.java';
      const file = path.join(runDir, 'hidden-src', fileName);
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, test.content, 'utf8');
      testSources.push(file);
    }

    const testCompile = await execute(
      javac,
      ['-encoding', 'UTF-8', '-cp', [classpathOut, jar, ...libraries].join(path.delimiter), '-d', testDir, ...testSources],
      { cwd: runDir, timeoutMs: config.limits.compileMs },
    );

    if (testCompile.timedOut) {
      return { ok: false, verdict: 'timeout', stage: 'test-compile', findings, error: 'Test compilation timed out.' };
    }
    if (testCompile.code !== 0) {
      return {
        ok: false,
        verdict: 'api-mismatch',
        stage: 'test-compile',
        findings,
        error: 'Your code does not expose the API the tests expect.',
        compilerOutput: cleanCompilerOutput(testCompile.stdout + testCompile.stderr, runDir),
      };
    }

    // 3. Run with a hard timeout and a capped heap.
    const runCp = [classpathOut, testDir, jar, ...libraries].join(path.delimiter);
    const result = await execute(
      javaBin,
      [
        `-Xmx${config.limits.heapMb}m`,
        '-XX:+UseSerialGC',
        '-Dfile.encoding=UTF-8',
        '-Djava.awt.headless=true',
        '-jar',
        jar,
        'execute',
        '--class-path',
        runCp,
        '--scan-class-path',
        '--details=tree',
        '--disable-ansi-colors',
        '--disable-banner',
      ],
      { cwd: runDir, timeoutMs: config.limits.runMs },
    );

    if (result.timedOut) {
      return { ok: false, verdict: 'timeout', stage: 'run', findings, error: 'Tests exceeded the time limit.' };
    }

    const summary = parseJUnitSummary(result.stdout);
    const passed = result.code === 0 && summary.failed === 0 && summary.successful > 0 && summary.found > 0;

    // 4. Optional quality gate: the student's tests must fail on a broken build.
    let mutationResult = null;
    if (passed && mutation && Array.isArray(mutation.files) && mutation.files.length > 0) {
      mutationResult = await runMutationCheck({
        studentFiles: files,
        hiddenTests,
        mutation,
        javaBin,
        javac,
        jar,
        extraClasspath: libraries,
        runDir,
      });
    }

    const mutationOk = mutationResult === null || mutationResult.detected === true;
    const finalOk = passed && mutationOk;

    return {
      ok: finalOk,
      verdict: finalOk ? 'passed' : mutationOk ? 'failed' : 'weak-tests',
      stage: 'run',
      findings,
      summary,
      tests: parseJUnitTree(result.stdout).slice(0, 40),
      mutation: mutationResult,
      rawOutput: trimOutput(result.stdout, 12_000),
      ms: result.ms,
    };
  } finally {
    await fs.rm(runDir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Re-run the student's own test classes against a mutated copy of the production
 * classes. If the whole suite still passes, the tests do not constrain behaviour.
 */
async function runMutationCheck({ studentFiles, hiddenTests, mutation, javaBin, javac, jar, extraClasspath, runDir }) {
  const mutRoot = path.join(runDir, 'mut');
  const srcDir = path.join(mutRoot, 'src');
  const outDir = path.join(mutRoot, 'out');
  await fs.mkdir(srcDir, { recursive: true });
  await fs.mkdir(outDir, { recursive: true });

  const replaced = new Map(mutation.files.map((file) => [file.name, file.content]));
  for (const file of studentFiles) {
    const content = replaced.get(file.name) ?? file.content;
    await fs.writeFile(path.join(srcDir, file.name), content, 'utf8');
  }

  const cp = [outDir, jar, ...extraClasspath].join(path.delimiter);
  const compile = await execute(
    javac,
    ['-encoding', 'UTF-8', '-cp', cp, '-d', outDir, ...studentFiles.map((f) => path.join(srcDir, f.name))],
    { cwd: mutRoot, timeoutMs: config.limits.compileMs },
  );
  if (compile.code !== 0) {
    return { detected: false, note: 'mutant did not compile', detail: cleanCompilerOutput(compile.stderr, runDir) };
  }

  const run = await execute(
    javaBin,
    ['-Xmx' + config.limits.heapMb + 'm', '-XX:+UseSerialGC', '-Dfile.encoding=UTF-8', '-jar', jar,
      'execute', '--class-path', cp, '--scan-class-path', '--details=tree', '--disable-ansi-colors', '--disable-banner'],
    { cwd: mutRoot, timeoutMs: config.limits.runMs },
  );

  const summary = parseJUnitSummary(run.stdout);
  const detected = run.code !== 0 || summary.failed > 0;
  return {
    detected,
    label: mutation.label ?? 'mutant',
    description: mutation.description ?? '',
    failedOnMutant: summary.failed,
    totalTests: summary.found,
  };
}

function trimOutput(text, limit) {
  const clean = text.replace(/\u001b\[[0-9;]*m/g, '');
  return clean.length <= limit ? clean : `${clean.slice(0, limit)}\n... output truncated ...`;
}

/** Strip absolute run directory prefixes so students never see host paths. */
function cleanCompilerOutput(text, runDir) {
  const clean = trimOutput(text, 8000);
  return clean.split(runDir + path.sep).join('').split(runDir).join('');
}

export function parseJUnitSummary(output) {
  const text = output.replace(/\u001b\[[0-9;]*m/g, '');
  const num = (label) => {
    const match = text.match(new RegExp(`\\[\\s*(\\d+)\\s+${label}\\s*\\]`));
    return match ? Number(match[1]) : 0;
  };
  return {
    found: num('tests found'),
    successful: num('tests successful'),
    failed: num('tests failed'),
    aborted: num('tests aborted'),
    skipped: num('tests skipped'),
  };
}

/**
 * Turn the JUnit tree output into per-test rows.
 *
 * Real format from `--details=tree`:
 *   ├─ CalcTest ✔
 *   │  ├─ adds() ✔
 *   │  └─ fails() ✘ expected: <5> but was: <4>
 * The status glyph sits at the END of the line, and only method rows contain "()".
 */
export function parseJUnitTree(output) {
  const text = output.replace(/\u001b\[[0-9;]*m/g, '');
  const rows = [];
  let currentClass = null;

  for (const rawLine of text.split('\n')) {
    const line = rawLine.trimEnd();
    if (!line.trim()) continue;
    // Stop at the trailing summary sections; they repeat failures in detail.
    if (/^(Failures|Test run finished|Thanks for using)/.test(line.trim())) break;

    const status = line.includes('✔') ? 'passed' : line.includes('✘') ? 'failed' : line.includes('↷') ? 'skipped' : null;
    const cleaned = line
      .replace(/[├└│─]+/g, ' ')
      .replace(/[✔✘↷]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleaned) continue;

    if (!status) {
      // A container row without a glyph is either a suite name or a class name.
      const className = cleaned.match(/([A-Za-z_][\w]*Test)\b/);
      if (className) currentClass = className[1];
      continue;
    }

    if (cleaned.includes('(') && cleaned.includes(')')) {
      // Split on the status glyph position: everything before it is the test name,
      // everything after it is the assertion message on failure.
      const glyphIndex = line.search(/[✔✘↷]/);
      const beforeGlyph = line
        .slice(0, glyphIndex >= 0 ? glyphIndex : line.length)
        .replace(/[├└│─]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const afterGlyph = glyphIndex >= 0 ? line.slice(glyphIndex + 1).trim() : '';
      rows.push({
        name: beforeGlyph || cleaned,
        status,
        class: currentClass,
        detail: status === 'failed' && afterGlyph ? afterGlyph : null,
      });
    } else {
      const className = cleaned.match(/([A-Za-z_][\w]*Test)\b/);
      if (className) currentClass = className[1];
    }
  }
  return rows;
}
