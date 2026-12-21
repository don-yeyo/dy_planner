import { useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Inbox,
  PlusCircle,
  Columns3,
  Layers,
  Target,
  BarChart3,
  Settings,
  FileSearch,
  X
} from 'lucide-react';
import { useAuth } from '../config/AuthContext';
import { useBodyScrollLock } from '../hooks/useBodyScrollLock';

export function Drawer({ isOpen, onClose }) {
  const { user, isSystemsTeam, canViewManagement, isSysadmin } = useAuth();
  useBodyScrollLock(isOpen);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const appTitle = import.meta.env.VITE_APP_TITLE || 'DY Planner';
  const companyName = import.meta.env.VITE_COMPANY_NAME || 'Don Yeyo S.A.';
  const appVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0';

  const sections = [
    {
      title: 'General',
      items: [
        { to: '/', label: 'Dashboard', icon: LayoutDashboard, show: canViewManagement },
        { to: '/portal', label: 'Solicitudes', icon: Inbox, show: true },
        { to: '/nueva-solicitud', label: 'Nueva Solicitud', icon: PlusCircle, show: true }
      ]
    },
    {
      title: 'Soporte y Proyectos',
      items: [
        { to: '/kanban', label: 'Tablero Kanban', icon: Columns3, show: canViewManagement },
        { to: '/backlog', label: 'Backlog y Sprints', icon: Layers, show: canViewManagement },
        { to: '/objetivos', label: 'Objetivos', icon: Target, show: canViewManagement }
      ]
    },
    {
      title: 'Gestión y Reportes',
      items: [
        { to: '/informes', label: 'Informes y Gerencia', icon: BarChart3, show: canViewManagement }
      ]
    },
    {
      title: 'Administración',
      items: [
        { to: '/configuraciones', label: 'Configuraciones', icon: Settings, show: isSysadmin },
        { to: '/auditoria', label: 'Auditoría', icon: FileSearch, show: isSystemsTeam }
      ]
    }
  ];

  return (
    <div
      className="drawer-overlay"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="drawer drawer-panel glass" aria-label="Navegación principal">
        <div className="drawer-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <img src="/logo.png" alt="Don Yeyo" className="header-logo" />
            <div>
              <div style={{ fontWeight: 800, fontSize: '0.95rem' }}>{appTitle}</div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{companyName}</div>
            </div>
          </div>
          <button
            type="button"
            className="mode-toggle"
            onClick={onClose}
            title="Cerrar menú"
            aria-label="Cerrar menú"
            data-testid="drawer-close-btn"
          >
            <X size={20} />
          </button>
        </div>

        <nav className="drawer-nav drawer-nav-list">
          {sections.map((section) => {
            const visibleItems = section.items.filter((i) => i.show);
            if (visibleItems.length === 0) return null;
            return (
              <div key={section.title}>
                <div className="drawer-section-title">{section.title}</div>
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.to === '/'}
                      className={({ isActive }) => `drawer-link ${isActive ? 'active' : ''}`}
                      onClick={onClose}
                    >
                      <Icon size={18} />
                      <span>{item.label}</span>
                    </NavLink>
                  );
                })}
              </div>
            );
          })}
        </nav>

        <div className="drawer-footer" data-testid="drawer-footer">
          <div style={{ fontWeight: 700, color: 'var(--text)' }}>{user?.nombre}</div>
          <div style={{ fontSize: '0.72rem', marginBottom: 4 }}>
            Roles: {(user?.roles || []).join(', ')}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
            <span>{companyName}</span>
            <span className="version-badge">v{appVersion}</span>
          </div>
        </div>
      </aside>
    </div>
  );
}
