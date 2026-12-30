import { createContext, useContext, useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { useMsal } from '@azure/msal-react';
import { createMsalTokenGetter, attachBearerInterceptor } from '@don-yeyo/security-kit/client';
import { api, plannerApi, invalidateCatalogosCache } from '../services/api';
import { loginRequest, isMsalConfigured } from './msalConfig';
import { isJwtExpiringSoon } from '../utils/tokenExpiry';

const AuthContext = createContext(null);

const SYSTEMS_ROLES = ['sysadmin', 'software', 'hardware'];
const DEV_IMPERSONATE_KEY = 'dy_dev_impersonate_token';
const PROD_IMPERSONATE_KEY = 'dy_prod_impersonate_token';
const ACTIVE_TEAM_KEY = 'dy_active_team';

export const TEAMS_META = {
  software: {
    code: 'software',
    label: 'Software y Consultoría',
    shortLabel: 'Desarrollo',
    pluralShort: 'Desarrolladores'
  },
  hardware: {
    code: 'hardware',
    label: 'Hardware, Redes e Infraestructura',
    shortLabel: 'Técnico',
    pluralShort: 'Técnicos'
  }
};

function mapLegacyRole(role) {
  const clean = String(role || '').trim().toLowerCase();
  if (clean === 'helpdesk') return 'hardware';
  if (clean === 'proyectos') return 'software';
  return clean;
}

function readStoredTeam() {
  try {
    const val = sessionStorage.getItem(ACTIVE_TEAM_KEY);
    if (val === 'software' || val === 'hardware' || val === 'todos') return val;
  } catch {
    // Ignorar errores de almacenamiento
  }
  return 'todos';
}

function writeStoredTeam(team) {
  try {
    if (team) sessionStorage.setItem(ACTIVE_TEAM_KEY, team);
    else sessionStorage.removeItem(ACTIVE_TEAM_KEY);
  } catch {
    // Ignorar errores de almacenamiento
  }
}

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

function readProdSimToken() {
  try {
    return sessionStorage.getItem(PROD_IMPERSONATE_KEY) || '';
  } catch {
    return '';
  }
}

function writeProdSimToken(token) {
  try {
    if (token) sessionStorage.setItem(PROD_IMPERSONATE_KEY, token);
    else sessionStorage.removeItem(PROD_IMPERSONATE_KEY);
  } catch {
    // Ignorar errores de almacenamiento
  }
}

export function AuthProvider({ children }) {
  const { instance, accounts, inProgress } = useMsal();
  const canTryProdImpersonation = import.meta.env.VITE_ENABLE_USER_IMPERSONATION === 'true';
  const allowDevBypass = import.meta.env.DEV && import.meta.env.VITE_MOCK_AUTH === 'true';
  const canTryDevImpersonation = import.meta.env.DEV && isLocalhostHost();

  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [devImpersonationEnabled, setDevImpersonationEnabled] = useState(false);
  const [devUsers, setDevUsers] = useState([]);
  const [isImpersonating, setIsImpersonating] = useState(() =>
    Boolean((canTryDevImpersonation && readDevToken()) || (canTryProdImpersonation && readProdSimToken()))
  );
  const [selectedTeam, setSelectedTeam] = useState(() => readStoredTeam());

  const refreshInFlightRef = useRef(null);

  const msalTokenGetter = useMemo(
    () =>
      createMsalTokenGetter({
        instance,
        accounts,
        loginRequest,
        allowDevBypass
      }),
    [instance, accounts, allowDevBypass]
  );

  const getFreshMsalToken = useCallback(async ({ forceRefresh = false } = {}) => {
    if (!instance || accounts.length === 0) {
      return msalTokenGetter();
    }

    if (!forceRefresh) {
      const cachedToken = await msalTokenGetter();
      if (cachedToken && !isJwtExpiringSoon(cachedToken)) {
        return cachedToken;
      }
    }

    if (!refreshInFlightRef.current) {
      refreshInFlightRef.current = instance
        .acquireTokenSilent({
          ...loginRequest,
          account: accounts[0],
          forceRefresh: true
        })
        .then((res) => res?.idToken || null)
        .catch((err) => {
          console.warn('[MSAL] Error al refrescar idToken silenciosamente:', err?.message || err);
          return null;
        })
        .finally(() => {
          refreshInFlightRef.current = null;
        });
    }

    return refreshInFlightRef.current;
  }, [instance, accounts, msalTokenGetter]);

  const loadProfile = useCallback(async ({ allowRetryAfterClearingSim = true } = {}) => {
    try {
      setError('');
      const profile = await plannerApi.getMe();
      setUser(profile);
    } catch (err) {
      const status = err?.response?.status;
      if (canTryDevImpersonation && readDevToken()) {
        writeDevToken('');
        invalidateCatalogosCache();
        setIsImpersonating(false);
      } else if (canTryProdImpersonation && readProdSimToken() && (status === 401 || status === 403)) {
        writeProdSimToken('');
        invalidateCatalogosCache();
        setIsImpersonating(false);
        if (allowRetryAfterClearingSim && accounts.length > 0) {
          await loadProfile({ allowRetryAfterClearingSim: false });
          return;
        }
      }
      setUser(null);
      const msg = err?.response?.data?.error || err?.message || 'No se pudo validar tu sesión.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [canTryDevImpersonation, canTryProdImpersonation, accounts.length]);

  useEffect(() => {
    let active = true;
    if (canTryDevImpersonation) {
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
    }

    if (canTryProdImpersonation && inProgress === 'none') {
      if (accounts.length === 0) {
        writeProdSimToken('');
        setIsImpersonating(false);
        setDevUsers([]);
        setDevImpersonationEnabled(false);
        return () => { active = false; };
      }

      getFreshMsalToken()
        .then((realToken) => {
          if (!realToken) throw new Error('Sin token real');
          return plannerApi.listImpersonateUsers(realToken);
        })
        .then((items) => {
          if (!active) return;
          setDevUsers(Array.isArray(items) ? items : []);
          setDevImpersonationEnabled(true);
        })
        .catch(() => {
          if (!active) return;
          writeProdSimToken('');
          setIsImpersonating(false);
          setDevUsers([]);
          setDevImpersonationEnabled(false);
        });
      return () => { active = false; };
    }

    return () => { active = false; };
  }, [canTryDevImpersonation, canTryProdImpersonation, accounts.length, inProgress, getFreshMsalToken]);

  useEffect(() => {
    const tokenGetter = async () => {
      if (canTryDevImpersonation) {
        const simToken = readDevToken();
        if (simToken) return simToken;
      }
      if (canTryProdImpersonation && accounts.length > 0) {
        const prodSimToken = readProdSimToken();
        if (prodSimToken) return prodSimToken;
      }
      return getFreshMsalToken();
    };

    const detach = attachBearerInterceptor(api, tokenGetter);
    const respInterceptorId = api.interceptors.response.use(
      (response) => response,
      async (error) => {
        const config = error?.config;
        const status = error?.response?.status;
        if (status !== 401 || !config || config._authRetried || accounts.length === 0) {
          return Promise.reject(error);
        }

        const prevAuth = String(config.headers?.Authorization || config.headers?.authorization || '');
        if (prevAuth.startsWith('Bearer dev-sim.') || prevAuth.startsWith('Bearer imp-sim.')) {
          return Promise.reject(error);
        }

        config._authRetried = true;
        const freshToken = await getFreshMsalToken({ forceRefresh: true });
        if (!freshToken) {
          return Promise.reject(error);
        }

        config.headers = {
          ...(config.headers || {}),
          Authorization: `Bearer ${freshToken}`
        };
        return api.request(config);
      }
    );

    return () => {
      if (typeof detach === 'function') detach();
      api.interceptors.response.eject(respInterceptorId);
    };
  }, [getFreshMsalToken, accounts.length, canTryDevImpersonation, canTryProdImpersonation]);

  useEffect(() => {
    if (accounts.length === 0 || isImpersonating || typeof document === 'undefined') {
      return undefined;
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        getFreshMsalToken().catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [accounts.length, isImpersonating, getFreshMsalToken]);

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
    if (!canTryDevImpersonation && !(canTryProdImpersonation && accounts.length > 0)) return;
    setLoading(true);
    setError('');
    try {
      const payload = typeof emailOrId === 'number' ? { user_id: emailOrId } : { email: emailOrId };
      if (canTryDevImpersonation) {
        const { token, user: simulatedUser } = await plannerApi.impersonateDevUser(payload);
        writeDevToken(token);
        invalidateCatalogosCache();
        setIsImpersonating(true);
        setUser(simulatedUser);
      } else {
        const realToken = await getFreshMsalToken();
        const { token, user: simulatedUser } = await plannerApi.impersonateProdUser(payload, realToken);
        writeProdSimToken(token);
        invalidateCatalogosCache();
        setIsImpersonating(true);
        setUser(simulatedUser);
      }
    } catch (err) {
      setError(err?.response?.data?.error || err?.message || 'No se pudo iniciar la simulación de usuario.');
    } finally {
      setLoading(false);
    }
  };

  const clearImpersonation = async () => {
    writeDevToken('');
    writeProdSimToken('');
    invalidateCatalogosCache();
    setIsImpersonating(false);
    if (accounts.length > 0 || allowDevBypass) {
      setLoading(true);
      await loadProfile({ allowRetryAfterClearingSim: false });
    } else {
      setUser(null);
    }
  };

  const logout = async () => {
    writeDevToken('');
    writeProdSimToken('');
    invalidateCatalogosCache();
    setIsImpersonating(false);
    setUser(null);
    if (accounts.length > 0) {
      await instance.logoutRedirect();
    }
  };

  const normalizedRoles = user
    ? Array.from(new Set((Array.isArray(user.roles) ? user.roles : [user.rol].filter(Boolean)).map(mapLegacyRole)))
    : [];

  const hasRole = (role) => {
    if (!user) return false;
    return normalizedRoles.includes('sysadmin') || normalizedRoles.includes(mapLegacyRole(role));
  };

  const hasAnyRole = (...allowed) => {
    if (!user) return false;
    if (normalizedRoles.includes('sysadmin')) return true;
    return allowed.map(mapLegacyRole).some((r) => normalizedRoles.includes(r));
  };

  const isSysadmin = Boolean(user && (user.es_sysadmin || normalizedRoles.includes('sysadmin')));
  const isGerencia = Boolean(user && (user.es_gerencia || normalizedRoles.includes('gerencia')));
  const isSystemsTeam = Boolean(
    user && (user.es_equipo_sistemas || normalizedRoles.some((r) => SYSTEMS_ROLES.includes(r)))
  );
  const canViewManagement = Boolean(isSystemsTeam || isGerencia);
  const canSwitchTeam = Boolean(isSysadmin || isGerencia);
  const isLeader = Boolean(user && (user.es_lider || normalizedRoles.includes('responsable')));

  const rolBase = user?.rol_base || (
    normalizedRoles.includes('software') ? 'software'
      : normalizedRoles.includes('hardware') ? 'hardware'
        : normalizedRoles.includes('gerencia') ? 'gerencia'
          : normalizedRoles.includes('responsable') ? 'responsable'
            : normalizedRoles.includes('sysadmin') ? 'software'
              : 'solicitante'
  );

  const userTeam = user?.equipo_sistemas || (
    normalizedRoles.includes('hardware') ? 'hardware'
      : (normalizedRoles.includes('software') || normalizedRoles.includes('sysadmin')) ? 'software'
        : null
  );

  const activeTeam = canSwitchTeam
    ? selectedTeam
    : (isSystemsTeam ? (userTeam || 'software') : 'todos');

  const setActiveTeam = useCallback((nextTeam) => {
    if (!canSwitchTeam) return;
    const valid = nextTeam === 'hardware' || nextTeam === 'software' ? nextTeam : 'todos';
    setSelectedTeam(valid);
    writeStoredTeam(valid);
  }, [canSwitchTeam]);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        error,
        isAuthenticated: Boolean(user),
        isSysadmin,
        isGerencia,
        isSystemsTeam,
        canViewManagement,
        canSwitchTeam,
        isLeader,
        rolBase,
        userTeam,
        activeTeam,
        setActiveTeam,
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
