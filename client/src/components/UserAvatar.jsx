import { User } from 'lucide-react';

const AVATAR_PALETTE = [
  ['#1d4ed8', '#dbeafe'],
  ['#0f766e', '#ccfbf1'],
  ['#7c3aed', '#ede9fe'],
  ['#b45309', '#fef3c7'],
  ['#be123c', '#ffe4e6'],
  ['#0369a1', '#e0f2fe'],
  ['#15803d', '#dcfce7']
];

function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getColors(name = '') {
  let hash = 0;
  const s = String(name || '');
  for (let i = 0; i < s.length; i += 1) {
    hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

export function UserAvatar({
  name,
  size = 24,
  showName = true,
  placeholder = 'Sin asignar',
  className = ''
}) {
  const hasName = Boolean(name && String(name).trim());

  if (!hasName) {
    return (
      <span
        className={`user-avatar-chip unassigned ${className}`}
        title={placeholder}
      >
        <span
          className="user-avatar-circle unassigned"
          style={{ width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.42)) }}
        >
          <User size={Math.max(11, Math.round(size * 0.52))} />
        </span>
        {showName && <span className="user-avatar-name muted">{placeholder}</span>}
      </span>
    );
  }

  const [fg, bg] = getColors(name);
  return (
    <span className={`user-avatar-chip ${className}`} title={name}>
      <span
        className="user-avatar-circle"
        style={{
          width: size,
          height: size,
          fontSize: Math.max(10, Math.round(size * 0.4)),
          backgroundColor: bg,
          color: fg,
          borderColor: `${fg}33`
        }}
      >
        {getInitials(name)}
      </span>
      {showName && <span className="user-avatar-name">{name}</span>}
    </span>
  );
}
