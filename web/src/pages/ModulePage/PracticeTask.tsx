import { lazy, Suspense, useMemo, useState } from 'react';
import { Button, ButtonRow } from '../../components/Button/Button';
import { apiErrorMessage } from '../../lib/apiError';
import { cn } from '../../lib/cn';
import { useLazyGetSolutionQuery, useRunPracticeMutation } from '../../store/api';
import { useToast } from '../../store/hooks';
import type { PracticeTask as PracticeTaskType, RunResult, Solution } from '../../types/api';
import { RunOutput } from './RunOutput';
import styles from './ModulePage.module.scss';

const JavaEditor = lazy(async () => {
  const mod = await import('./JavaEditor');
  return { default: mod.JavaEditor };
});

type Props = {
  task: PracticeTaskType;
};

export function PracticeTask({ task }: Props) {
  const toast = useToast();
  const starters = useMemo(
    () => Object.fromEntries(task.files.map((file) => [file.name, file.content])),
    [task.files],
  );
  const [files, setFiles] = useState<Record<string, string>>(starters);
  const [active, setActive] = useState(task.files[0]?.name ?? '');
  const [run, { isLoading }] = useRunPracticeMutation();
  const [loadSolution, { isFetching: solutionLoading }] = useLazyGetSolutionQuery();
  const [result, setResult] = useState<RunResult | null>(null);
  const [solution, setSolution] = useState<{ payload: Solution; penalised: boolean } | null>(null);

  function update(content: string) {
    setFiles((current) => ({ ...current, [active]: content }));
  }

  async function onRun() {
    try {
      const data = await run({
        taskId: task.id,
        files: task.files.map((file) => ({ name: file.name, content: files[file.name] ?? '' })),
      }).unwrap();
      setResult(data);
    } catch (error) {
      toast(apiErrorMessage(error), 'err');
    }
  }

  async function onSolution() {
    if (solution) {
      setSolution(null);
      return;
    }
    try {
      const data = await loadSolution(task.id).unwrap();
      setSolution({ payload: data.solution, penalised: data.penalised });
    } catch (error) {
      toast(apiErrorMessage(error), 'err');
    }
  }

  const scoreClass = result
    ? result.done ? styles.scoreOk : result.score > 0 ? styles.scorePartial : ''
    : task.status.done ? styles.scoreOk : task.status.score > 0 ? styles.scorePartial : '';
  const scoreText = result
    ? `${result.score}%`
    : task.status.score > 0 ? `${task.status.score}%` : '';

  return (
    <>
      <pre className={styles.statement}>{task.statement}</pre>
      {task.requirements.length > 0 ? (
        <>
          <div className={styles.reqsLabel}>Требования</div>
          <ul className={styles.reqs}>
            {task.requirements.map((req) => (
              <li key={req}>{req}</li>
            ))}
          </ul>
        </>
      ) : null}
      {task.qualityGate ? (
        <div className={styles.findings}>
          <div className={styles.finding}>
            <strong>Контроль качества тестов. </strong>
            {task.qualityGate.description}
          </div>
        </div>
      ) : null}
      <div className={styles.tabs}>
        {task.files.map((file) => (
          <button
            key={file.name}
            type="button"
            className={cn(styles.tab, file.name === active && styles.tabActive)}
            onClick={() => setActive(file.name)}
          >
            {file.name}
          </button>
        ))}
      </div>
      <Suspense fallback={<div className={styles.empty}>Загрузка редактора…</div>}>
        <JavaEditor value={files[active] ?? ''} onChange={update} />
      </Suspense>
      <ButtonRow>
        <Button variant="primary" onClick={onRun} disabled={isLoading}>
          {isLoading ? 'Выполняется…' : 'Запустить'}
        </Button>
        <Button
          onClick={() => {
            setFiles(starters);
            setActive(task.files[0]?.name ?? '');
            toast('Файлы сброшены к исходным');
          }}
        >
          Сбросить файлы
        </Button>
        <Button onClick={onSolution} disabled={solutionLoading}>
          {solution ? 'Скрыть решение' : 'Показать решение'}
        </Button>
        {scoreText ? <span className={cn(styles.score, scoreClass)}>{scoreText}</span> : null}
      </ButtonRow>
      <RunOutput result={result} pending={isLoading} />
      {solution ? (
        <div className={styles.solution}>
          <h4>Эталонное решение</h4>
          {solution.payload.kind === 'question' ? (
            <ul>
              {(solution.payload.correct ?? []).map((item) => (
                <li key={item.index}>{item.text}</li>
              ))}
            </ul>
          ) : (
            (solution.payload.files ?? []).map((file) => (
              <div key={file.name}>
                <div className={styles.fileName}>{file.name}</div>
                <pre>{file.content}</pre>
              </div>
            ))
          )}
          {solution.payload.explanation ? <p className={styles.explain}>{solution.payload.explanation}</p> : null}
          {solution.penalised ? (
            <p className={styles.penalty}>
              Задание помечено «с подсказкой»: при повторном решении вес составит 50%.
            </p>
          ) : null}
        </div>
      ) : null}
    </>
  );
}
