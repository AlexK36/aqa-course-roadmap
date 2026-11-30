import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Message } from './components/Message/Message';
import { Toast } from './components/Toast/Toast';
import { Shell } from './layout/Shell/Shell';
import { apiErrorMessage, isUnauthorized } from './lib/apiError';
import { AdminPage } from './pages/AdminPage/AdminPage';
import { LoginPage } from './pages/LoginPage/LoginPage';
import { ModulePage } from './pages/ModulePage/ModulePage';
import { useGetMeQuery, useGetRoadmapQuery } from './store/api';
import styles from './App.module.scss';

export function App() {
  const { data, isLoading, error } = useGetMeQuery();

  if (isLoading) {
    return <div className={styles.boot}>Загрузка…</div>;
  }

  if (error && !isUnauthorized(error)) {
    return <Message variant="err">{apiErrorMessage(error)}</Message>;
  }

  if (!data?.user) {
    return (
      <>
        <LoginPage />
        <Toast />
      </>
    );
  }

  const user = data.user;

  return (
    <BrowserRouter>
      <Shell user={user}>
        <Routes>
          <Route path="/" element={<HomeRedirect />} />
          <Route path="/modules/:moduleId" element={<ModulePage />} />
          {(user.role === 'admin' || user.role === 'mentor') && (
            <Route path="/admin" element={<AdminPage />} />
          )}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Shell>
      <Toast />
    </BrowserRouter>
  );
}

function HomeRedirect() {
  const { data, isFetching } = useGetRoadmapQuery();
  if (isFetching && !data) return <div className={styles.boot}>Загрузка…</div>;
  const first = data?.modules.find((module) => module.contentReady);
  if (!first) return <div className={styles.boot}>Пока нет опубликованных модулей.</div>;
  return <Navigate to={`/modules/${first.id}`} replace />;
}
