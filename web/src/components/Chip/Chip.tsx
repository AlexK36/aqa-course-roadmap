import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';
import styles from './Chip.module.scss';

type Props = {
  children: ReactNode;
  variant?: 'default' | 'ok' | 'warn';
};

export function Chip({ children, variant = 'default' }: Props) {
  return (
    <span className={cn(styles.chip, variant === 'ok' && styles.ok, variant === 'warn' && styles.warn)}>
      {children}
    </span>
  );
}
