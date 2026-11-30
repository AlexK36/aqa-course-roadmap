import { cn } from '../../lib/cn';
import type { RunResult } from '../../types/api';
import styles from './ModulePage.module.scss';

const LEVELS: Record<string, [keyof typeof BADGE, string]> = {
  done: ['badgeOk', 'Задача решена'],
  style: ['badgeWarn', 'Логика верна, есть замечания по стилю'],
  tests: ['badgeErr', 'Тесты не проходят'],
  'quality-gate': ['badgeWarn', 'Тесты ничего не проверяют'],
  compile: ['badgeErr', 'Ошибка компиляции'],
  run: ['badgeErr', 'Ошибка выполнения'],
  'test-compile': ['badgeErr', 'Не найдено ожидаемое API'],
};

const BADGE = {
  badgeOk: styles.badgeOk,
  badgeWarn: styles.badgeWarn,
  badgeErr: styles.badgeErr,
  badgeInfo: styles.badgeInfo,
};

type Props = {
  result: RunResult | null;
  pending: boolean;
};

export function RunOutput({ result, pending }: Props) {
  if (pending) return <div className={styles.empty}>Компиляция и прогон тестов…</div>;
  if (!result) return null;

  const [badge, label] = LEVELS[result.level] ?? ['badgeInfo', result.verdict || 'Результат'];

  return (
    <div className={styles.output}>
      <div className={styles.outHead}>
        <span className={cn(styles.badge, BADGE[badge])}>{label}</span>
        <span className={styles.muted}>{result.score}%</span>
      </div>
      {result.summary ? (
        <div className={styles.muted}>
          Тестов: {result.summary.found}, прошло: {result.summary.successful}, упало: {result.summary.failed}
        </div>
      ) : null}
      {result.error ? <pre className={cn(styles.out, styles.outErr)}>{result.error}</pre> : null}
      {result.compilerOutput ? (
        <pre className={cn(styles.out, styles.outErr)}>{result.compilerOutput}</pre>
      ) : null}
      {result.findings.length > 0 ? (
        <div className={styles.findings}>
          {result.findings.map((finding) => (
            <div className={styles.finding} key={`${finding.rule}-${finding.file}`}>
              <code>{finding.rule}</code> · {finding.file}
              <br />
              {finding.message}
            </div>
          ))}
        </div>
      ) : null}
      {result.qualityGate ? (
        <div className={styles.findings}>
          <div className={styles.finding}>
            <strong>Контроль качества тестов: </strong>
            {result.qualityGate.detected
              ? 'ваши тесты падают на сломанной реализации — это правильно.'
              : 'ваши тесты проходят даже на сломанной реализации. Добавьте проверки, которые ловят ошибку.'}
          </div>
        </div>
      ) : null}
      {result.tests.length > 0 ? (
        <div className={styles.testList}>
          {result.tests.map((test) => (
            <div
              className={cn(styles.testRow, test.status === 'passed' ? styles.passed : styles.failed)}
              key={test.name}
            >
              <span className={styles.mark}>{test.status === 'passed' ? '✔' : test.status === 'failed' ? '✘' : '↷'}</span>
              <span>
                {test.name}
                {test.detail ? ` — ${test.detail}` : ''}
              </span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
