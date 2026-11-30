import { useState } from 'react';
import { Chip } from '../../components/Chip/Chip';
import { cn } from '../../lib/cn';
import type { PublicTask } from '../../types/api';
import { PracticeTask } from './PracticeTask';
import { QuestionTask } from './QuestionTask';
import styles from './ModulePage.module.scss';

const KIND_LABEL: Record<PublicTask['kind'], string> = {
  question: 'вопрос',
  small: 'практика',
  big: 'большая',
};

type Props = {
  task: PublicTask;
};

export function TaskCard({ task }: Props) {
  const [open, setOpen] = useState(false);
  const scoreClass = task.status.done
    ? styles.scoreOk
    : task.status.score > 0
      ? styles.scorePartial
      : '';

  return (
    <div className={styles.task}>
      <button type="button" className={styles.taskHead} onClick={() => setOpen((value) => !value)}>
        <span className={cn(styles.kind, task.kind === 'small' && styles.small, task.kind === 'big' && styles.big)}>
          {KIND_LABEL[task.kind]}
        </span>
        <span className={styles.taskTitle}>{task.title}</span>
        {task.status.revealed ? <Chip variant="warn">с подсказкой</Chip> : null}
        {task.status.score > 0 ? (
          <span className={cn(styles.score, scoreClass)}>{task.status.score}%</span>
        ) : null}
      </button>
      {open ? (
        <div className={styles.taskBody}>
          {task.kind === 'question' ? <QuestionTask task={task} /> : <PracticeTask task={task} />}
        </div>
      ) : null}
    </div>
  );
}
