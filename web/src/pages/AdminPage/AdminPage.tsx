import { type FormEvent, useEffect, useState } from 'react';
import { Button, ButtonRow } from '../../components/Button/Button';
import { Chip } from '../../components/Chip/Chip';
import { Message } from '../../components/Message/Message';
import { apiErrorMessage } from '../../lib/apiError';
import {
  useCreateUserMutation,
  useGetAdminContentQuery,
  useGetAdminUsersQuery,
  useGetMeQuery,
  useGetUserProgressQuery,
  useRevealSolutionMutation,
} from '../../store/api';
import { useToast } from '../../store/hooks';
import styles from './AdminPage.module.scss';

export function AdminPage() {
  const toast = useToast();
  const { data: me } = useGetMeQuery();
  const { data: usersData, error: usersError, isFetching } = useGetAdminUsersQuery();
  const { data: content } = useGetAdminContentQuery(undefined, {
    skip: me?.user.role !== 'admin',
  });
  const [createUser, { isLoading: creating }] = useCreateUserMutation();
  const [openUserId, setOpenUserId] = useState<number | null>(null);
  const [openUsername, setOpenUsername] = useState('');
  const isAdmin = me?.user.role === 'admin';

  useEffect(() => {
    document.title = 'Админка — AQA Course';
  }, []);

  async function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await createUser({
        username: String(form.get('username') ?? '').trim(),
        displayName: String(form.get('displayName') ?? '').trim(),
        role: String(form.get('role') ?? 'student'),
        password: String(form.get('password') ?? ''),
      }).unwrap();
      toast('Пользователь создан', 'ok');
      event.currentTarget.reset();
    } catch (error) {
      toast(apiErrorMessage(error), 'err');
    }
  }

  if (usersError) return <Message variant="err">{apiErrorMessage(usersError)}</Message>;
  if (isFetching && !usersData) return <div className={styles.empty}>Загрузка…</div>;
  const users = usersData?.users ?? [];

  return (
    <>
      <h1 className={styles.pageTitle}>Админка</h1>
      <div className={styles.metaRow}>
        <Chip>{users.length} пользователей</Chip>
        {content ? (
          <Chip>{content.modules.filter((module) => module.contentReady).length} модулей готово</Chip>
        ) : null}
        {content?.warnings.length ? (
          <Chip variant="warn">{content.warnings.length} предупреждений контента</Chip>
        ) : null}
      </div>
      <div className={styles.card}>
        <h3 className={styles.cardTitle}>Пользователи</h3>
        <table className={styles.grid}>
          <thead>
            <tr>
              <th>Логин</th>
              <th>Роль</th>
              <th>Прогресс</th>
              <th>Последний вход</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {users.map((user) => (
              <tr key={user.id}>
                <td>
                  {user.username}
                  <br />
                  <span className={styles.sub}>{user.display_name}</span>
                </td>
                <td><Chip>{user.role}</Chip></td>
                <td>
                  {user.percent}%
                  <br />
                  <span className={styles.sub}>{user.earned}/{user.total}</span>
                </td>
                <td className={styles.sub}>{user.last_login_at ?? '—'}</td>
                <td>
                  <Button
                    onClick={() => {
                      setOpenUserId(user.id);
                      setOpenUsername(user.username);
                    }}
                  >
                    Открыть
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {isAdmin ? (
          <form className={styles.create} onSubmit={onCreate}>
            <h3 className={styles.formTitle}>Создать пользователя</h3>
            <div className={styles.formGrid}>
              <div>
                <label className={styles.label} htmlFor="new-username">Логин</label>
                <input className={styles.input} id="new-username" name="username" type="text" required />
              </div>
              <div>
                <label className={styles.label} htmlFor="new-display">Имя</label>
                <input className={styles.input} id="new-display" name="displayName" type="text" required />
              </div>
              <div>
                <label className={styles.label} htmlFor="new-role">Роль</label>
                <select className={styles.select} id="new-role" name="role" defaultValue="student">
                  <option value="student">student</option>
                  <option value="mentor">mentor</option>
                  <option value="admin">admin</option>
                </select>
              </div>
              <div>
                <label className={styles.label} htmlFor="new-password">Пароль (мин. 10 символов)</label>
                <input className={styles.input} id="new-password" name="password" type="password" required minLength={10} />
              </div>
            </div>
            <ButtonRow>
              <Button variant="primary" type="submit" disabled={creating}>Создать</Button>
            </ButtonRow>
          </form>
        ) : null}
      </div>
      {openUserId !== null ? <UserDetail userId={openUserId} username={openUsername} /> : null}
    </>
  );
}

function UserDetail({ userId, username }: { userId: number; username: string }) {
  const toast = useToast();
  const { data, error, isFetching } = useGetUserProgressQuery(userId);
  const [reveal] = useRevealSolutionMutation();

  if (error) return <Message variant="err">{apiErrorMessage(error)}</Message>;
  if (isFetching && !data) return <div className={styles.empty}>Загрузка…</div>;
  if (!data) return null;

  const tasks = data.progress.modules.flatMap((module) =>
    module.tasks.map((task) => ({ module, task })),
  );

  async function onReveal(taskId: string) {
    const reason = window.prompt(
      'Причина раскрытия (ученик увидит пометку «с подсказкой»):',
      'Застрял, разбираем вместе',
    );
    if (reason === null) return;
    try {
      await reveal({ userId, taskId, reason }).unwrap();
      toast('Ответ раскрыт этому ученику', 'ok');
    } catch (err) {
      toast(apiErrorMessage(err), 'err');
    }
  }

  return (
    <div className={styles.card}>
      <h3 className={styles.cardTitle}>
        {username} · {data.progress.overall.percent}%
      </h3>
      <p className={styles.muted}>
        {data.progress.overall.earned} из {data.progress.overall.total} баллов
      </p>
      <p className={styles.muted}>Раскрытых заданий: {data.reveals.length}</p>
      <table className={styles.grid}>
        <thead>
          <tr>
            <th>Задание</th>
            <th>Балл</th>
            <th>Статус</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {tasks.map(({ module, task }) => (
            <tr key={task.id}>
              <td>{module.order}. {task.title}</td>
              <td>{task.score}%</td>
              <td>
                {task.revealed ? <Chip variant="warn">с подсказкой</Chip>
                  : task.done ? <Chip variant="ok">закрыто</Chip>
                    : <Chip>—</Chip>}
              </td>
              <td>
                <Button onClick={() => onReveal(task.id)} disabled={task.revealed}>
                  {task.revealed ? 'Уже раскрыто' : 'Показать ответ'}
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {data.reveals.length > 0 ? (
        <>
          <h3 className={styles.formTitle}>Журнал раскрытий</h3>
          <table className={styles.grid}>
            <thead>
              <tr>
                <th>Задание</th>
                <th>Кто</th>
                <th>Когда</th>
                <th>Причина</th>
              </tr>
            </thead>
            <tbody>
              {data.reveals.map((row) => (
                <tr key={`${row.task_id}-${row.created_at}`}>
                  <td>{row.task_id}</td>
                  <td>{row.actor ?? '—'}</td>
                  <td>{row.created_at}</td>
                  <td>{row.reason || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : null}
    </div>
  );
}
