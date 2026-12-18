import { Navigate } from 'react-router-dom';
import { useAuth } from '../config/AuthContext';
import { Layout } from './Layout';

export function ProtectedRoute({ children, requireSystems = false, requiredRoles = [] }) {
  const { isAuthenticated, loading, isSystemsTeam, hasAnyRole } = useAuth();

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div className="card">Verificando sesión corporativa...</div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (requireSystems && !isSystemsTeam) {
    return (
      <Layout>
        <div className="card">
          <h2>Acceso restringido al equipo de Sistemas</h2>
          <p>Tu usuario no posee roles operativos de Sistemas asignados.</p>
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
