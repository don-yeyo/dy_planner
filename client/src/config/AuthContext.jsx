import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { useMsal } from '@azure/msal-react';
import { createMsalTokenGetter, attachBearerInterceptor } from '@don-yeyo/security-kit/client';
import { api, plannerApi } from '../services/api';
import { loginRequest, isMsalConfigured } from './msalConfig';

const AuthContext = createContext(null);

const SYSTEMS_ROLES = ['sysadmin', 'hardware', 'software', 'helpdesk', 'proyectos'];

export function AuthProvider({ children }) {
  const { instance, accounts, inProgress } = useMsal();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const allowDevBypass = import.meta.env.DEV && import.meta.env.VITE_MOCK_AUTH === 'true';

  const loadProfile = useCallback(async () => {
    try {
      setError('');
      const profile = await plannerApi.getMe();
      setUser(profile);
    } catch (err) {
      setUser(null);
      const msg = err?.response?.data?.error || err?.message || 'No se pudo validar tu sesión.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const tokenGetter = createMsalTokenGetter({
      instance,
      accounts,
      loginRequest,
      allowDevBypass
    });
    const detach = attachBearerInterceptor(api, tokenGetter);
    return () => {
      if (typeof detach === 'function') detach();
    };
  }, [instance, accounts, allowDevBypass]);

  useEffect(() => {
    if (inProgress !== 'none') return;

    if (accounts.length > 0 || allowDevBypass) {
      loadProfile();
    } else {
      setUser(null);
      setLoading(false);
    }
  }, [accounts, inProgress, allowDevBypass, loadProfile]);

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

  const logout = async () => {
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
        hasRole,
        hasAnyRole,
        login,
        logout,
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
