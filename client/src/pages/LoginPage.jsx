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
  const { isAuthenticated, login, loading, error, allowDevBypass } = useAuth();
  const { theme, toggleTheme } = useTheme();

  if (isAuthenticated) {
    return <Navigate to={consumePostLoginRedirect()} replace />;
  }

  const appTitle = import.meta.env.VITE_APP_TITLE || 'DY Planner';
  const appVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0';

  return (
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
  );
}
