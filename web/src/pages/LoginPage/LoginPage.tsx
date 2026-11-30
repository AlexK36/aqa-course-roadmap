import { type FormEvent, useState } from 'react';
import { Button, ButtonRow } from '../../components/Button/Button';
import { Message } from '../../components/Message/Message';
import { apiErrorMessage } from '../../lib/apiError';
import { useLoginMutation } from '../../store/api';
import styles from './LoginPage.module.scss';

export function LoginPage() {
  const [login, { isLoading }] = useLoginMutation();
  const [error, setError] = useState('');

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const username = String(form.get('username') ?? '').trim();
    const password = String(form.get('password') ?? '');
    setError('');
    try {
      await login({ username, password }).unwrap();
    } catch (err) {
      setError(apiErrorMessage(err, 'Не удалось войти'));
    }
  }

  return (
    <div className={styles.wrap}>
      <form className={styles.card} onSubmit={onSubmit}>
        <h1 className={styles.title}>AQA Course</h1>
        <p className={styles.lead}>Роадмап автотестирования: 25 модулей, исполняемые задачи, прогресс.</p>
        <label className={styles.label} htmlFor="username">Логин</label>
        <input
          className={styles.input}
          id="username"
          name="username"
          type="text"
          autoComplete="username"
          required
          autoFocus
        />
        <label className={styles.label} htmlFor="password">Пароль</label>
        <input
          className={styles.input}
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
        <ButtonRow>
          <Button variant="primary" type="submit" className={styles.submit} disabled={isLoading}>
            Войти
          </Button>
        </ButtonRow>
        {error ? <Message variant="err">{error}</Message> : null}
      </form>
    </div>
  );
}
