import { useEffect, useState } from 'react';
import { apiFetch, getStoredToken, setStoredToken, setUnauthorizedHandler } from './api/client';
import Layout from './components/Layout';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import JamaahPage from './pages/JamaahPage';
import KelompokPage from './pages/KelompokPage';
import DesaPage from './pages/DesaPage';
import DaerahPage from './pages/DaerahPage';
import DapuanPage from './pages/DapuanPage';
import UsersPage from './pages/UsersPage';

export default function App() {
  const [user, setUser] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [activePage, setActivePage] = useState('dashboard');

  const handleLogout = () => {
    setStoredToken(null);
    setUser(null);
    setActivePage('dashboard');
  };

  useEffect(() => {
    setUnauthorizedHandler(handleLogout);

    const token = getStoredToken();
    if (!token) {
      setCheckingAuth(false);
      return;
    }

    apiFetch('/api/auth/me')
      .then((res) => {
        setUser(res.user);
      })
      .catch(() => {
        setStoredToken(null);
        setUser(null);
      })
      .finally(() => {
        setCheckingAuth(false);
      });
  }, []);

  if (checkingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-100 text-sm text-slate-500">
        Memuat aplikasi...
      </div>
    );
  }

  if (!user) {
    return (
      <LoginPage
        onLoginSuccess={(token, loggedUser) => {
          setStoredToken(token);
          setUser(loggedUser);
          setActivePage('dashboard');
        }}
      />
    );
  }

  const renderPage = () => {
    switch (activePage) {
      case 'dashboard':
        return <DashboardPage />;
      case 'master-jamaah':
        return <JamaahPage />;
      case 'master-kelompok':
        return <KelompokPage />;
      case 'master-desa':
        return <DesaPage />;
      case 'master-daerah':
        return <DaerahPage />;
      case 'master-dapuan':
        return <DapuanPage />;
      case 'users':
        return <UsersPage currentUser={user} onUserUpdated={setUser} />;
      default:
        return <DashboardPage />;
    }
  };

  return (
    <Layout activePage={activePage} onNavigate={setActivePage} user={user} onLogout={handleLogout}>
      {renderPage()}
    </Layout>
  );
}
