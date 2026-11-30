import { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { Chip } from '../../components/Chip/Chip';
import { Message } from '../../components/Message/Message';
import { apiErrorMessage } from '../../lib/apiError';
import { renderMarkdown } from '../../lib/markdown';
import { useGetModuleQuery } from '../../store/api';
import { TaskCard } from './TaskCard';
import styles from './ModulePage.module.scss';

export function ModulePage() {
  const { moduleId = '' } = useParams();
  const { data, isFetching, error } = useGetModuleQuery(moduleId, { skip: !moduleId });
  const module = data?.module;

  useEffect(() => {
    if (!module) return;
    document.title = `${module.order}. ${module.title} — AQA Course`;
  }, [module]);

  if (error) return <Message variant="err">{apiErrorMessage(error)}</Message>;
  if (isFetching && !module) return <div className={styles.empty}>Загрузка модуля…</div>;
  if (!module) return <div className={styles.empty}>Пока нет опубликованных модулей.</div>;

  return (
    <>
      <h1 className={styles.pageTitle}>
        {module.order}. {module.title}
      </h1>
      <div className={styles.metaRow}>
        <Chip>{module.block}</Chip>
        {module.weekLabel ? <Chip>{module.weekLabel}</Chip> : null}
        {module.hours ? <Chip>~{module.hours} ч</Chip> : null}
        {module.gradeTarget ? <Chip>{module.gradeTarget}</Chip> : null}
        <Chip variant={module.percent >= 100 ? 'ok' : 'warn'}>{module.percent}% пройдено</Chip>
      </div>
      {module.goal ? (
        <div className={styles.card}>
          <h3 className={styles.cardTitle}>Цель модуля</h3>
          <p className={styles.goal}>{module.goal}</p>
        </div>
      ) : null}
      <div className={`${styles.card} ${styles.theory}`}>
        {renderMarkdown(module.theory || '_Теория ещё не написана._')}
      </div>
      <h3 className={styles.tasksTitle}>Задания модуля</h3>
      {module.tasks.map((task) => (
        <TaskCard key={task.id} task={task} />
      ))}
    </>
  );
}
