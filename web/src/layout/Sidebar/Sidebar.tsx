import { NavLink } from 'react-router-dom';
import { ProgressBar } from '../../components/ProgressBar/ProgressBar';
import { useGetRoadmapQuery } from '../../store/api';
import { cn } from '../../lib/cn';
import styles from './Sidebar.module.scss';

export function Sidebar() {
  const { data } = useGetRoadmapQuery();
  if (!data) return <aside className={styles.sidebar} />;

  const byBlock = new Map<string, typeof data.modules>();
  for (const module of data.modules) {
    const list = byBlock.get(module.block) ?? [];
    list.push(module);
    byBlock.set(module.block, list);
  }
  const blockPercent = new Map(data.blocks.map((block) => [block.block, block.percent]));

  return (
    <aside className={styles.sidebar}>
      <h2 className={styles.title}>Прогресс курса</h2>
      <ProgressBar percent={data.overall.percent} earned={data.overall.earned} total={data.overall.total} />
      {[...byBlock.entries()].map(([block, items]) => (
        <div key={block}>
          <div className={styles.blockHead}>
            {block} · {blockPercent.get(block) ?? 0}%
          </div>
          {items.map((module) => {
            const ready = Boolean(module.contentReady);
            const className = cn(styles.link, !ready && styles.locked);
            const mark = module.percent >= 100
              ? <span className={styles.dot} title="Модуль закрыт" />
              : <span className={styles.pct}>{module.percent}%</span>;
            if (!ready) {
              return (
                <button key={module.id} type="button" className={className} disabled title="Ещё не опубликован">
                  <span className={styles.num}>{module.order}</span>
                  <span className={styles.modTitle}>{module.title}</span>
                  {mark}
                </button>
              );
            }
            return (
              <NavLink
                key={module.id}
                to={`/modules/${module.id}`}
                className={({ isActive }) => cn(className, isActive && styles.active)}
              >
                <span className={styles.num}>{module.order}</span>
                <span className={styles.modTitle}>{module.title}</span>
                {mark}
              </NavLink>
            );
          })}
        </div>
      ))}
    </aside>
  );
}
