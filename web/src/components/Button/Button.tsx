import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '../../lib/cn';
import styles from './Button.module.scss';

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'default' | 'primary';
};

export function Button({ variant = 'default', className, type = 'button', ...props }: Props) {
  return (
    <button
      type={type}
      className={cn(styles.btn, variant === 'primary' && styles.primary, className)}
      {...props}
    />
  );
}

export function ButtonRow({ children }: { children: ReactNode }) {
  return <div className={styles.row}>{children}</div>;
}
