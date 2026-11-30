import { useEffect } from 'react';
import { useAppDispatch, useAppSelector } from '../../store/hooks';
import { hideToast } from '../../store/uiSlice';
import { cn } from '../../lib/cn';
import styles from './Toast.module.scss';

export function Toast() {
  const dispatch = useAppDispatch();
  const { message, kind, visible } = useAppSelector((state) => state.ui);

  useEffect(() => {
    if (!visible) return;
    const timer = window.setTimeout(() => dispatch(hideToast()), 4200);
    return () => window.clearTimeout(timer);
  }, [visible, message, kind, dispatch]);

  if (!visible) return null;

  return (
    <div className={cn(styles.toast, kind === 'err' && styles.err, kind === 'ok' && styles.ok)} role="status">
      {message}
    </div>
  );
}
