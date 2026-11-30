#!/usr/bin/env node
/**
 * Statically validates every Java source in content/ before a student sees it.
 *
 * Each task is compiled as a whole, because its files reference each other
 * (ApiRequest references ApiResponse, tests reference the classes they assert on).
 * Starter and solution sets are compiled independently, then the hidden tests are
 * compiled against the solution - the same topology the grader uses at runtime.
 * Class files go to a throwaway temp dir that is removed afterwards.
 */
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { config, jdkHome, junitJar, resolveLibs } from '../app/config.js';
import { loadContent } from '../app/content.js';

function run(command, args) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (chunk) => { out += chunk; });
    child.stderr.on('data', (chunk) => { out += chunk; });
    child.on('close', (code) => resolve({ code, out }));
    child.on('error', (error) => resolve({ code: -1, out: error.message }));
  });
}

async function main() {
  const java = jdkHome();
  if (!java) {
    console.error('JDK not found. Run: npm run bootstrap');
    process.exit(1);
  }
  const javac = path.join(java, 'bin', 'javac');
  const jar = junitJar();
  if (!jar) {
    console.error('JUnit console jar not found. Run: npm run bootstrap');
    process.exit(1);
  }

  const content = loadContent({ force: true });
  const tmp = await fsp.mkdtemp(path.join(os.tmpdir(), 'aqa-lint-'));

  let compiles = 0;
  let files = 0;
  const failures = [];

  /** Writes a set of sources into its own directory and compiles them together. */
  const compileSet = async (dirName, sources, label, { classpath = jar } = {}) => {
    if (sources.length === 0) return null;
    const srcDir = path.join(tmp, dirName, 'src');
    const outDir = path.join(tmp, dirName, 'out');
    await fsp.mkdir(srcDir, { recursive: true });
    await fsp.mkdir(outDir, { recursive: true });

    const paths = [];
    for (const source of sources) {
      const target = path.join(srcDir, source.name);
      await fsp.writeFile(target, source.content ?? '', 'utf8');
      paths.push(target);
      files += 1;
    }

    const result = await run(javac, [
      '-encoding', 'UTF-8', '-nowarn', '-cp', classpath, '-d', outDir, ...paths,
    ]);
    compiles += 1;

    if (result.code !== 0) {
      const errorLine = result.out
        .split('\n')
        .find((line) => line.includes('error:') && !line.startsWith('Note')) ?? result.out.slice(0, 200);
      failures.push({
        label,
        error: errorLine.trim().replace(tmp + path.sep, ''),
      });
    }
    return outDir;
  };

  try {
    for (const module of content.modules) {
      for (const task of module.tasks) {
        if (task.kind === 'question') continue;

        const extraJars = resolveLibs(task.libs ?? []).jars;
        const cp = [jar, ...extraJars].join(path.delimiter);

        const starters = (task.files ?? []).map((file) => ({ name: file.name, content: file.content }));
        await compileSet(`${task.id}/starter`, starters, `${task.id} · starter files`, { classpath: cp });

        const solutionFiles = new Map(starters.map((file) => [file.name, file]));
        for (const file of task.solution ?? []) solutionFiles.set(file.name, { name: file.name, content: file.content });
        const solution = [...solutionFiles.values()];
        const solutionOut = await compileSet(
          `${task.id}/solution`,
          solution,
          `${task.id} · reference solution`,
          { classpath: cp },
        );

        const hidden = (task.tests ?? []).map((test, index) => ({
          name: test.filename ?? `Hidden${index}Test.java`,
          content: test.content,
        }));
        if (solutionOut) {
          await compileSet(
            `${task.id}/hidden`,
            hidden,
            `${task.id} · hidden tests`,
            { classpath: [solutionOut, cp].join(path.delimiter) },
          );
        }
      }
    }
  } finally {
    await fsp.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }

  console.log(`lint:jdk — ${files} Java sources in ${compiles} compile units across ${content.modules.length} modules`);
  if (failures.length === 0) {
    console.log('  all Java sources compile cleanly');
    return;
  }
  console.error(`\n  ${failures.length} problem(s):`);
  for (const failure of failures) {
    console.error(`    ${failure.label}`);
    console.error(`      ${failure.error}`);
  }
  process.exit(1);
}

main().catch((error) => {
  console.error(`lint:jdk crashed: ${error.stack}`);
  process.exit(1);
});
