export function getTokenRefreshMarginSeconds() {
  const raw = import.meta.env.VITE_TOKEN_REFRESH_MARGIN_SECONDS;
  if (raw === undefined || raw === null || raw === '') return 300;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0) return 300;
  return Math.floor(parsed);
}

export function parseJwtExpSeconds(token) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const padded = parts[1]
      .replace(/-/g, '+')
      .replace(/_/g, '/')
      .padEnd(Math.ceil(parts[1].length / 4) * 4, '=');
    const json = window.atob(padded);
    const payload = JSON.parse(json);
    return typeof payload?.exp === 'number' && Number.isFinite(payload.exp) ? payload.exp : null;
  } catch {
    return null;
  }
}

export function isJwtExpiringSoon(
  token,
  marginSeconds = getTokenRefreshMarginSeconds(),
  nowSec = Math.floor(Date.now() / 1000)
) {
  const exp = parseJwtExpSeconds(token);
  if (exp === null) return false;
  return exp <= nowSec + marginSeconds;
}
