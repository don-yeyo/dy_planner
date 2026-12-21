import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { useMsal } from '@azure/msal-react';
import { createMsalTokenGetter, attachBearerInterceptor } from '@don-yeyo/security-kit/client';
import { api, plannerApi } from '../services/api';
import { loginRequest, isMsalConfigured } from './msalConfig';

const AuthContext = createContext(null);

const SYSTEMS_ROLES = ['sysadmin', 'hardware', 'software', 'helpdesk', 'proyectos'];
const DEV_IMPERSONATE_KEY = 'dy_dev_impersonate_token';

function isLocalhostHost() {
  if (typeof window === 'undefined') return false;
  const host = String(window.location.hostname || '').toLowerCase();
  return host === 'localhost' || host === '127.0.0.1';
}

function readDevToken() {
  try {
    return sessionStorage.getItem(DEV_IMPERSONATE_KEY) || '';
  } catch {
    return '';
  }
}

function writeDevToken(token) {
  try {
    if (token) sessionStorage.setItem(DEV_IMPERSONATE_KEY, token);
    else sessionStorage.removeItem(DEV_IMPERSONATE_KEY);
  } catch {
    // Ignorar errores de almacenamiento
  }
}

export function AuthProvider({ children }) {
  const { instance, accounts, inProgress } = useMsal();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [devImpersonationEnabled, setDevImpersonationEnabled] = useState(false);
  const [devUsers, setDevUsers] = useState([]);
  const [isImpersonating, setIsImpersonating] = useState(() => Boolean(isLocalhostHost() && import.meta.env.DEV && readDevToken()));

  const allowDevBypass = import.meta.env.DEV && import.meta.env.VITE_MOCK_AUTH === 'true';
  const canTryDevImpersonation = import.meta.env.DEV && isLocalhostHost();

  const loadProfile = useCallback(async () => {
    try {
      setError('');
      const profile = await plannerApi.getMe();
      setUser(profile);
    } catch (err) {
      if (canTryDevImpersonation && readDevToken()) {
        writeDevToken('');
        setIsImpersonating(false);
      }
      setUser(null);
      const msg = err?.response?.data?.error || err?.message || 'No se pudo validar tu sesión.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [canTryDevImpersonation]);

  useEffect(() => {
    if (!canTryDevImpersonation) return;
    let active = true;
    plannerApi.listDevUsers()
      .then((items) => {
        if (!active) return;
        setDevUsers(Array.isArray(items) ? items : []);
        setDevImpersonationEnabled(true);
      })
      .catch(() => {
        if (!active) return;
        setDevUsers([]);
        setDevImpersonationEnabled(false);
      });
    return () => { active = false; };
  }, [canTryDevImpersonation]);

  useEffect(() => {
    const msalTokenGetter = createMsalTokenGetter({
      instance,
      accounts,
      loginRequest,
      allowDevBypass
    });

    const tokenGetter = async () => {
      if (canTryDevImpersonation) {
        const simToken = readDevToken();
        if (simToken) return simToken;
      }
      return msalTokenGetter();
    };

    const detach = attachBearerInterceptor(api, tokenGetter);
    return () => {
      if (typeof detach === 'function') detach();
    };
  }, [instance, accounts, allowDevBypass, canTryDevImpersonation]);

  useEffect(() => {
    if (inProgress !== 'none') return;

    const hasDevToken = canTryDevImpersonation && Boolean(readDevToken());
    if (accounts.length > 0 || allowDevBypass || hasDevToken) {
      loadProfile();
    } else {
      setUser(null);
      setLoading(false);
    }
  }, [accounts, inProgress, allowDevBypass, canTryDevImpersonation, loadProfile]);

  const login = async () => {
    if (allowDevBypass) {
      setLoading(true);
      await loadProfile();
      return;
    }
    if (!isMsalConfigured) {
      setError('Configurá VITE_AZURE_CLIENT_ID y VITE_AZURE_TENANT_ID para iniciar sesión con Microsoft 365.');
      return;
    }
    await instance.loginRedirect(loginRequest);
  };

  const impersonateUser = async (emailOrId) => {
    if (!canTryDevImpersonation) return;
    setLoading(true);
    setError('');
    try {
      const payload = typeof emailOrId === 'number' ? { user_id: emailOrId } : { email: emailOrId };
      const { token, user: simulatedUser } = await plannerApi.impersonateDevUser(payload);
      writeDevToken(token);
      setIsImpersonating(true);
      setUser(simulatedUser);
    } catch (err) {
      setError(err?.response?.data?.error || err?.message || 'No se pudo iniciar la simulación dev.');
    } finally {
      setLoading(false);
    }
  };

  const clearImpersonation = async () => {
    writeDevToken('');
    setIsImpersonating(false);
    if (accounts.length > 0 || allowDevBypass) {
      setLoading(true);
      await loadProfile();
    } else {
      setUser(null);
    }
  };

  const logout = async () => {
    writeDevToken('');
    setIsImpersonating(false);
    setUser(null);
    if (accounts.length > 0) {
      await instance.logoutRedirect();
    }
  };

  const hasRole = (role) => {
    if (!user) return false;
    const roles = Array.isArray(user.roles) ? user.roles : [user.rol].filter(Boolean);
    return roles.includes('sysadmin') || roles.includes(role);
  };

  const hasAnyRole = (...allowed) => {
    if (!user) return false;
    const roles = Array.isArray(user.roles) ? user.roles : [user.rol].filter(Boolean);
    if (roles.includes('sysadmin')) return true;
    return allowed.some((r) => roles.includes(r));
  };

  const isSystemsTeam = Boolean(
    user && (user.es_equipo_sistemas || (Array.isArray(user.roles) && user.roles.some((r) => SYSTEMS_ROLES.includes(r))))
  );

  const isLeader = Boolean(user && (user.es_lider || hasRole('responsable')));

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        error,
        isAuthenticated: Boolean(user),
        isSystemsTeam,
        isLeader,
        allowDevBypass,
        devImpersonationEnabled,
        devUsers,
        isImpersonating,
        hasRole,
        hasAnyRole,
        login,
        logout,
        impersonateUser,
        clearImpersonation,
        refreshProfile: loadProfile
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
