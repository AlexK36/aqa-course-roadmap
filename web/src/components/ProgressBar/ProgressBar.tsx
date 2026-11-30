import { cn } from '../../lib/cn';
import styles from './ProgressBar.module.scss';

type Props = {
  percent: number;
  earned?: number;
  total?: number;
};

export function ProgressBar({ percent, earned, total }: Props) {
  return (
    <div className={styles.block}>
      <div className={styles.label}>
        <span>Всего</span>
        <strong className={styles.value}>{percent}%</strong>
      </div>
      <div
        className={cn(styles.bar, percent >= 100 && styles.ok)}
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <span className={styles.fill} style={{ width: `${percent}%` }} />
      </div>
      {earned !== undefined && total !== undefined ? (
        <div className={styles.meta}>
          {earned} из {total} баллов
        </div>
      ) : null}
    </div>
  );
}
