import { useState, useRef, useEffect } from 'react';
import { Menu, Sun, Moon, LogOut, ShieldCheck, Bell } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../config/AuthContext';
import { useTheme } from '../config/ThemeContext';
import { useDialog } from '../config/DialogContext';
import { subscribeToWebPush } from '../services/pushClient';

function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'DY';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function Header({ onOpenDrawer }) {
  const {
    user,
    logout,
    devImpersonationEnabled,
    devUsers,
    isImpersonating,
    impersonateUser,
    clearImpersonation
  } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const { showAlert } = useDialog();
  const [menuOpen, setMenuOpen] = useState(false);
  const wrapRef = useRef(null);

  const appTitle = import.meta.env.VITE_APP_TITLE || 'DY Planner';
  const appVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0';

  useEffect(() => {
    const onClickOut = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOut);
    return () => document.removeEventListener('mousedown', onClickOut);
  }, []);

  return (
    <header className="app-header glass">
      <div className="header-left">
        <button
          type="button"
          className="icon-btn"
          onClick={onOpenDrawer}
          aria-label="Abrir menú lateral"
          data-testid="drawer-toggle-btn"
        >
          <Menu size={20} />
        </button>
        <Link to="/" className="header-brand">
          <img src="/logo.png" alt="Logo Don Yeyo" className="header-logo" />
          <div className="header-title-wrap">
            <span className="header-title">{appTitle}</span>
            <span className="version-badge" data-testid="header-version">v{appVersion}</span>
          </div>
        </Link>
      </div>

      <div className="header-right">
        <button
          type="button"
          className="icon-btn"
          onClick={toggleTheme}
          aria-label={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
          data-testid="theme-toggle-btn"
          title={isDark ? 'Modo Claro' : 'Modo Oscuro'}
        >
          {isDark ? <Sun size={18} /> : <Moon size={18} />}
        </button>

        {user && (
          <div className="user-menu-wrap" ref={wrapRef}>
            <button
              type="button"
              className="avatar-btn"
              onClick={() => setMenuOpen((o) => !o)}
              aria-label="Menú de usuario"
            >
              <span className="avatar-circle">{getInitials(user.nombre)}</span>
              <span className="avatar-name">{user.nombre}</span>
              {isImpersonating && (
                <span className="badge badge-alta" style={{ fontSize: '0.62rem', padding: '2px 5px' }} data-testid="dev-sim-badge">
                  DEV SIM
                </span>
              )}
            </button>

            {menuOpen && (
              <div className="user-dropdown">
                <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>{user.nombre}</div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: 8 }}>
                  {user.email}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 10 }}>
                  {(user.roles || []).map((rol) => (
                    <span key={rol} className="badge badge-muted">
                      <ShieldCheck size={11} /> {rol}
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ width: '100%', marginBottom: 6 }}
                  onClick={toggleTheme}
                >
                  {isDark ? <Sun size={14} /> : <Moon size={14} />}
                  {isDark ? 'Modo Claro' : 'Modo Oscuro'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ width: '100%', marginBottom: 6 }}
                  onClick={async () => {
                    try {
                      await subscribeToWebPush();
                      setMenuOpen(false);
                      await showAlert({ title: 'Notificaciones Push', message: 'Notificaciones push activadas en este dispositivo.', variant: 'success' });
                    } catch (err) {
                      await showAlert({ title: 'Web Push', message: err?.message || 'No se pudo activar Web Push.', variant: 'warning' });
                    }
                  }}
                >
                  <Bell size={14} /> Activar Notificaciones Push
                </button>
                {devImpersonationEnabled && devUsers.length > 0 && (
                  <div style={{ marginBottom: 8, padding: 8, borderRadius: 8, border: '1px dashed var(--primary)', background: 'var(--surface-hover)' }}>
                    <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--primary)', marginBottom: 4 }}>
                      Simular usuario (dev)
                    </div>
                    <select
                      className="form-control"
                      style={{ minHeight: 28, padding: '2px 6px', fontSize: '0.76rem', marginBottom: isImpersonating ? 6 : 0 }}
                      value={user.email}
                      onChange={async (e) => {
                        const targetEmail = e.target.value;
                        if (targetEmail && targetEmail !== user.email) {
                          setMenuOpen(false);
                          await impersonateUser(targetEmail);
                        }
                      }}
                      aria-label="Cambiar usuario simulado"
                    >
                      {devUsers.map((u) => (
                        <option key={u.id} value={u.email}>
                          {u.nombre} ({(u.roles || []).join(', ')})
                        </option>
                      ))}
                    </select>
                    {isImpersonating && (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ width: '100%' }}
                        onClick={async () => {
                          setMenuOpen(false);
                          await clearImpersonation();
                        }}
                      >
                        Salir de simulación
                      </button>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  style={{ width: '100%' }}
                  onClick={() => {
                    setMenuOpen(false);
                    logout();
                  }}
                >
                  <LogOut size={14} /> Cerrar sesión
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
