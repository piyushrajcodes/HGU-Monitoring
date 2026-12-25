import { useEffect, useState } from 'react';
import Dashboard from './pages/Dashboard';
import LoginScreen from './components/LoginScreen';
import api, { clearAccessToken, getAccessToken } from './services/api';
import { errorMessage } from './utils/format';

export default function App() {
  const [user, setUser] = useState(null);
  const [checkingSession, setCheckingSession] = useState(() => Boolean(getAccessToken()));
  const [sessionError, setSessionError] = useState('');

  useEffect(() => {
    let active = true;
    const token = getAccessToken();
    if (!token) return undefined;

    api
      .get('/auth/me')
      .then(({ data }) => {
        if (active) setUser(data.user);
      })
      .catch((error) => {
        if (active) {
          if (error.response?.status === 401) clearAccessToken();
          setSessionError(
            error.response?.status === 401
              ? 'Your session expired. Please sign in again.'
              : `Could not verify your session: ${errorMessage(error)}`,
          );
        }
      })
      .finally(() => {
        if (active) setCheckingSession(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    function expireSession() {
      setUser(null);
      setSessionError('Your session expired. Please sign in again.');
    }
    window.addEventListener('hgu:session-expired', expireSession);
    return () => window.removeEventListener('hgu:session-expired', expireSession);
  }, []);

  if (checkingSession) {
    return (
      <main className="grid min-h-screen place-items-center bg-ink text-sm text-muted">
        Checking portal session…
      </main>
    );
  }

  if (!user) {
    return (
      <LoginScreen
        initialError={sessionError}
        onAuthenticated={(authenticatedUser) => {
          setSessionError('');
          setUser(authenticatedUser);
        }}
      />
    );
  }

  return (
    <Dashboard
      onLogout={() => {
        setUser(null);
        setSessionError('');
      }}
      user={user}
    />
  );
}
