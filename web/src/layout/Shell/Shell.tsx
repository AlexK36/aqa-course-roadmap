import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/Button/Button';
import { Chip } from '../../components/Chip/Chip';
import { api, useLogoutMutation } from '../../store/api';
import { useAppDispatch } from '../../store/hooks';
import type { User } from '../../types/api';
import { Sidebar } from '../Sidebar/Sidebar';
import styles from './Shell.module.scss';

type Props = {
  user: User;
  children: ReactNode;
};

export function Shell({ user, children }: Props) {
  const navigate = useNavigate();
  const dispatch = useAppDispatch();
  const [logout] = useLogoutMutation();
  const isStaff = user.role === 'admin' || user.role === 'mentor';

  return (
    <div className={styles.shell}>
      <Sidebar />
      <main className={styles.main}>
        <div className={styles.topbar}>
          <div className={styles.who}>
            Вы вошли как <b>{user.displayName}</b> <Chip>{user.role}</Chip>
          </div>
          <div className={styles.actions}>
            {isStaff ? (
              <Button onClick={() => navigate('/admin')}>Админка</Button>
            ) : null}
            <Button
              onClick={async () => {
                await logout();
                dispatch(api.util.resetApiState());
              }}
            >
              Выйти
            </Button>
          </div>
        </div>
        {children}
      </main>
    </div>
  );
}
