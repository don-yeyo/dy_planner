import { useState, useRef, useEffect, useCallback } from 'react';
import {
  Menu,
  Sun,
  Moon,
  LogOut,
  ShieldCheck,
  Bell,
  BellOff,
  CheckCircle2,
  LifeBuoy,
  FileText,
  Download,
  ExternalLink
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth, TEAMS_META } from '../config/AuthContext';
import { useTheme } from '../config/ThemeContext';
import { useDialog } from '../config/DialogContext';
import {
  subscribeToWebPush,
  unsubscribeFromWebPush,
  isWebPushSubscribed,
  PUSH_STATUS_EVENT
} from '../services/pushClient';
import { getManualsForUser } from '../utils/roleManuals';

function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'DY';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function Header({ onOpenDrawer, showDrawerButton = true }) {
  const {
    user,
    isSystemsTeam,
    canViewManagement,
    canSwitchTeam,
    isSysadmin,
    rolBase,
    userTeam,
    activeTeam,
    setActiveTeam,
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
  const [helpOpen, setHelpOpen] = useState(false);
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const wrapRef = useRef(null);
  const helpRef = useRef(null);

  const appTitle = import.meta.env.VITE_APP_TITLE || 'DY Planner';
  const portalHeaderTitle = import.meta.env.VITE_PORTAL_HEADER_TITLE || 'Solicitudes Sistemas';
  const appVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.0.0';
  const pendingCount = Number(user?.pendientes_aprobacion_count || 0);
  const roleManuals = getManualsForUser({ rolBase, isSysadmin });

  const syncPushStatus = useCallback(async () => {
    const subscribed = await isWebPushSubscribed();
    setPushSubscribed(subscribed);
  }, []);

  useEffect(() => {
    syncPushStatus();
    const onPushStatus = (e) => {
      if (typeof e?.detail?.subscribed === 'boolean') {
        setPushSubscribed(e.detail.subscribed);
      } else {
        syncPushStatus();
      }
    };
    window.addEventListener(PUSH_STATUS_EVENT, onPushStatus);
    return () => window.removeEventListener(PUSH_STATUS_EVENT, onPushStatus);
  }, [syncPushStatus]);

  useEffect(() => {
    if (menuOpen) syncPushStatus();
  }, [menuOpen, syncPushStatus]);

  useEffect(() => {
    const onClickOut = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
      if (helpRef.current && !helpRef.current.contains(e.target)) {
        setHelpOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setHelpOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOut);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onClickOut);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  return (
    <header className="app-header glass">
      <div className="header-left">
        {showDrawerButton && (
          <button
            type="button"
            className="icon-btn"
            onClick={onOpenDrawer}
            aria-label="Abrir menú lateral"
            data-testid="drawer-toggle-btn"
          >
            <Menu size={20} />
          </button>
        )}
        <Link to="/" className="header-brand">
          <img src="/logo.png" alt="Logo Don Yeyo" className="header-logo" />
          {canViewManagement ? (
            <div className="header-title-wrap">
              <span className="header-title">{appTitle}</span>
              <span className="version-badge" data-testid="header-version">v{appVersion}</span>
            </div>
          ) : (
            <div className="header-title-portal">
              <span className="header-title" data-testid="portal-header-title">{portalHeaderTitle}</span>
            </div>
          )}
        </Link>
      </div>

      <div className="header-right">
        {canSwitchTeam && (
          <select
            className="form-control"
            data-testid="team-scope-selector"
            aria-label="Seleccionar equipo de Sistemas"
            style={{ minHeight: 32, padding: '2px 8px', fontSize: '0.78rem', maxWidth: 230 }}
            value={activeTeam}
            onChange={(e) => setActiveTeam(e.target.value)}
          >
            <option value="todos">Todos los equipos</option>
            <option value="software">Software y Consultoría (Desarrollo)</option>
            <option value="hardware">Hardware, Redes e Infraestructura (Técnico)</option>
          </select>
        )}

        {isSystemsTeam && !isSysadmin && userTeam && (
          <span
            className="badge badge-media hide-mobile"
            data-testid="header-team-badge"
            title={TEAMS_META[userTeam]?.label}
          >
            {TEAMS_META[userTeam]?.shortLabel}
          </span>
        )}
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
          <div className="help-menu-wrap" ref={helpRef}>
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                setHelpOpen((o) => !o);
                setMenuOpen(false);
              }}
              aria-label="Ayuda y manuales de usuario"
              aria-expanded={helpOpen}
              data-testid="help-menu-btn"
              title="Ayuda y manuales"
            >
              <LifeBuoy size={18} />
            </button>

            {helpOpen && (
              <div className="help-dropdown" data-testid="help-dropdown" role="menu" aria-label="Manuales de usuario">
                <div className="help-dropdown-header">
                  <span>Ayuda y Manuales</span>
                  <span className="version-badge">v{appVersion}</span>
                </div>
                <div className="help-dropdown-list">
                  {roleManuals.map((manual) => (
                    <div key={manual.key} className="help-manual-row">
                      <a
                        href={manual.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="help-manual-link"
                        data-testid={`help-manual-${manual.key}`}
                        onClick={() => setHelpOpen(false)}
                      >
                        <FileText size={16} className="help-manual-icon" />
                        <div className="help-manual-meta">
                          <span className="help-manual-title">{manual.title}</span>
                          <span className="help-manual-desc">{manual.description}</span>
                        </div>
                        <ExternalLink size={13} className="help-manual-ext" />
                      </a>
                      <a
                        href={manual.url}
                        download={manual.file}
                        className="help-manual-download"
                        title={`Descargar ${manual.title}`}
                        aria-label={`Descargar ${manual.title}`}
                        onClick={() => setHelpOpen(false)}
                      >
                        <Download size={14} />
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {user && (
          <div className="user-menu-wrap" ref={wrapRef}>
            <button
              type="button"
              className="avatar-btn avatar-btn-icon-only"
              onClick={() => {
                setMenuOpen((o) => !o);
                setHelpOpen(false);
              }}
              aria-label={
                pendingCount > 0
                  ? `Menú de usuario (${pendingCount} pendientes de aprobación)`
                  : 'Menú de usuario'
              }
              title={user.nombre}
            >
              <span className="avatar-circle">{getInitials(user.nombre)}</span>
              {pendingCount > 0 && (
                <span
                  className="avatar-notif-badge"
                  data-testid="pending-approvals-badge"
                  title={`${pendingCount} pendiente(s) de aprobación`}
                >
                  {pendingCount > 99 ? '99+' : pendingCount}
                </span>
              )}
            </button>

            {menuOpen && (
              <div className="user-dropdown">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <div style={{ fontWeight: 700, fontSize: '0.9rem' }}>{user.nombre}</div>
                  {isImpersonating && (
                    <span className="badge badge-alta" style={{ fontSize: '0.62rem', padding: '2px 5px' }} data-testid="dev-sim-badge">
                      {import.meta.env.DEV ? 'DEV SIM' : 'SIMULANDO'}
                    </span>
                  )}
                </div>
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

                {pendingCount > 0 && (
                  <Link
                    to={canViewManagement ? '/portal?aprobaciones=1' : '/?aprobaciones=1'}
                    className="btn btn-secondary btn-sm"
                    style={{ width: '100%', marginBottom: 6, justifyContent: 'space-between' }}
                    onClick={() => setMenuOpen(false)}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <CheckCircle2 size={14} color="#16a34a" /> Pendientes de aprobación
                    </span>
                    <span className="badge" style={{ background: '#16a34a', color: '#fff', minWidth: 20, justifyContent: 'center' }}>
                      {pendingCount}
                    </span>
                  </Link>
                )}

                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  data-testid="push-toggle-btn"
                  disabled={pushBusy}
                  style={{ width: '100%', marginBottom: 6 }}
                  onClick={async () => {
                    setPushBusy(true);
                    try {
                      if (pushSubscribed) {
                        await unsubscribeFromWebPush();
                        setPushSubscribed(false);
                        setMenuOpen(false);
                        await showAlert({
                          title: 'Notificaciones Push',
                          message: 'Notificaciones push desactivadas en este dispositivo.',
                          variant: 'info'
                        });
                      } else {
                        await subscribeToWebPush();
                        setPushSubscribed(true);
                        setMenuOpen(false);
                        await showAlert({
                          title: 'Notificaciones Push',
                          message: 'Notificaciones push activadas en este dispositivo.',
                          variant: 'success'
                        });
                      }
                    } catch (err) {
                      await showAlert({
                        title: 'Web Push',
                        message: err?.message || (pushSubscribed ? 'No se pudo desactivar Web Push.' : 'No se pudo activar Web Push.'),
                        variant: 'warning'
                      });
                    } finally {
                      setPushBusy(false);
                    }
                  }}
                >
                  {pushSubscribed ? (
                    <>
                      <BellOff size={14} /> Desactivar Notificaciones Push
                    </>
                  ) : (
                    <>
                      <Bell size={14} /> Activar Notificaciones Push
                    </>
                  )}
                </button>
                {devImpersonationEnabled && devUsers.length > 0 && (
                  <div style={{ marginBottom: 8, padding: 8, borderRadius: 8, border: '1px dashed var(--primary)', background: 'var(--surface-hover)' }}>
                    <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--primary)', marginBottom: 4 }}>
                      {import.meta.env.DEV ? 'Simular usuario (dev)' : 'Simular usuario'}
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
                    {user.impersonated_by && (
                      <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: 4, marginBottom: isImpersonating ? 4 : 0 }}>
                        Sesión real: {user.impersonated_by}
                      </div>
                    )}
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
