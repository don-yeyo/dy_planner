const MANUALS_CATALOG = {
  solicitante: {
    key: 'solicitante',
    title: 'Manual del Solicitante',
    description: 'Carga de pedidos, capturas y seguimiento.',
    file: '01-manual-solicitante.pdf'
  },
  responsable: {
    key: 'responsable',
    title: 'Manual del Responsable',
    description: 'Aprobaciones de área y seguimiento.',
    file: '02-manual-responsable.pdf'
  },
  hardware: {
    key: 'hardware',
    title: 'Manual Técnico',
    description: 'Hardware, Redes e Infraestructura.',
    file: '03-manual-tecnico.pdf'
  },
  software: {
    key: 'software',
    title: 'Manual de Desarrollo',
    description: 'Software y Consultoría.',
    file: '04-manual-desarrollo.pdf'
  },
  gerencia: {
    key: 'gerencia',
    title: 'Manual de Gerencia',
    description: 'Visión ejecutiva multi-equipo.',
    file: '05-manual-gerencia.pdf'
  },
  sysadmin: {
    key: 'sysadmin',
    title: 'Manual de Sysadmin',
    description: 'Configuración global, usuarios y auditoría.',
    file: '06-manual-sysadmin.pdf'
  }
};

export function getManualsBaseUrl() {
  return String(import.meta.env.VITE_MANUALS_BASE_URL || '/manuales').replace(/\/+$/, '');
}

export function getManualsForUser({ rolBase, isSysadmin } = {}) {
  const base = getManualsBaseUrl();
  let entries;

  if (isSysadmin) {
    entries = [MANUALS_CATALOG.software, MANUALS_CATALOG.sysadmin];
  } else if (rolBase === 'hardware') {
    entries = [MANUALS_CATALOG.hardware];
  } else if (rolBase === 'software') {
    entries = [MANUALS_CATALOG.software];
  } else if (rolBase === 'gerencia') {
    entries = [MANUALS_CATALOG.gerencia];
  } else if (rolBase === 'responsable') {
    entries = [MANUALS_CATALOG.responsable];
  } else {
    entries = [MANUALS_CATALOG.solicitante];
  }

  return entries.map((item) => ({
    ...item,
    url: `${base}/${item.file}`
  }));
}
