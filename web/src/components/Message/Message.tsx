import type { ReactNode } from 'react';
import { cn } from '../../lib/cn';
import styles from './Message.module.scss';

type Props = {
  children: ReactNode;
  variant?: 'err' | 'ok' | 'note';
};

export function Message({ children, variant = 'note' }: Props) {
  return <div className={cn(styles.msg, styles[variant])}>{children}</div>;
}
