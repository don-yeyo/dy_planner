import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../config/AuthContext';
import { Layout } from './Layout';

export const POST_LOGIN_REDIRECT_KEY = 'dy_post_login_redirect';

export function ProtectedRoute({ children, requireSystems = false, requireManagement = false, requiredRoles = [] }) {
  const { isAuthenticated, loading, isSystemsTeam, canViewManagement, hasAnyRole } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div className="card">Verificando sesión corporativa...</div>
      </div>
    );
  }

  if (!isAuthenticated) {
    const target = `${location.pathname}${location.search || ''}`;
    if (target && target !== '/login') {
      try {
        sessionStorage.setItem(POST_LOGIN_REDIRECT_KEY, target);
      } catch {
        // Ignorar errores de almacenamiento en navegadores restringidos
      }
    }
    return <Navigate to="/login" replace />;
  }

  if (requireManagement && !canViewManagement) {
    return (
      <Layout>
        <div className="card">
          <h2>Acceso restringido a Gestión y Sistemas</h2>
          <p>Tu usuario no posee permisos para visualizar los tableros de gestión.</p>
        </div>
      </Layout>
    );
  }

  if (requireSystems && !isSystemsTeam) {
    return (
      <Layout>
        <div className="card">
          <h2>Acceso restringido al equipo de Sistemas</h2>
          <p>Tu usuario no pertenece a los equipos de Sistemas.</p>
        </div>
      </Layout>
    );
  }

  if (requiredRoles.length > 0 && !hasAnyRole(...requiredRoles)) {
    return (
      <Layout>
        <div className="card">
          <h2>Acceso denegado</h2>
          <p>No contás con los permisos requeridos ({requiredRoles.join(', ')}) para acceder a esta sección.</p>
        </div>
      </Layout>
    );
  }

  return <Layout>{children}</Layout>;
}
