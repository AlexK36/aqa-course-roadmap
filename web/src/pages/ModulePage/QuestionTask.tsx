import { useState } from 'react';
import { Button, ButtonRow } from '../../components/Button/Button';
import { Message } from '../../components/Message/Message';
import { apiErrorMessage } from '../../lib/apiError';
import { cn } from '../../lib/cn';
import { useAnswerQuestionMutation } from '../../store/api';
import { useToast } from '../../store/hooks';
import type { AnswerResult, QuestionTask as QuestionTaskType } from '../../types/api';
import styles from './ModulePage.module.scss';

type Props = {
  task: QuestionTaskType;
};

export function QuestionTask({ task }: Props) {
  const toast = useToast();
  const [answer, { isLoading }] = useAnswerQuestionMutation();
  const [selected, setSelected] = useState<number[]>([]);
  const [result, setResult] = useState<AnswerResult | null>(null);
  const correct = new Set(result?.detail?.correctIndexes ?? []);

  function toggle(index: number) {
    if (result) return;
    setSelected((current) => {
      if (task.multiple) {
        return current.includes(index) ? current.filter((item) => item !== index) : [...current, index];
      }
      return [index];
    });
  }

  async function submit() {
    if (selected.length === 0) {
      toast('Выберите хотя бы один вариант', 'err');
      return;
    }
    try {
      const data = await answer({ taskId: task.id, selected }).unwrap();
      setResult(data);
    } catch (error) {
      toast(apiErrorMessage(error), 'err');
    }
  }

  return (
    <>
      <p className={styles.prompt}>{task.prompt}</p>
      {task.multiple ? <p className={styles.hint}>Можно выбрать несколько вариантов</p> : null}
      <div className={styles.options}>
        {task.options.map((option) => {
          const checked = selected.includes(option.index);
          const mark = result
            ? correct.has(option.index) ? styles.right : checked ? styles.wrong : ''
            : checked ? styles.sel : '';
          return (
            <label key={option.index} className={cn(styles.option, mark)}>
              <input
                type={task.multiple ? 'checkbox' : 'radio'}
                name={`opt-${task.id}`}
                checked={checked}
                disabled={Boolean(result)}
                onChange={() => toggle(option.index)}
              />
              <span>{option.text}</span>
            </label>
          );
        })}
      </div>
      <ButtonRow>
        <Button variant="primary" onClick={submit} disabled={isLoading || Boolean(result)}>
          Ответить
        </Button>
        {result ? (
          <span className={cn(styles.score, result.correct ? styles.scoreOk : styles.scorePartial)}>
            {result.correct ? 'Верно, 100%' : `${result.score}%`}
          </span>
        ) : null}
      </ButtonRow>
      {result?.explanation ? (
        <Message>
          <strong>Разбор. </strong>
          {result.explanation}
        </Message>
      ) : null}
    </>
  );
}
