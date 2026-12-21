import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { LoginScreen } from '@don-yeyo/security-kit/login';
import '@don-yeyo/security-kit/login.css';
import { useAuth } from '../config/AuthContext';
import { useTheme } from '../config/ThemeContext';
import { POST_LOGIN_REDIRECT_KEY } from '../components/ProtectedRoute';

function consumePostLoginRedirect() {
  try {
    const raw = sessionStorage.getItem(POST_LOGIN_REDIRECT_KEY);
    if (raw) {
      sessionStorage.removeItem(POST_LOGIN_REDIRECT_KEY);
      if (raw.startsWith('/') && !raw.startsWith('//')) {
        return raw;
      }
    }
  } catch {
    // Ignorar errores de almacenamiento
  }
  return '/';
}

export function LoginPage() {
  const {
    isAuthenticated,
    login,
    loading,
    error,
    allowDevBypass,
    devImpersonationEnabled,
    devUsers,
    impersonateUser
  } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [selectedDevEmail, setSelectedDevEmail] = useState('');

  if (isAuthenticated) {
    return <Navigate to={consumePostLoginRedirect()} replace />;
  }

  const appTitle = import.meta.env.VITE_APP_TITLE || 'DY Planner';
  const appVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0';
  const activeEmail = selectedDevEmail || devUsers[0]?.email || '';

  return (
    <div style={{ position: 'relative' }}>
      <LoginScreen
        title={appTitle}
        subtitle="Portal de Solicitudes, Soporte y Gestión de Proyectos — Don Yeyo S.A."
        logoSrc="/logo.png"
        logoAlt="Don Yeyo S.A."
        theme={theme}
        onToggleTheme={toggleTheme}
        onMicrosoftLogin={login}
        microsoftLabel={allowDevBypass ? 'Ingresar en Modo Desarrollo Local' : undefined}
        loading={loading}
        loadingProvider={loading ? 'microsoft' : null}
        error={error || null}
        version={appVersion}
      />

      {devImpersonationEnabled && devUsers.length > 0 && (
        <div
          data-testid="dev-impersonation-panel"
          style={{
            position: 'fixed',
            bottom: 16,
            right: 16,
            zIndex: 50,
            maxWidth: 340,
            width: 'calc(100vw - 32px)',
            background: 'var(--surface)',
            border: '1px dashed var(--primary)',
            borderRadius: 12,
            padding: 12,
            boxShadow: 'var(--shadow)'
          }}
        >
          <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--primary)', marginBottom: 6 }}>
            Simulación Dev (localhost)
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <select
              className="form-control"
              style={{ flex: 1, minWidth: 170, minHeight: 32, fontSize: '0.78rem' }}
              value={activeEmail}
              onChange={(e) => setSelectedDevEmail(e.target.value)}
              aria-label="Seleccionar usuario para simular"
            >
              {devUsers.map((u) => (
                <option key={u.id} value={u.email}>
                  {u.nombre} ({(u.roles || []).join(', ')})
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={loading || !activeEmail}
              onClick={() => impersonateUser(activeEmail)}
            >
              Simular
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
