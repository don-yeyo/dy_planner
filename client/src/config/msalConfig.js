const clientId = import.meta.env.VITE_AZURE_CLIENT_ID || '';
const tenantId = import.meta.env.VITE_AZURE_TENANT_ID || '';
const redirectUri = import.meta.env.VITE_AZURE_REDIRECT_URI || window.location.origin;

export const isMsalConfigured = Boolean(
  clientId &&
  tenantId &&
  !clientId.startsWith('00000000')
);

const rawCacheLocation = String(import.meta.env.VITE_MSAL_CACHE_LOCATION || 'sessionStorage').trim();
const cacheLocation = rawCacheLocation === 'localStorage' ? 'localStorage' : 'sessionStorage';

export const msalConfig = {
  auth: {
    clientId: clientId || '00000000-0000-0000-0000-000000000000',
    authority: `https://login.microsoftonline.com/${tenantId || 'common'}`,
    redirectUri
  },
  cache: {
    cacheLocation,
    storeAuthStateInCookie: false
  }
};

export const loginRequest = {
  scopes: ['openid', 'profile', 'email', 'User.Read']
};
