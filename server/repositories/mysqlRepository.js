'use strict';

const crypto = require('node:crypto');
const { getPool, withActorConnection, pingDatabase } = require('../config/db');
const { tbl } = require('../config/tables');
const {
  getObjetivoEstados,
  normalizeLegacyEstado,
  formatDateOnly,
  getPeriodBounds,
  resolveFechaInicioInput
} = require('../config/objetivos');
const {
  TEAMS_META,
  normalizeAndValidateUserRoles,
  resolveBaseRole,
  resolveUserTeam,
  resolveEffectiveTeam
} = require('../config/roles');
const { isWorkflowEnforced, getCommentEditWindowHours } = require('../config/workflow');
const { sanitizeRichHtml } = require('../utils/richHtmlSanitizer');

function defaultDashboardRange() {
  const now = new Date();
  const hasta = now.toISOString().slice(0, 10);
  const yearAgo = new Date(now.getTime());
  yearAgo.setFullYear(yearAgo.getFullYear() - 1);
  const desde = yearAgo.toISOString().slice(0, 10);
  return { desde, hasta };
}

function inferEquipoSistemas(tipo, data, currentUser) {
  if (data?.equipo_sistemas === 'hardware' || data?.equipo_sistemas === 'software' || data?.equipo_sistemas === 'sin_clasificar') {
    return data.equipo_sistemas;
  }
  if (!currentUser?.es_equipo_sistemas) {
    return 'sin_clasificar';
  }
  if (tipo && ['hardware', 'infraestructura'].includes(tipo.categoria)) {
    return 'hardware';
  }
  if (tipo && ['EPICA', 'TAREA', 'SUBTAREA'].includes(tipo.codigo) && currentUser?.equipo_sistemas) {
    return currentUser.equipo_sistemas;
  }
  return 'software';
}

const RELATION_INVERSES = {
  bloquea: 'es_bloqueada_por',
  es_bloqueada_por: 'bloquea'
};

function parseJsonSafe(val, fallback = null) {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'object') return val;
  try {
    return JSON.parse(val);
  } catch {
    return fallback;
  }
}

class MysqlRepository {
  constructor() {
    this._catalogosCache = null;
    this._catalogosCacheExp = 0;
  }

  _invalidateCatalogosCache() {
    this._catalogosCache = null;
    this._catalogosCacheExp = 0;
  }

  async ping() {
    return pingDatabase();
  }

  async _attachUserRoles(users) {
    if (!users || users.length === 0) return [];
    const pool = getPool();
    const ids = users.map((u) => u.id);
    const placeholders = ids.map(() => '?').join(',');
    const [roleRows] = await pool.query(
      `SELECT ur.usuario_id, r.codigo
       FROM ${tbl('usuario_roles')} ur
       INNER JOIN ${tbl('roles')} r ON r.id = ur.rol_id
       WHERE ur.usuario_id IN (${placeholders})`,
      ids
    );
    const [leaderRows] = await pool.query(
      `SELECT DISTINCT notificado_usuario_id AS uid
       FROM ${tbl('usuario_notificadores')}
       WHERE activo = 1 AND notificado_usuario_id IN (${placeholders})`,
      ids
    );
    const leaderSet = new Set(leaderRows.map((r) => r.uid));
    const roleMap = new Map();
    for (const row of roleRows) {
      if (!roleMap.has(row.usuario_id)) roleMap.set(row.usuario_id, []);
      roleMap.get(row.usuario_id).push(row.codigo);
    }

    return users.map((u) => {
      const roles = roleMap.get(u.id) || ['solicitante'];
      return {
        ...u,
        activo: Boolean(u.activo),
        es_externo: Boolean(u.es_externo),
        roles,
        es_lider: roles.includes('responsable') || leaderSet.has(u.id)
      };
    });
  }

  async findUserByEmail(email) {
    const clean = String(email || '').trim().toLowerCase();
    const [rows] = await getPool().query(
      `SELECT u.*, a.nombre AS area_nombre
       FROM ${tbl('usuarios')} u
       LEFT JOIN ${tbl('areas')} a ON a.id = u.area_id
       WHERE LOWER(u.email) = ? LIMIT 1`,
      [clean]
    );
    if (rows.length === 0) return null;
    const [hydrated] = await this._attachUserRoles(rows);
    return hydrated;
  }

  async findUserById(id) {
    const [rows] = await getPool().query(
      `SELECT u.*, a.nombre AS area_nombre
       FROM ${tbl('usuarios')} u
       LEFT JOIN ${tbl('areas')} a ON a.id = u.area_id
       WHERE u.id = ? LIMIT 1`,
      [Number(id)]
    );
    if (rows.length === 0) return null;
    const [hydrated] = await this._attachUserRoles(rows);
    return hydrated;
  }

  async listUsers() {
    const [rows] = await getPool().query(
      `SELECT u.*, a.nombre AS area_nombre
       FROM ${tbl('usuarios')} u
       LEFT JOIN ${tbl('areas')} a ON a.id = u.area_id
       ORDER BY u.nombre ASC`
    );
    return this._attachUserRoles(rows);
  }

  async createUser(data, actorEmail) {
    const cleanEmail = String(data.email || '').trim().toLowerCase();
    const [existing] = await getPool().query(`SELECT id FROM ${tbl('usuarios')} WHERE LOWER(email) = ? LIMIT 1`, [cleanEmail]);
    if (existing.length > 0) {
      const err = new Error(`Ya existe un usuario registrado con el email ${cleanEmail}.`);
      err.statusCode = 409;
      throw err;
    }
    const roles = Array.isArray(data.roles) && data.roles.length > 0
      ? normalizeAndValidateUserRoles(data.roles)
      : ['solicitante'];

    const createdId = await withActorConnection(actorEmail, async (conn) => {
      const [res] = await conn.query(
        `INSERT INTO ${tbl('usuarios')} (email, nombre, area_id, cargo, teams_user_id, es_externo, activo)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          cleanEmail,
          String(data.nombre || '').trim(),
          data.area_id || null,
          data.cargo || null,
          data.teams_user_id || null,
          data.es_externo ? 1 : 0,
          data.activo === false ? 0 : 1
        ]
      );
      const userId = res.insertId;
      const placeholders = roles.map(() => '?').join(',');
      const [roleRows] = await conn.query(`SELECT id FROM ${tbl('roles')} WHERE codigo IN (${placeholders})`, roles);
      for (const r of roleRows) {
        await conn.query(`INSERT IGNORE INTO ${tbl('usuario_roles')} (usuario_id, rol_id) VALUES (?, ?)`, [userId, r.id]);
      }
      await conn.query(
        `INSERT INTO ${tbl('auditoria')} (tabla_nombre, registro_id, operacion, usuario_actor, datos_nuevos_json)
         VALUES (?, ?, 'INSERT', ?, ?)`,
        [tbl('usuarios'), String(userId), actorEmail, JSON.stringify({ email: cleanEmail, nombre: data.nombre, area_id: data.area_id || null, roles })]
      );
      return userId;
    }, { transactional: true });

    this._invalidateCatalogosCache();
    return this.findUserById(createdId);
  }

  async updateUser(id, patch, actorEmail) {
    const uid = Number(id);
    const prevUser = await this.findUserById(uid);
    if (!prevUser) return null;
    const prevBaseRole = resolveBaseRole(prevUser.roles);

    if (patch.email !== undefined) {
      const cleanEmail = String(patch.email).trim().toLowerCase();
      const [dup] = await getPool().query(
        `SELECT id FROM ${tbl('usuarios')} WHERE LOWER(email) = ? AND id <> ? LIMIT 1`,
        [cleanEmail, uid]
      );
      if (dup.length > 0) {
        const err = new Error(`Ya existe otro usuario con el email ${cleanEmail}.`);
        err.statusCode = 409;
        throw err;
      }
    }

    await withActorConnection(actorEmail, async (conn) => {
      const fields = [];
      const values = [];
      if (patch.email !== undefined) { fields.push('email = ?'); values.push(String(patch.email).trim().toLowerCase()); }
      if (patch.nombre !== undefined) { fields.push('nombre = ?'); values.push(patch.nombre); }
      if (patch.area_id !== undefined) { fields.push('area_id = ?'); values.push(patch.area_id); }
      if (patch.cargo !== undefined) { fields.push('cargo = ?'); values.push(patch.cargo); }
      if (patch.es_externo !== undefined) { fields.push('es_externo = ?'); values.push(patch.es_externo ? 1 : 0); }
      if (patch.activo !== undefined) { fields.push('activo = ?'); values.push(patch.activo ? 1 : 0); }

      if (fields.length > 0) {
        values.push(uid);
        await conn.query(`UPDATE ${tbl('usuarios')} SET ${fields.join(', ')} WHERE id = ?`, values);
      }

      let nextBaseRole = prevBaseRole;
      if (Array.isArray(patch.roles) && patch.roles.length > 0) {
        const uniqueRoles = normalizeAndValidateUserRoles(patch.roles);
        nextBaseRole = resolveBaseRole(uniqueRoles);
        await conn.query(`DELETE FROM ${tbl('usuario_roles')} WHERE usuario_id = ?`, [uid]);
        const placeholders = uniqueRoles.map(() => '?').join(',');
        const [roleRows] = await conn.query(`SELECT id FROM ${tbl('roles')} WHERE codigo IN (${placeholders})`, uniqueRoles);
        for (const r of roleRows) {
          await conn.query(`INSERT INTO ${tbl('usuario_roles')} (usuario_id, rol_id) VALUES (?, ?)`, [uid, r.id]);
        }
      }

      // Promoción desde solicitante -> sus solicitudes pendientes pasan a Nueva (pendiente de aprobación de Sistemas)
      if (prevBaseRole === 'solicitante' && nextBaseRole !== 'solicitante') {
        const [[actorRow]] = await conn.query(
          `SELECT id FROM ${tbl('usuarios')} WHERE LOWER(email) = LOWER(?) LIMIT 1`,
          [actorEmail || '']
        );
        const actorId = actorRow?.id || uid;
        const [pendingSols] = await conn.query(
          `SELECT id, workflow_id FROM ${tbl('solicitudes')}
           WHERE solicitante_id = ? AND nivel_jerarquia = 'solicitud' AND estado_aprobacion = 'pendiente'`,
          [uid]
        );
        for (const sol of pendingSols) {
          const [[nuevaEst]] = await conn.query(
            `SELECT id FROM ${tbl('workflow_estados')} WHERE workflow_id = ? AND codigo = 'NUEVA' LIMIT 1`,
            [sol.workflow_id]
          );
          await conn.query(
            `UPDATE ${tbl('solicitudes')}
             SET requiere_aprobacion = 0, estado_aprobacion = 'no_requerida', estado_id = COALESCE(?, estado_id)
             WHERE id = ?`,
            [nuevaEst?.id || null, sol.id]
          );
          await conn.query(
            `INSERT INTO ${tbl('novedades')} (solicitud_id, tipo_novedad, visibilidad, autor_id, contenido, horas_hombre)
             VALUES (?, 'sistema', 'publica', ?, ?, 0)`,
            [
              sol.id,
              actorId,
              `Rol de ${patch.nombre || prevUser.nombre} actualizado a **${nextBaseRole}**. La solicitud pasó automáticamente a estado **Nueva**, pendiente de aprobación por Sistemas.`
            ]
          );
        }
      }
    }, { transactional: true });

    this._invalidateCatalogosCache();
    return this.findUserById(uid);
  }

  async deleteUser(id, actorEmail) {
    const uid = Number(id);
    const prev = await this.findUserById(uid);
    if (!prev) return false;
    const pool = getPool();

    const checks = [
      { label: 'solicitud(es)', sql: `SELECT COUNT(*) AS cnt FROM ${tbl('solicitudes')} WHERE solicitante_id = ? OR asignado_a_id = ? OR creado_por_id = ? OR aprobado_por_id = ?`, params: [uid, uid, uid, uid] },
      { label: 'novedad(es)', sql: `SELECT COUNT(*) AS cnt FROM ${tbl('novedades')} WHERE autor_id = ?`, params: [uid] },
      { label: 'objetivo(s)', sql: `SELECT COUNT(*) AS cnt FROM ${tbl('objetivos')} WHERE usuario_id = ?`, params: [uid] },
      { label: 'propiedad(es) de objetivo', sql: `SELECT COUNT(*) AS cnt FROM ${tbl('objetivo_propietarios')} WHERE usuario_id = ?`, params: [uid] },
      { label: 'novedad(es) de objetivo', sql: `SELECT COUNT(*) AS cnt FROM ${tbl('objetivo_novedades')} WHERE autor_id = ?`, params: [uid] },
      { label: 'sprint(s)', sql: `SELECT COUNT(*) AS cnt FROM ${tbl('sprints')} WHERE creado_por_id = ?`, params: [uid] },
      { label: 'asociación(es) de notificación', sql: `SELECT COUNT(*) AS cnt FROM ${tbl('usuario_notificadores')} WHERE usuario_id = ? OR notificado_usuario_id = ?`, params: [uid, uid] },
      { label: 'regla(s) de aprobación', sql: `SELECT COUNT(*) AS cnt FROM ${tbl('reglas_aprobacion')} WHERE usuario_id = ? OR aprobador_usuario_id = ?`, params: [uid, uid] },
      { label: 'adjunto(s)', sql: `SELECT COUNT(*) AS cnt FROM ${tbl('adjuntos')} WHERE subido_por_id = ?`, params: [uid] },
      { label: 'seguimiento(s)', sql: `SELECT COUNT(*) AS cnt FROM ${tbl('solicitud_seguidores')} WHERE usuario_id = ?`, params: [uid] }
    ];

    const refs = [];
    for (const c of checks) {
      const [[row]] = await pool.query(c.sql, c.params);
      if (Number(row?.cnt || 0) > 0) refs.push(`${row.cnt} ${c.label}`);
    }

    if (refs.length > 0) {
      const err = new Error(`No se puede eliminar el usuario porque tiene registros asociados: ${refs.join(', ')}. Podés desactivarlo en su lugar.`);
      err.statusCode = 409;
      throw err;
    }

    await withActorConnection(actorEmail, async (conn) => {
      await conn.query(`DELETE FROM ${tbl('usuario_roles')} WHERE usuario_id = ?`, [uid]);
      await conn.query(`DELETE FROM ${tbl('usuarios')} WHERE id = ?`, [uid]);
      await conn.query(
        `INSERT INTO ${tbl('auditoria')} (tabla_nombre, registro_id, operacion, usuario_actor, datos_anteriores_json)
         VALUES (?, ?, 'DELETE', ?, ?)`,
        [tbl('usuarios'), String(uid), actorEmail, JSON.stringify({ email: prev.email, nombre: prev.nombre, roles: prev.roles })]
      );
    }, { transactional: true });

    return true;
  }

  async getNotificadoresForUser(usuarioId) {
    const [rows] = await getPool().query(
      `SELECT un.*, u.email, u.nombre
       FROM ${tbl('usuario_notificadores')} un
       INNER JOIN ${tbl('usuarios')} u ON u.id = un.notificado_usuario_id
       WHERE un.activo = 1 AND un.usuario_id = ? AND u.activo = 1`,
      [Number(usuarioId)]
    );
    return rows.map((r) => ({
      ...r,
      requiere_aprobacion: Boolean(r.requiere_aprobacion),
      notificar_creacion: Boolean(r.notificar_creacion),
      notificar_respuestas: Boolean(r.notificar_respuestas)
    }));
  }

  async listNotificadores() {
    const [rows] = await getPool().query(
      `SELECT un.*,
              uc.nombre AS usuario_nombre, uc.email AS usuario_email,
              ul.nombre AS notificado_nombre, ul.email AS notificado_email,
              a.nombre AS area_nombre
       FROM ${tbl('usuario_notificadores')} un
       INNER JOIN ${tbl('usuarios')} uc ON uc.id = un.usuario_id
       INNER JOIN ${tbl('usuarios')} ul ON ul.id = un.notificado_usuario_id
       LEFT JOIN ${tbl('areas')} a ON a.id = un.area_id
       ORDER BY un.id DESC`
    );
    return rows.map((r) => ({
      ...r,
      requiere_aprobacion: Boolean(r.requiere_aprobacion),
      notificar_creacion: Boolean(r.notificar_creacion),
      notificar_respuestas: Boolean(r.notificar_respuestas),
      activo: Boolean(r.activo)
    }));
  }

  async upsertNotificador(data, actorEmail) {
    return withActorConnection(actorEmail, async (conn) => {
      await conn.query(
        `INSERT INTO ${tbl('usuario_notificadores')}
           (usuario_id, notificado_usuario_id, area_id, requiere_aprobacion, notificar_creacion, notificar_respuestas, activo)
         VALUES (?, ?, ?, ?, ?, ?, 1)
         ON DUPLICATE KEY UPDATE
           area_id = VALUES(area_id),
           requiere_aprobacion = VALUES(requiere_aprobacion),
           notificar_creacion = VALUES(notificar_creacion),
           notificar_respuestas = VALUES(notificar_respuestas),
           activo = 1`,
        [
          Number(data.usuario_id),
          Number(data.notificado_usuario_id),
          data.area_id || null,
          data.requiere_aprobacion ? 1 : 0,
          data.notificar_creacion === false ? 0 : 1,
          data.notificar_respuestas === false ? 0 : 1
        ]
      );
      const [rows] = await conn.query(
        `SELECT * FROM ${tbl('usuario_notificadores')} WHERE usuario_id = ? AND notificado_usuario_id = ?`,
        [Number(data.usuario_id), Number(data.notificado_usuario_id)]
      );
      return rows[0];
    });
  }

  async deleteNotificador(id, actorEmail) {
    return withActorConnection(actorEmail, async (conn) => {
      const [res] = await conn.query(`DELETE FROM ${tbl('usuario_notificadores')} WHERE id = ?`, [Number(id)]);
      return res.affectedRows > 0;
    });
  }

  async listReglasAprobacion() {
    const [rows] = await getPool().query(
      `SELECT ra.*, a.nombre AS area_nombre, u.nombre AS usuario_nombre,
              ts.nombre AS tipo_nombre, ap.nombre AS aprobador_nombre, ap.email AS aprobador_email
       FROM ${tbl('reglas_aprobacion')} ra
       LEFT JOIN ${tbl('areas')} a ON a.id = ra.area_id
       LEFT JOIN ${tbl('usuarios')} u ON u.id = ra.usuario_id
       LEFT JOIN ${tbl('tipos_solicitud')} ts ON ts.id = ra.tipo_solicitud_id
       INNER JOIN ${tbl('usuarios')} ap ON ap.id = ra.aprobador_usuario_id
       ORDER BY ra.id DESC`
    );
    return rows.map((r) => ({
      ...r,
      requiere_aprobacion: Boolean(r.requiere_aprobacion),
      notificar_creacion: Boolean(r.notificar_creacion),
      notificar_respuestas: Boolean(r.notificar_respuestas),
      activo: Boolean(r.activo)
    }));
  }

  async createReglaAprobacion(data, actorEmail) {
    return withActorConnection(actorEmail, async (conn) => {
      const [res] = await conn.query(
        `INSERT INTO ${tbl('reglas_aprobacion')}
           (area_id, usuario_id, tipo_solicitud_id, aprobador_usuario_id, requiere_aprobacion, orden_aprobacion, activo)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          data.area_id || null,
          data.usuario_id || null,
          data.tipo_solicitud_id || null,
          Number(data.aprobador_usuario_id),
          data.requiere_aprobacion ? 1 : 0,
          Number(data.orden_aprobacion || 1),
          data.activo === false ? 0 : 1
        ]
      );
      const [rows] = await conn.query(`SELECT * FROM ${tbl('reglas_aprobacion')} WHERE id = ?`, [res.insertId]);
      return rows[0];
    });
  }

  async deleteReglaAprobacion(id, actorEmail) {
    return withActorConnection(actorEmail, async (conn) => {
      const [res] = await conn.query(`DELETE FROM ${tbl('reglas_aprobacion')} WHERE id = ?`, [Number(id)]);
      return res.affectedRows > 0;
    });
  }

  async evaluateApprovalRequirement({ usuarioId, areaId, tipoSolicitudId }) {
    const pool = getPool();
    const [[tipo]] = await pool.query(`SELECT * FROM ${tbl('tipos_solicitud')} WHERE id = ? LIMIT 1`, [Number(tipoSolicitudId)]);
    const [areaRows] = areaId ? await pool.query(`SELECT * FROM ${tbl('areas')} WHERE id = ? LIMIT 1`, [Number(areaId)]) : [[]];
    const area = areaRows[0] || null;
    const notificadores = await this.getNotificadoresForUser(usuarioId);

    const [reglas] = await pool.query(
      `SELECT * FROM ${tbl('reglas_aprobacion')}
       WHERE activo = 1
         AND (usuario_id IS NULL OR usuario_id = ?)
         AND (area_id IS NULL OR area_id = ?)
         AND (tipo_solicitud_id IS NULL OR tipo_solicitud_id = ?)`,
      [Number(usuarioId), areaId || 0, Number(tipoSolicitudId)]
    );

    const aprobadoresIds = new Set();
    let requiere = false;

    for (const n of notificadores) {
      if (n.requiere_aprobacion) {
        requiere = true;
        aprobadoresIds.add(n.notificado_usuario_id);
      }
    }
    for (const r of reglas) {
      if (r.requiere_aprobacion) {
        requiere = true;
        aprobadoresIds.add(r.aprobador_usuario_id);
      }
    }
    if (tipo?.requiere_aprobacion_default || area?.requiere_aprobacion_default) {
      if (notificadores.length > 0 || aprobadoresIds.size > 0 || tipo?.requiere_aprobacion_default) {
        requiere = true;
        for (const n of notificadores) aprobadoresIds.add(n.notificado_usuario_id);
      }
    }

    return {
      requiere_aprobacion: requiere,
      aprobadores_ids: Array.from(aprobadoresIds)
    };
  }

  async getSubordinateIdsForLeader(leaderId) {
    const pool = getPool();
    const [rows1] = await pool.query(
      `SELECT usuario_id FROM ${tbl('usuario_notificadores')} WHERE activo = 1 AND notificado_usuario_id = ?`,
      [Number(leaderId)]
    );
    const [rows2] = await pool.query(
      `SELECT usuario_id FROM ${tbl('reglas_aprobacion')} WHERE activo = 1 AND usuario_id IS NOT NULL AND aprobador_usuario_id = ?`,
      [Number(leaderId)]
    );
    return Array.from(new Set([...rows1.map((r) => r.usuario_id), ...rows2.map((r) => r.usuario_id)]));
  }

  async getResponsablesByArea(areaId) {
    if (!areaId) return [];
    const [rows] = await getPool().query(
      `SELECT DISTINCT u.*, a.nombre AS area_nombre
       FROM ${tbl('usuarios')} u
       INNER JOIN ${tbl('usuario_roles')} ur ON ur.usuario_id = u.id
       INNER JOIN ${tbl('roles')} r ON r.id = ur.rol_id
       LEFT JOIN ${tbl('areas')} a ON a.id = u.area_id
       WHERE u.activo = 1 AND u.area_id = ? AND r.codigo = 'responsable'`,
      [Number(areaId)]
    );
    return this._attachUserRoles(rows);
  }

  async countPendingApprovalsForUser(currentUser) {
    if (!currentUser) return 0;
    const pool = getPool();
    const isSysadmin = Boolean(currentUser.es_sysadmin || currentUser.roles?.includes('sysadmin'));
    const isGerencia = Boolean(currentUser.es_gerencia || currentUser.roles?.includes('gerencia'));
    if (isSysadmin || isGerencia) {
      const [[row]] = await pool.query(
        `SELECT COUNT(*) AS cnt FROM ${tbl('solicitudes')} WHERE estado_aprobacion = 'pendiente'`
      );
      return Number(row?.cnt || 0);
    }
    if (currentUser.es_equipo_sistemas) {
      const team = currentUser.equipo_sistemas || resolveUserTeam(currentUser.roles) || 'software';
      const [[row]] = await pool.query(
        `SELECT COUNT(*) AS cnt FROM ${tbl('solicitudes')} WHERE estado_aprobacion = 'pendiente' AND equipo_sistemas = ?`,
        [team]
      );
      return Number(row?.cnt || 0);
    }
    const subIds = await this.getSubordinateIdsForLeader(currentUser.id);
    const scopeClauses = [
      `EXISTS(SELECT 1 FROM ${tbl('solicitud_seguidores')} ss WHERE ss.solicitud_id = s.id AND ss.usuario_id = ?)`,
      `EXISTS(SELECT 1 FROM ${tbl('solicitud_autorizadores')} sa WHERE sa.solicitud_id = s.id AND sa.usuario_id = ? AND sa.estado = 'pendiente')`
    ];
    const params = [Number(currentUser.id), Number(currentUser.id)];
    if (currentUser.es_lider && subIds.length > 0) {
      scopeClauses.push(`s.solicitante_id IN (${subIds.map(() => '?').join(',')})`);
      params.push(...subIds);
    }
    if (currentUser.es_lider && currentUser.area_id) {
      scopeClauses.push('s.area_id = ?');
      params.push(Number(currentUser.area_id));
    }

    const [[row]] = await pool.query(
      `SELECT COUNT(*) AS cnt
       FROM ${tbl('solicitudes')} s
       WHERE s.estado_aprobacion = 'pendiente' AND (${scopeClauses.join(' OR ')})`,
      params
    );
    return Number(row?.cnt || 0);
  }

  async getCatalogos() {
    if (this._catalogosCache && Date.now() < this._catalogosCacheExp) {
      return this._catalogosCache;
    }
    const pool = getPool();
    const [
      [areas],
      [roles],
      [categorias],
      [tipos],
      [workflows],
      [estados],
      [transiciones],
      [sprints],
      usuarios
    ] = await Promise.all([
      pool.query(`SELECT * FROM ${tbl('areas')} WHERE activo = 1 ORDER BY nombre ASC`),
      pool.query(`SELECT * FROM ${tbl('roles')} ORDER BY id ASC`),
      pool.query(`SELECT * FROM ${tbl('categorias_solicitud')} WHERE activo = 1 ORDER BY nombre ASC`),
      pool.query(`SELECT * FROM ${tbl('tipos_solicitud')} WHERE activo = 1 AND codigo <> 'SUBTAREA' ORDER BY id ASC`),
      pool.query(`SELECT * FROM ${tbl('workflows')} WHERE activo = 1 ORDER BY id ASC`),
      pool.query(`SELECT * FROM ${tbl('workflow_estados')} ORDER BY orden ASC`),
      pool.query(`SELECT * FROM ${tbl('workflow_transiciones')}`),
      pool.query(`SELECT * FROM ${tbl('sprints')} ORDER BY id DESC`),
      this.listUsers()
    ]);

    const result = {
      areas,
      roles,
      equipos_sistemas: Object.values(TEAMS_META),
      categorias,
      tipos_solicitud: tipos.map((t) => ({
        ...t,
        requiere_aprobacion_default: Boolean(t.requiere_aprobacion_default),
        activo: Boolean(t.activo),
        esquema_campos_json: parseJsonSafe(t.esquema_campos_json, [])
      })),
      workflows,
      workflow_estados: estados,
      workflow_transiciones: transiciones,
      sprints,
      objetivo_estados: getObjetivoEstados(),
      tecnicos: usuarios
        .filter((u) => u.activo && u.roles.some((r) => ['sysadmin', 'hardware', 'software'].includes(r)))
        .map((u) => ({ ...u, equipo_sistemas: resolveUserTeam(u.roles) })),
      usuarios_basicos: usuarios
        .filter((u) => u.activo)
        .map((u) => ({ id: u.id, nombre: u.nombre, email: u.email, area_id: u.area_id, roles: u.roles, equipo_sistemas: resolveUserTeam(u.roles) }))
    };
    this._catalogosCache = result;
    this._catalogosCacheExp = Date.now() + 15000;
    return result;
  }

  async listAreas() {
    const [rows] = await getPool().query(`SELECT * FROM ${tbl('areas')} ORDER BY nombre ASC`);
    return rows;
  }

  async createArea(data, actorEmail) {
    return withActorConnection(actorEmail, async (conn) => {
      const [res] = await conn.query(
        `INSERT INTO ${tbl('areas')} (codigo, nombre, descripcion, requiere_aprobacion_default, activo) VALUES (?, ?, ?, ?, 1)`,
        [String(data.codigo).toUpperCase().trim(), data.nombre, data.descripcion || '', data.requiere_aprobacion_default ? 1 : 0]
      );
      const [rows] = await conn.query(`SELECT * FROM ${tbl('areas')} WHERE id = ?`, [res.insertId]);
      return rows[0];
    });
  }

  async updateArea(id, patch, actorEmail) {
    return withActorConnection(actorEmail, async (conn) => {
      const fields = [];
      const values = [];
      if (patch.nombre !== undefined) { fields.push('nombre = ?'); values.push(patch.nombre); }
      if (patch.descripcion !== undefined) { fields.push('descripcion = ?'); values.push(patch.descripcion); }
      if (patch.requiere_aprobacion_default !== undefined) { fields.push('requiere_aprobacion_default = ?'); values.push(patch.requiere_aprobacion_default ? 1 : 0); }
      if (patch.activo !== undefined) { fields.push('activo = ?'); values.push(patch.activo ? 1 : 0); }
      if (fields.length > 0) {
        values.push(Number(id));
        await conn.query(`UPDATE ${tbl('areas')} SET ${fields.join(', ')} WHERE id = ?`, values);
      }
      const [rows] = await conn.query(`SELECT * FROM ${tbl('areas')} WHERE id = ?`, [Number(id)]);
      return rows[0] || null;
    });
  }

  async deleteArea(id, actorEmail) {
    const numId = Number(id);
    return withActorConnection(actorEmail, async (conn) => {
      const [[existing]] = await conn.query(`SELECT id, nombre FROM ${tbl('areas')} WHERE id = ?`, [numId]);
      if (!existing) return false;

      const [[solRow]] = await conn.query(`SELECT COUNT(*) AS cnt FROM ${tbl('solicitudes')} WHERE area_id = ?`, [numId]);
      const [[usrRow]] = await conn.query(`SELECT COUNT(*) AS cnt FROM ${tbl('usuarios')} WHERE area_id = ?`, [numId]);
      const [[ruleRow]] = await conn.query(`SELECT COUNT(*) AS cnt FROM ${tbl('reglas_aprobacion')} WHERE area_id = ?`, [numId]);
      const [[notifRow]] = await conn.query(`SELECT COUNT(*) AS cnt FROM ${tbl('usuario_notificadores')} WHERE area_id = ?`, [numId]);

      const reasons = [];
      if (solRow.cnt > 0) reasons.push(`${solRow.cnt} solicitud(es)`);
      if (usrRow.cnt > 0) reasons.push(`${usrRow.cnt} usuario(s)`);
      if (ruleRow.cnt > 0) reasons.push(`${ruleRow.cnt} regla(s) de aprobación`);
      if (notifRow.cnt > 0) reasons.push(`${notifRow.cnt} asociación(es) de notificación`);

      if (reasons.length > 0) {
        const err = new Error(`No se puede eliminar el área "${existing.nombre}" porque está en uso en: ${reasons.join(', ')}.`);
        err.statusCode = 409;
        throw err;
      }

      try {
        const [res] = await conn.query(`DELETE FROM ${tbl('areas')} WHERE id = ?`, [numId]);
        return res.affectedRows > 0;
      } catch (dbErr) {
        if (dbErr?.code === 'ER_ROW_IS_REFERENCED_2' || dbErr?.code === 'ER_ROW_IS_REFERENCED') {
          const err = new Error(`No se puede eliminar el área "${existing.nombre}" porque posee referencias activas.`);
          err.statusCode = 409;
          throw err;
        }
        throw dbErr;
      }
    });
  }

  async createTipoSolicitud(data, actorEmail) {
    return withActorConnection(actorEmail, async (conn) => {
      const [res] = await conn.query(
        `INSERT INTO ${tbl('tipos_solicitud')}
           (codigo, nombre, categoria, descripcion, esquema_campos_json, workflow_id, sla_horas_objetivo, requiere_aprobacion_default, activo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [
          String(data.codigo).toUpperCase().trim(),
          data.nombre,
          data.categoria || 'soporte',
          data.descripcion || '',
          JSON.stringify(data.esquema_campos_json || []),
          Number(data.workflow_id || 1),
          Number(data.sla_horas_objetivo || 24),
          data.requiere_aprobacion_default ? 1 : 0
        ]
      );
      const [rows] = await conn.query(`SELECT * FROM ${tbl('tipos_solicitud')} WHERE id = ?`, [res.insertId]);
      return { ...rows[0], esquema_campos_json: parseJsonSafe(rows[0].esquema_campos_json, []) };
    });
  }

  async updateTipoSolicitud(id, patch, actorEmail) {
    return withActorConnection(actorEmail, async (conn) => {
      const fields = [];
      const values = [];
      if (patch.nombre !== undefined) { fields.push('nombre = ?'); values.push(patch.nombre); }
      if (patch.descripcion !== undefined) { fields.push('descripcion = ?'); values.push(patch.descripcion); }
      if (patch.categoria !== undefined) { fields.push('categoria = ?'); values.push(patch.categoria); }
      if (patch.sla_horas_objetivo !== undefined) { fields.push('sla_horas_objetivo = ?'); values.push(Number(patch.sla_horas_objetivo)); }
      if (patch.requiere_aprobacion_default !== undefined) { fields.push('requiere_aprobacion_default = ?'); values.push(patch.requiere_aprobacion_default ? 1 : 0); }
      if (patch.esquema_campos_json !== undefined) { fields.push('esquema_campos_json = ?'); values.push(JSON.stringify(patch.esquema_campos_json)); }
      if (patch.activo !== undefined) { fields.push('activo = ?'); values.push(patch.activo ? 1 : 0); }
      if (fields.length > 0) {
        values.push(Number(id));
        await conn.query(`UPDATE ${tbl('tipos_solicitud')} SET ${fields.join(', ')} WHERE id = ?`, values);
      }
      const [rows] = await conn.query(`SELECT * FROM ${tbl('tipos_solicitud')} WHERE id = ?`, [Number(id)]);
      if (!rows[0]) return null;
      return { ...rows[0], esquema_campos_json: parseJsonSafe(rows[0].esquema_campos_json, []) };
    });
  }

  async deleteTipoSolicitud(id, actorEmail) {
    const numId = Number(id);
    return withActorConnection(actorEmail, async (conn) => {
      const [[existing]] = await conn.query(`SELECT id, nombre FROM ${tbl('tipos_solicitud')} WHERE id = ?`, [numId]);
      if (!existing) return false;

      const [[solRow]] = await conn.query(`SELECT COUNT(*) AS cnt FROM ${tbl('solicitudes')} WHERE tipo_solicitud_id = ?`, [numId]);
      const [[ruleRow]] = await conn.query(`SELECT COUNT(*) AS cnt FROM ${tbl('reglas_aprobacion')} WHERE tipo_solicitud_id = ?`, [numId]);

      const reasons = [];
      if (solRow.cnt > 0) reasons.push(`${solRow.cnt} solicitud(es)`);
      if (ruleRow.cnt > 0) reasons.push(`${ruleRow.cnt} regla(s) de aprobación`);

      if (reasons.length > 0) {
        const err = new Error(`No se puede eliminar el tipo "${existing.nombre}" porque está en uso en: ${reasons.join(', ')}.`);
        err.statusCode = 409;
        throw err;
      }

      try {
        const [res] = await conn.query(`DELETE FROM ${tbl('tipos_solicitud')} WHERE id = ?`, [numId]);
        return res.affectedRows > 0;
      } catch (dbErr) {
        if (dbErr?.code === 'ER_ROW_IS_REFERENCED_2' || dbErr?.code === 'ER_ROW_IS_REFERENCED') {
          const err = new Error(`No se puede eliminar el tipo "${existing.nombre}" porque posee referencias activas.`);
          err.statusCode = 409;
          throw err;
        }
        throw dbErr;
      }
    });
  }

  _validateFieldKey(fieldKey) {
    if (!/^[a-zA-Z0-9_]+$/.test(String(fieldKey || ''))) {
      const err = new Error('Identificador de campo inválido.');
      err.statusCode = 400;
      throw err;
    }
    return `$.${fieldKey}`;
  }

  async addTipoCampoOption(tipoId, fieldKey, value, actorEmail) {
    this._validateFieldKey(fieldKey);
    const numId = Number(tipoId);
    const cleanVal = String(value || '').trim();
    return withActorConnection(actorEmail, async (conn) => {
      const [rows] = await conn.query(`SELECT * FROM ${tbl('tipos_solicitud')} WHERE id = ?`, [numId]);
      if (!rows[0]) {
        const err = new Error('Tipo de solicitud no encontrado.');
        err.statusCode = 404;
        throw err;
      }
      const schema = parseJsonSafe(rows[0].esquema_campos_json, []);
      const field = schema.find((f) => f.key === fieldKey && f.type === 'select');
      if (!field) {
        const err = new Error('Campo de lista desplegable no encontrado.');
        err.statusCode = 404;
        throw err;
      }
      const options = Array.isArray(field.options) ? [...field.options] : [];
      if (options.some((o) => String(o).trim().toLowerCase() === cleanVal.toLowerCase())) {
        const err = new Error(`La opción "${cleanVal}" ya existe en esta lista.`);
        err.statusCode = 409;
        throw err;
      }
      options.push(cleanVal);
      field.options = options;
      await conn.query(`UPDATE ${tbl('tipos_solicitud')} SET esquema_campos_json = ? WHERE id = ?`, [JSON.stringify(schema), numId]);
      const [updated] = await conn.query(`SELECT * FROM ${tbl('tipos_solicitud')} WHERE id = ?`, [numId]);
      return { ...updated[0], esquema_campos_json: parseJsonSafe(updated[0].esquema_campos_json, []) };
    });
  }

  async updateTipoCampoOption(tipoId, fieldKey, oldValue, newValue, actorEmail) {
    const jsonPath = this._validateFieldKey(fieldKey);
    const numId = Number(tipoId);
    const cleanNew = String(newValue || '').trim();
    return withActorConnection(actorEmail, async (conn) => {
      const [rows] = await conn.query(`SELECT * FROM ${tbl('tipos_solicitud')} WHERE id = ?`, [numId]);
      if (!rows[0]) {
        const err = new Error('Tipo de solicitud no encontrado.');
        err.statusCode = 404;
        throw err;
      }
      const schema = parseJsonSafe(rows[0].esquema_campos_json, []);
      const field = schema.find((f) => f.key === fieldKey && f.type === 'select');
      if (!field) {
        const err = new Error('Campo de lista desplegable no encontrado.');
        err.statusCode = 404;
        throw err;
      }
      const options = Array.isArray(field.options) ? [...field.options] : [];
      const idx = options.findIndex((o) => o === oldValue);
      if (idx === -1) {
        const err = new Error(`La opción "${oldValue}" no existe en esta lista.`);
        err.statusCode = 404;
        throw err;
      }
      if (options.some((o, i) => i !== idx && String(o).trim().toLowerCase() === cleanNew.toLowerCase())) {
        const err = new Error(`Ya existe una opción llamada "${cleanNew}" en esta lista.`);
        err.statusCode = 409;
        throw err;
      }
      options[idx] = cleanNew;
      field.options = options;

      await conn.query(`UPDATE ${tbl('tipos_solicitud')} SET esquema_campos_json = ? WHERE id = ?`, [JSON.stringify(schema), numId]);
      await conn.query(
        `UPDATE ${tbl('solicitudes')}
         SET datos_dinamicos_json = JSON_SET(datos_dinamicos_json, ?, ?)
         WHERE tipo_solicitud_id = ? AND JSON_UNQUOTE(JSON_EXTRACT(datos_dinamicos_json, ?)) = ?`,
        [jsonPath, cleanNew, numId, jsonPath, oldValue]
      );
      const [updated] = await conn.query(`SELECT * FROM ${tbl('tipos_solicitud')} WHERE id = ?`, [numId]);
      return { ...updated[0], esquema_campos_json: parseJsonSafe(updated[0].esquema_campos_json, []) };
    }, { transactional: true });
  }

  async deleteTipoCampoOption(tipoId, fieldKey, value, actorEmail) {
    const jsonPath = this._validateFieldKey(fieldKey);
    const numId = Number(tipoId);
    return withActorConnection(actorEmail, async (conn) => {
      const [rows] = await conn.query(`SELECT * FROM ${tbl('tipos_solicitud')} WHERE id = ?`, [numId]);
      if (!rows[0]) {
        const err = new Error('Tipo de solicitud no encontrado.');
        err.statusCode = 404;
        throw err;
      }
      const schema = parseJsonSafe(rows[0].esquema_campos_json, []);
      const field = schema.find((f) => f.key === fieldKey && f.type === 'select');
      if (!field) {
        const err = new Error('Campo de lista desplegable no encontrado.');
        err.statusCode = 404;
        throw err;
      }
      const options = Array.isArray(field.options) ? [...field.options] : [];
      if (!options.includes(value)) {
        const err = new Error(`La opción "${value}" no existe en esta lista.`);
        err.statusCode = 404;
        throw err;
      }

      const [[usageRow]] = await conn.query(
        `SELECT COUNT(*) AS cnt FROM ${tbl('solicitudes')}
         WHERE tipo_solicitud_id = ? AND JSON_UNQUOTE(JSON_EXTRACT(datos_dinamicos_json, ?)) = ?`,
        [numId, jsonPath, value]
      );
      if (usageRow.cnt > 0) {
        const err = new Error(
          `No se puede eliminar la opción "${value}" porque está asignada en ${usageRow.cnt} solicitud(es).`
        );
        err.statusCode = 409;
        throw err;
      }

      field.options = options.filter((o) => o !== value);
      await conn.query(`UPDATE ${tbl('tipos_solicitud')} SET esquema_campos_json = ? WHERE id = ?`, [JSON.stringify(schema), numId]);
      const [updated] = await conn.query(`SELECT * FROM ${tbl('tipos_solicitud')} WHERE id = ?`, [numId]);
      return { ...updated[0], esquema_campos_json: parseJsonSafe(updated[0].esquema_campos_json, []) };
    });
  }

  async getConfigValue(clave) {
    const [rows] = await getPool().query(`SELECT valor_json FROM ${tbl('configuraciones')} WHERE clave = ? LIMIT 1`, [clave]);
    if (rows.length === 0) return null;
    return parseJsonSafe(rows[0].valor_json, rows[0].valor_json);
  }

  async listConfigs() {
    const [rows] = await getPool().query(`SELECT * FROM ${tbl('configuraciones')} ORDER BY categoria, clave`);
    return rows.map((r) => ({ ...r, valor_json: parseJsonSafe(r.valor_json, r.valor_json) }));
  }

  async updateConfigs(configsMap, actorUser) {
    await withActorConnection(actorUser?.email, async (conn) => {
      for (const [clave, valor] of Object.entries(configsMap || {})) {
        const categoria = clave.split('.')[0] || 'general';
        await conn.query(
          `INSERT INTO ${tbl('configuraciones')} (clave, categoria, valor_json, descripcion, actualizado_por_id)
           VALUES (?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE valor_json = VALUES(valor_json), actualizado_por_id = VALUES(actualizado_por_id)`,
          [clave, categoria, JSON.stringify(valor), clave, actorUser?.id || null]
        );
      }
    }, { transactional: true });
    return this.listConfigs();
  }

  async _fetchHydratedSolicitudes(whereSql = '1=1', params = [], orderSql = 's.id DESC') {
    const [rows] = await getPool().query(
      `SELECT s.*,
              ts.codigo AS tipo_codigo, ts.nombre AS tipo_nombre, ts.categoria AS tipo_categoria,
              cs.nombre AS categoria_nombre,
              a.nombre AS area_nombre,
              we.codigo AS estado_codigo, we.nombre AS estado_nombre, we.tipo_estado AS estado_tipo,
              we.color_hex AS estado_color, we.es_final AS estado_es_final,
              us.nombre AS solicitante_nombre, us.email AS solicitante_email,
              ua.nombre AS asignado_nombre, ua.email AS asignado_email,
              uap.nombre AS aprobador_nombre,
              sp.nombre AS sprint_nombre,
              obj.titulo AS objetivo_titulo,
              ep.codigo AS epica_codigo, ep.titulo AS epica_titulo,
              pa.codigo AS padre_codigo, pa.titulo AS padre_titulo,
              (SELECT COUNT(*) FROM ${tbl('solicitudes')} sub WHERE sub.padre_id = s.id) AS cantidad_subtareas,
              (SELECT COUNT(*) FROM ${tbl('solicitudes')} sub WHERE sub.padre_id = s.id AND sub.nivel_jerarquia = 'subtarea') AS subtareas_total,
              (SELECT COUNT(*) FROM ${tbl('solicitudes')} sub INNER JOIN ${tbl('workflow_estados')} swe ON swe.id = sub.estado_id WHERE sub.padre_id = s.id AND sub.nivel_jerarquia = 'subtarea' AND swe.es_final = 1) AS subtareas_completadas,
              (SELECT COUNT(*) FROM ${tbl('solicitud_checklist')} chk WHERE chk.solicitud_id = s.id) AS checklist_total,
              (SELECT COUNT(*) FROM ${tbl('solicitud_checklist')} chk WHERE chk.solicitud_id = s.id AND chk.completado = 1) AS checklist_completados,
              (SELECT COUNT(*) FROM ${tbl('adjuntos')} adj WHERE adj.solicitud_id = s.id) AS cantidad_adjuntos,
              (SELECT COUNT(*) FROM ${tbl('novedades')} nov WHERE nov.solicitud_id = s.id) AS cantidad_novedades,
              EXISTS(SELECT 1 FROM ${tbl('solicitud_relaciones')} sr WHERE sr.solicitud_origen_id = s.id AND sr.tipo_relacion = 'es_bloqueada_por') AS esta_bloqueada
       FROM ${tbl('solicitudes')} s
       INNER JOIN ${tbl('tipos_solicitud')} ts ON ts.id = s.tipo_solicitud_id
       LEFT JOIN ${tbl('categorias_solicitud')} cs ON cs.id = s.categoria_id
       LEFT JOIN ${tbl('areas')} a ON a.id = s.area_id
       INNER JOIN ${tbl('workflow_estados')} we ON we.id = s.estado_id
       INNER JOIN ${tbl('usuarios')} us ON us.id = s.solicitante_id
       LEFT JOIN ${tbl('usuarios')} ua ON ua.id = s.asignado_a_id
       LEFT JOIN ${tbl('usuarios')} uap ON uap.id = s.aprobado_por_id
       LEFT JOIN ${tbl('sprints')} sp ON sp.id = s.sprint_id
       LEFT JOIN ${tbl('objetivos')} obj ON obj.id = s.objetivo_id
       LEFT JOIN ${tbl('solicitudes')} ep ON ep.id = s.epica_id
       LEFT JOIN ${tbl('solicitudes')} pa ON pa.id = s.padre_id
       WHERE ${whereSql}
       ORDER BY ${orderSql}`,
      params
    );

    return rows.map((r) => ({
      ...r,
      datos_dinamicos_json: parseJsonSafe(r.datos_dinamicos_json, {}),
      requiere_aprobacion: Boolean(r.requiere_aprobacion),
      estado_es_final: Boolean(r.estado_es_final),
      esta_bloqueada: Boolean(r.esta_bloqueada)
    }));
  }

  async listSolicitudes(filters = {}, currentUser = null) {
    const clauses = ['1=1'];
    const params = [];

    if (currentUser) {
      const isSysadmin = Boolean(currentUser.es_sysadmin || currentUser.roles?.includes('sysadmin'));
      const isGerencia = Boolean(currentUser.es_gerencia || currentUser.roles?.includes('gerencia'));
      const isAgileOnlyQuery = Boolean(
        String(filters.solo_planificables) === '1' ||
        filters.solo_planificables === true ||
        ['epica', 'tarea', 'subtarea'].includes(filters.nivel_jerarquia)
      );

      if (isSysadmin || isGerencia) {
        if (filters.equipo_sistemas === 'hardware' || filters.equipo_sistemas === 'software') {
          if (isAgileOnlyQuery) {
            clauses.push('s.equipo_sistemas = ?');
            params.push(filters.equipo_sistemas);
          } else {
            clauses.push("(s.equipo_sistemas = ? OR (s.equipo_sistemas = 'sin_clasificar' AND s.nivel_jerarquia = 'solicitud'))");
            params.push(filters.equipo_sistemas);
          }
        } else if (filters.equipo_sistemas === 'sin_clasificar') {
          clauses.push("s.equipo_sistemas = 'sin_clasificar'");
        }
      } else if (currentUser.es_equipo_sistemas) {
        const userTeam = currentUser.equipo_sistemas || resolveUserTeam(currentUser.roles) || 'software';
        if (filters.solo_mi_equipo) {
          clauses.push("(s.equipo_sistemas = ? OR (s.equipo_sistemas = 'sin_clasificar' AND s.nivel_jerarquia = 'solicitud'))");
          params.push(userTeam);
        } else {
          clauses.push("(s.equipo_sistemas = ? OR (s.equipo_sistemas = 'sin_clasificar' AND s.nivel_jerarquia = 'solicitud') OR s.solicitante_id = ? OR s.creado_por_id = ?)");
          params.push(userTeam, currentUser.id, currentUser.id);
          if (filters.equipo_sistemas === 'hardware' || filters.equipo_sistemas === 'software') {
            if (isAgileOnlyQuery || filters.equipo_sistemas !== userTeam) {
              clauses.push('s.equipo_sistemas = ?');
              params.push(filters.equipo_sistemas);
            }
          } else if (filters.equipo_sistemas === 'sin_clasificar') {
            clauses.push("s.equipo_sistemas = 'sin_clasificar'");
          }
        }
      } else {
        const subIds = currentUser.es_lider ? await this.getSubordinateIdsForLeader(currentUser.id) : [];
        const subClauses = [
          's.solicitante_id = ?',
          's.creado_por_id = ?',
          `EXISTS(SELECT 1 FROM ${tbl('solicitud_seguidores')} ss WHERE ss.solicitud_id = s.id AND ss.usuario_id = ?)`,
          `EXISTS(SELECT 1 FROM ${tbl('solicitud_autorizadores')} sa WHERE sa.solicitud_id = s.id AND sa.usuario_id = ?)`
        ];
        params.push(currentUser.id, currentUser.id, currentUser.id, currentUser.id);
        if (subIds.length > 0) {
          subClauses.push(`s.solicitante_id IN (${subIds.map(() => '?').join(',')})`);
          params.push(...subIds);
        }
        if (currentUser.es_lider && currentUser.area_id) {
          subClauses.push('s.area_id = ?');
          params.push(currentUser.area_id);
        }
        clauses.push(`(${subClauses.join(' OR ')})`);
      }
    } else if (filters.equipo_sistemas === 'hardware' || filters.equipo_sistemas === 'software') {
      clauses.push('s.equipo_sistemas = ?');
      params.push(filters.equipo_sistemas);
    }

    if (filters.vista === 'mias' && currentUser) {
      clauses.push('(s.solicitante_id = ? OR s.asignado_a_id = ?)');
      params.push(currentUser.id, currentUser.id);
    } else if (filters.vista === 'backlog') {
      clauses.push('s.sprint_id IS NULL');
    } else if (filters.vista === 'aprobaciones') {
      clauses.push("s.estado_aprobacion = 'pendiente'");
    }

    if (filters.q) {
      clauses.push('(s.codigo LIKE ? OR s.titulo LIKE ? OR s.descripcion LIKE ?)');
      const like = `%${filters.q}%`;
      params.push(like, like, like);
    }
    if (filters.nivel_jerarquia) { clauses.push('s.nivel_jerarquia = ?'); params.push(filters.nivel_jerarquia); }
    if (filters.niveles) {
      const allowedNiveles = String(filters.niveles).split(',').map((v) => v.trim()).filter((v) => ['solicitud', 'epica', 'tarea', 'subtarea'].includes(v));
      if (allowedNiveles.length > 0) {
        clauses.push(`s.nivel_jerarquia IN (${allowedNiveles.map(() => '?').join(',')})`);
        params.push(...allowedNiveles);
      }
    }
    if (String(filters.solo_planificables) === '1' || filters.solo_planificables === true) {
      clauses.push("s.nivel_jerarquia IN ('epica', 'tarea')");
    }
    if (filters.estado_id) { clauses.push('s.estado_id = ?'); params.push(Number(filters.estado_id)); }
    if (filters.tipo_solicitud_id) { clauses.push('s.tipo_solicitud_id = ?'); params.push(Number(filters.tipo_solicitud_id)); }
    if (filters.area_id) { clauses.push('s.area_id = ?'); params.push(Number(filters.area_id)); }
    if (filters.asignado_a_id === 'none' || filters.asignado_a_id === 'unassigned') {
      clauses.push('s.asignado_a_id IS NULL');
    } else if (filters.asignado_a_id) {
      clauses.push('s.asignado_a_id = ?');
      params.push(Number(filters.asignado_a_id));
    }
    if (filters.sprint_id === 'none' || filters.sprint_id === 'sin_sprint') { clauses.push('s.sprint_id IS NULL'); }
    else if (filters.sprint_id) { clauses.push('s.sprint_id = ?'); params.push(Number(filters.sprint_id)); }
    if (filters.epica_id) { clauses.push('s.epica_id = ?'); params.push(Number(filters.epica_id)); }
    if (filters.prioridad_usuario) { clauses.push('s.prioridad_usuario = ?'); params.push(filters.prioridad_usuario); }
    if (filters.prioridad_sistemas) { clauses.push('s.prioridad_sistemas = ?'); params.push(filters.prioridad_sistemas); }
    if (filters.estado_aprobacion) { clauses.push('s.estado_aprobacion = ?'); params.push(filters.estado_aprobacion); }
    if (filters.categoria) { clauses.push('ts.categoria = ?'); params.push(filters.categoria); }
    if (filters.desde) { clauses.push('s.creado_en >= ?'); params.push(`${filters.desde} 00:00:00`); }
    if (filters.hasta) { clauses.push('s.creado_en <= ?'); params.push(`${filters.hasta} 23:59:59`); }

    const orderSql = filters.ordenar_por === 'backlog'
      ? 's.orden_backlog ASC, s.id DESC'
      : 's.creado_en DESC, s.id DESC';
    const items = await this._fetchHydratedSolicitudes(clauses.join(' AND '), params, orderSql);
    if (items.length === 0) return [];

    const includeNovs = filters.incluir_novedades !== '0' && filters.incluir_novedades !== false;
    if (!includeNovs) return items;

    const pool = getPool();
    const solIds = items.map((s) => s.id);
    const solPlaceholders = solIds.map(() => '?').join(',');
    const canSeeInternal = Boolean(currentUser?.es_equipo_sistemas);
    const visSql = canSeeInternal ? '' : "AND n.visibilidad = 'publica'";

    const [novRows] = await pool.query(
      `SELECT n.*, u.nombre AS autor_nombre, u.email AS autor_email
       FROM ${tbl('novedades')} n
       INNER JOIN ${tbl('usuarios')} u ON u.id = n.autor_id
       WHERE n.solicitud_id IN (${solPlaceholders}) ${visSql}
       ORDER BY n.creado_en ASC, n.id ASC`,
      solIds
    );

    const novsBySol = new Map();
    for (const n of novRows) {
      if (!novsBySol.has(n.solicitud_id)) novsBySol.set(n.solicitud_id, []);
      novsBySol.get(n.solicitud_id).push(n);
    }

    const latestNovIds = [];
    for (const list of novsBySol.values()) {
      for (const n of list.slice(-2)) {
        latestNovIds.push(n.id);
      }
    }

    const adjByNov = new Map();
    if (latestNovIds.length > 0) {
      const adjPlaceholders = latestNovIds.map(() => '?').join(',');
      const [adjRows] = await pool.query(
        `SELECT a.id, a.solicitud_id, a.novedad_id, a.es_inline, a.nombre_original, a.nombre_almacenado,
                a.mime_type, a.extension, a.tamano_bytes, a.sha256_hash, a.storage_driver,
                a.remote_url, a.remote_path, a.subido_por_id, a.creado_en, u.nombre AS subido_por_nombre
         FROM ${tbl('adjuntos')} a
         INNER JOIN ${tbl('usuarios')} u ON u.id = a.subido_por_id
         WHERE a.novedad_id IN (${adjPlaceholders})
         ORDER BY a.id ASC`,
        latestNovIds
      );
      for (const a of adjRows) {
        if (!adjByNov.has(a.novedad_id)) adjByNov.set(a.novedad_id, []);
        adjByNov.get(a.novedad_id).push({ ...a, es_inline: Boolean(a.es_inline) });
      }
    }

    const [relRows] = await pool.query(
      `SELECT sr.*, d.codigo AS destino_codigo, d.titulo AS destino_titulo,
              d.solicitante_id AS dest_solicitante_id, d.creado_por_id AS dest_creado_por_id, d.area_id AS dest_area_id,
              we.nombre AS destino_estado_nombre, we.color_hex AS destino_estado_color
       FROM ${tbl('solicitud_relaciones')} sr
       INNER JOIN ${tbl('solicitudes')} d ON d.id = sr.solicitud_destino_id
       INNER JOIN ${tbl('workflow_estados')} we ON we.id = d.estado_id
       WHERE sr.solicitud_origen_id IN (${solPlaceholders})
       ORDER BY sr.id ASC`,
      solIds
    );
    const isRelFullViewer = !currentUser || Boolean(
      currentUser.es_equipo_sistemas ||
      currentUser.es_gerencia ||
      currentUser.es_sysadmin ||
      currentUser.roles?.includes('sysadmin') ||
      currentUser.roles?.includes('gerencia')
    );
    const subIdsForRelList = !isRelFullViewer && currentUser?.es_lider
      ? new Set(await this.getSubordinateIdsForLeader(currentUser.id))
      : new Set();
    let followedDestSet = new Set();
    if (!isRelFullViewer && relRows.length > 0) {
      const destIds = Array.from(new Set(relRows.map((r) => r.solicitud_destino_id)));
      const [segDestRows] = await pool.query(
        `SELECT solicitud_id FROM ${tbl('solicitud_seguidores')}
         WHERE usuario_id = ? AND solicitud_id IN (${destIds.map(() => '?').join(',')})`,
        [currentUser.id, ...destIds]
      );
      followedDestSet = new Set(segDestRows.map((r) => Number(r.solicitud_id)));
    }
    const relsBySol = new Map();
    for (const r of relRows) {
      const puedeVer = Boolean(
        isRelFullViewer ||
        r.dest_solicitante_id === currentUser.id ||
        r.dest_creado_por_id === currentUser.id ||
        (currentUser.es_lider && currentUser.area_id && r.dest_area_id === currentUser.area_id) ||
        subIdsForRelList.has(r.dest_solicitante_id) ||
        followedDestSet.has(Number(r.solicitud_destino_id))
      );
      const cleanRel = {
        id: r.id,
        solicitud_origen_id: r.solicitud_origen_id,
        solicitud_destino_id: r.solicitud_destino_id,
        tipo_relacion: r.tipo_relacion,
        destino_codigo: r.destino_codigo,
        destino_titulo: r.destino_titulo,
        destino_estado_nombre: r.destino_estado_nombre,
        destino_estado_color: r.destino_estado_color,
        puede_ver_destino: puedeVer
      };
      if (!relsBySol.has(r.solicitud_origen_id)) relsBySol.set(r.solicitud_origen_id, []);
      relsBySol.get(r.solicitud_origen_id).push(cleanRel);
    }

    return items.map((s) => {
      const list = novsBySol.get(s.id) || [];
      return {
        ...s,
        relaciones: relsBySol.get(s.id) || [],
        cantidad_novedades: list.length,
        ultimas_novedades: list.slice(-2).map((n) => ({
          ...n,
          adjuntos: adjByNov.get(n.id) || []
        }))
      };
    });
  }

  async createSolicitud(data, currentUser) {
    const nivel = data.nivel_jerarquia || 'solicitud';
    let resolvedEpicaId = data.epica_id || null;

    if (nivel === 'subtarea') {
      if (!data.padre_id) {
        const err = new Error('Para crear una subtarea debés asociarla a una tarea existente.');
        err.statusCode = 400;
        throw err;
      }
      const padre = await this.getSolicitudById(data.padre_id, currentUser);
      if (!padre) {
        const err = new Error('La tarea padre seleccionada no existe.');
        err.statusCode = 404;
        throw err;
      }
      if (padre.nivel_jerarquia !== 'tarea') {
        const err = new Error('Una subtarea solo puede asociarse a una solicitud de nivel Tarea.');
        err.statusCode = 400;
        throw err;
      }
      if (padre.estado_es_final) {
        const err = new Error('No se puede crear una subtarea bajo una tarea que ya está cerrada.');
        err.statusCode = 400;
        throw err;
      }
      if (!resolvedEpicaId && padre.epica_id) {
        resolvedEpicaId = padre.epica_id;
      }
    }

    const pool = getPool();
    let tipo = null;
    if (data.tipo_solicitud_id) {
      const [[found]] = await pool.query(`SELECT * FROM ${tbl('tipos_solicitud')} WHERE id = ? LIMIT 1`, [Number(data.tipo_solicitud_id)]);
      tipo = found;
    } else {
      const [[fallback]] = await pool.query(
        `SELECT * FROM ${tbl('tipos_solicitud')} WHERE activo = 1 AND codigo NOT IN ('EPICA','TAREA','SUBTAREA') ORDER BY id ASC LIMIT 1`
      );
      tipo = fallback;
    }
    if (!tipo) {
      const err = new Error('Tipo de solicitud inválido.');
      err.statusCode = 400;
      throw err;
    }

    let areaId = data.area_id ?? currentUser.area_id ?? null;
    if (!data.area_id && data.area_nombre && String(data.area_nombre).trim()) {
      const cleanName = String(data.area_nombre).trim();
      const [existingAreas] = await pool.query(
        `SELECT id FROM ${tbl('areas')} WHERE LOWER(nombre) = LOWER(?) LIMIT 1`,
        [cleanName]
      );
      if (existingAreas.length > 0) {
        areaId = existingAreas[0].id;
      } else {
        const baseCode = cleanName
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-zA-Z0-9]+/g, '_')
          .replace(/^_+|_+$/g, '')
          .toUpperCase()
          .slice(0, 28) || 'AREA';
        let finalCode = baseCode;
        let suffix = 1;
        // Garantizar código único incluso si ya existe un área con prefijo similar
        while (true) {
          const [codeRows] = await pool.query(`SELECT id FROM ${tbl('areas')} WHERE codigo = ? LIMIT 1`, [finalCode]);
          if (codeRows.length === 0) break;
          suffix += 1;
          finalCode = `${baseCode.slice(0, 24)}_${suffix}`;
        }
        const createdArea = await this.createArea({ codigo: finalCode, nombre: cleanName }, currentUser.email);
        areaId = createdArea.id;
      }
    }
    const baseRole = currentUser.rol_base || resolveBaseRole(currentUser.roles);
    let evalAprob = { requiere_aprobacion: false, aprobadores_ids: [] };
    if (baseRole === 'solicitante') {
      const ruleEval = await this.evaluateApprovalRequirement({
        usuarioId: currentUser.id,
        areaId,
        tipoSolicitudId: tipo.id
      });
      evalAprob = {
        requiere_aprobacion: true,
        aprobadores_ids: ruleEval.aprobadores_ids || []
      };
    }

    const equipoSistemas = inferEquipoSistemas(tipo, data, currentUser);

    const [estadosWf] = await pool.query(
      `SELECT * FROM ${tbl('workflow_estados')} WHERE workflow_id = ? ORDER BY orden ASC`,
      [tipo.workflow_id]
    );
    const estadoInicial = evalAprob.requiere_aprobacion
      ? (estadosWf.find((e) => e.codigo === 'PEND_APROBACION') || estadosWf[0])
      : (estadosWf.find((e) => e.es_inicial) || estadosWf[0]);

    const prefijoObj = await this.getConfigValue('general.auto_asignar_codigo_prefijo');
    const prefijo = prefijoObj?.valor || 'DY';
    const slaConfig = await this.getConfigValue('sla.horas_por_prioridad');
    const prioSistemas = currentUser.es_equipo_sistemas ? (data.prioridad_sistemas || data.prioridad_usuario) : null;
    const slaHours = prioSistemas && slaConfig?.[prioSistemas]
      ? Number(slaConfig[prioSistemas])
      : Number(tipo.sla_horas_objetivo || 24);
    const fechaSla = new Date(Date.now() + slaHours * 3600 * 1000);
    const notificadores = await this.getNotificadoresForUser(currentUser.id);

    const newId = await withActorConnection(currentUser.email, async (conn) => {
      const tempCode = `TMP-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const [res] = await conn.query(
        `INSERT INTO ${tbl('solicitudes')}
           (codigo, equipo_sistemas, modalidad, nivel_jerarquia, padre_id, epica_id, tipo_solicitud_id, categoria_id, area_id,
            solicitante_id, asignado_a_id, creado_por_id, sprint_id, objetivo_id, workflow_id, estado_id,
            titulo, descripcion, datos_dinamicos_json, prioridad_usuario, prioridad_sistemas, justificacion_prioridad,
            requiere_aprobacion, estado_aprobacion, fecha_necesidad, fecha_limite_sla, estimacion_horas,
            solucion_propuesta, clonada_desde_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          tempCode,
          equipoSistemas,
          data.modalidad || null,
          nivel,
          data.padre_id || null,
          resolvedEpicaId,
          tipo.id,
          data.categoria_id || null,
          areaId,
          currentUser.id,
          data.asignado_a_id || null,
          currentUser.id,
          data.sprint_id || null,
          data.objetivo_id || null,
          tipo.workflow_id,
          estadoInicial.id,
          data.titulo,
          sanitizeRichHtml(data.descripcion),
          JSON.stringify(data.datos_dinamicos_json || {}),
          data.prioridad_usuario || 'media',
          prioSistemas,
          currentUser.es_equipo_sistemas ? (data.justificacion_prioridad || null) : null,
          evalAprob.requiere_aprobacion ? 1 : 0,
          evalAprob.requiere_aprobacion ? 'pendiente' : 'no_requerida',
          data.fecha_necesidad || null,
          fechaSla,
          data.estimacion_horas ?? null,
          data.solucion_propuesta || null,
          data.clonada_desde_id || null
        ]
      );

      const finalCode = `${prefijo}-${String(res.insertId).padStart(4, '0')}`;
      await conn.query(`UPDATE ${tbl('solicitudes')} SET codigo = ? WHERE id = ?`, [finalCode, res.insertId]);

      if (data.objetivo_id) {
        await conn.query(`INSERT IGNORE INTO ${tbl('objetivo_solicitudes')} (objetivo_id, solicitud_id) VALUES (?, ?)`, [Number(data.objetivo_id), res.insertId]);
      }

      const segIds = new Set([...(data.seguidores_ids || []), ...evalAprob.aprobadores_ids, ...notificadores.map((n) => n.notificado_usuario_id)]);
      for (const uid of segIds) {
        const motivo = evalAprob.aprobadores_ids.includes(uid) ? 'aprobador' : 'notificador_automatico';
        await conn.query(`INSERT IGNORE INTO ${tbl('solicitud_seguidores')} (solicitud_id, usuario_id, motivo) VALUES (?, ?, ?)`, [res.insertId, uid, motivo]);
      }

      return res.insertId;
    }, { transactional: true });

    const [hydrated] = await this._fetchHydratedSolicitudes('s.id = ?', [newId]);
    return { solicitud: hydrated, notificadores };
  }

  async findSolicitudByCodigo(codigo) {
    const clean = String(codigo || '').trim().toUpperCase();
    if (!clean) return null;
    const [hydrated] = await this._fetchHydratedSolicitudes('UPPER(s.codigo) = ?', [clean]);
    return hydrated || null;
  }

  async getSolicitudById(id, currentUser = null) {
    const [hydrated] = await this._fetchHydratedSolicitudes('s.id = ?', [Number(id)]);
    if (!hydrated) return null;

    const pool = getPool();
    const [segRows] = await pool.query(
      `SELECT ss.*, u.nombre, u.email
       FROM ${tbl('solicitud_seguidores')} ss
       INNER JOIN ${tbl('usuarios')} u ON u.id = ss.usuario_id
       WHERE ss.solicitud_id = ?`,
      [Number(id)]
    );

    if (currentUser) {
      const isSysadmin = Boolean(currentUser.es_sysadmin || currentUser.roles?.includes('sysadmin'));
      const isGerencia = Boolean(currentUser.es_gerencia || currentUser.roles?.includes('gerencia'));
      if (!isSysadmin && !isGerencia) {
        if (currentUser.es_equipo_sistemas) {
          const userTeam = currentUser.equipo_sistemas || resolveUserTeam(currentUser.roles) || 'software';
          const isFollower = segRows.some((seg) => seg.usuario_id === currentUser.id);
          const allowed =
            (hydrated.equipo_sistemas || 'software') === userTeam ||
            hydrated.equipo_sistemas === 'sin_clasificar' ||
            hydrated.solicitante_id === currentUser.id ||
            hydrated.creado_por_id === currentUser.id ||
            isFollower;
          if (!allowed) {
            const err = new Error('No tenés permisos para visualizar esta solicitud.');
            err.statusCode = 403;
            throw err;
          }
        } else {
          const subIds = currentUser.es_lider ? await this.getSubordinateIdsForLeader(currentUser.id) : [];
          const isFollower = segRows.some((seg) => seg.usuario_id === currentUser.id);
          const allowed =
            hydrated.solicitante_id === currentUser.id ||
            hydrated.creado_por_id === currentUser.id ||
            subIds.includes(hydrated.solicitante_id) ||
            (currentUser.es_lider && currentUser.area_id && hydrated.area_id === currentUser.area_id) ||
            isFollower;
          if (!allowed) {
            const err = new Error('No tenés permisos para visualizar esta solicitud.');
            err.statusCode = 403;
            throw err;
          }
        }
      }
    }

    const subtareas = await this._fetchHydratedSolicitudes("s.padre_id = ? OR (? = 'epica' AND s.epica_id = ?)", [hydrated.id, hydrated.nivel_jerarquia, hydrated.id]);
    const [relacionesRaw] = await pool.query(
      `SELECT sr.*, d.codigo AS destino_codigo, d.titulo AS destino_titulo,
              d.solicitante_id AS dest_solicitante_id, d.creado_por_id AS dest_creado_por_id, d.area_id AS dest_area_id,
              we.nombre AS destino_estado_nombre, we.color_hex AS destino_estado_color
       FROM ${tbl('solicitud_relaciones')} sr
       INNER JOIN ${tbl('solicitudes')} d ON d.id = sr.solicitud_destino_id
       INNER JOIN ${tbl('workflow_estados')} we ON we.id = d.estado_id
       WHERE sr.solicitud_origen_id = ?`,
      [hydrated.id]
    );
    const isRelFullViewer = !currentUser || Boolean(
      currentUser.es_equipo_sistemas ||
      currentUser.es_gerencia ||
      currentUser.es_sysadmin ||
      currentUser.roles?.includes('sysadmin') ||
      currentUser.roles?.includes('gerencia')
    );
    const subIdsForRel = !isRelFullViewer && currentUser?.es_lider
      ? new Set(await this.getSubordinateIdsForLeader(currentUser.id))
      : new Set();
    let followedDestSet = new Set();
    if (!isRelFullViewer && relacionesRaw.length > 0) {
      const destIds = Array.from(new Set(relacionesRaw.map((r) => r.solicitud_destino_id)));
      const [segDest] = await pool.query(
        `SELECT solicitud_id FROM ${tbl('solicitud_seguidores')}
         WHERE usuario_id = ? AND solicitud_id IN (${destIds.map(() => '?').join(',')})`,
        [currentUser.id, ...destIds]
      );
      followedDestSet = new Set(segDest.map((r) => Number(r.solicitud_id)));
    }
    const relaciones = relacionesRaw.map((r) => ({
      id: r.id,
      solicitud_origen_id: r.solicitud_origen_id,
      solicitud_destino_id: r.solicitud_destino_id,
      tipo_relacion: r.tipo_relacion,
      creado_por_id: r.creado_por_id,
      creado_en: r.creado_en,
      destino_codigo: r.destino_codigo,
      destino_titulo: r.destino_titulo,
      destino_estado_nombre: r.destino_estado_nombre,
      destino_estado_color: r.destino_estado_color,
      puede_ver_destino: Boolean(
        isRelFullViewer ||
        r.dest_solicitante_id === currentUser.id ||
        r.dest_creado_por_id === currentUser.id ||
        (currentUser.es_lider && currentUser.area_id && r.dest_area_id === currentUser.area_id) ||
        subIdsForRel.has(r.dest_solicitante_id) ||
        followedDestSet.has(Number(r.solicitud_destino_id))
      )
    }));

    const visFilter = currentUser && !currentUser.es_equipo_sistemas ? "AND n.visibilidad = 'publica'" : '';
    const [novs] = await pool.query(
      `SELECT n.*, u.nombre AS autor_nombre, u.email AS autor_email
       FROM ${tbl('novedades')} n
       INNER JOIN ${tbl('usuarios')} u ON u.id = n.autor_id
       WHERE n.solicitud_id = ? ${visFilter}
       ORDER BY n.creado_en ASC, n.id ASC`,
      [hydrated.id]
    );

    const [adjuntosRaw] = await pool.query(
      `SELECT a.id, a.solicitud_id, a.novedad_id, a.es_inline, a.nombre_original, a.nombre_almacenado,
              a.mime_type, a.extension, a.tamano_bytes, a.sha256_hash, a.storage_driver,
              a.remote_url, a.remote_path, a.subido_por_id, a.creado_en, u.nombre AS subido_por_nombre
       FROM ${tbl('adjuntos')} a
       INNER JOIN ${tbl('usuarios')} u ON u.id = a.subido_por_id
       WHERE a.solicitud_id = ?`,
      [hydrated.id]
    );
    const adjuntos = adjuntosRaw.map((a) => ({ ...a, es_inline: Boolean(a.es_inline) }));

    const transQuery = isWorkflowEnforced() && hydrated.nivel_jerarquia !== 'subtarea'
      ? pool.query(
          `SELECT we.*
           FROM ${tbl('workflow_transiciones')} wt
           INNER JOIN ${tbl('workflow_estados')} we ON we.id = wt.estado_destino_id
           WHERE wt.workflow_id = ? AND wt.estado_origen_id = ?
           ORDER BY we.orden ASC`,
          [hydrated.workflow_id, hydrated.estado_id]
        )
      : pool.query(
          `SELECT we.*
           FROM ${tbl('workflow_estados')} we
           WHERE we.workflow_id = ? AND we.id <> ?
           ORDER BY we.orden ASC`,
          [hydrated.workflow_id, hydrated.estado_id]
        );
    const [transiciones] = await transQuery;

    const [autorizadores] = await pool.query(
      `SELECT sa.id, sa.solicitud_id, sa.usuario_id, sa.estado, sa.comentario,
              sa.token_expira_en, sa.token_usado_en, sa.respondido_en, sa.asignado_por_id, sa.creado_en,
              u.nombre, u.email, u.es_externo
       FROM ${tbl('solicitud_autorizadores')} sa
       INNER JOIN ${tbl('usuarios')} u ON u.id = sa.usuario_id
       WHERE sa.solicitud_id = ?
       ORDER BY sa.id ASC`,
      [hydrated.id]
    );

    const [checklistRows] = await pool.query(
      `SELECT id, solicitud_id, texto, completado, orden, creado_por_id, creado_en, actualizado_en
       FROM ${tbl('solicitud_checklist')}
       WHERE solicitud_id = ?
       ORDER BY orden ASC, id ASC`,
      [hydrated.id]
    );

    return {
      ...hydrated,
      subtareas,
      checklist: checklistRows.map((c) => ({ ...c, completado: Boolean(c.completado) })),
      relaciones,
      novedades: novs.map((n) => ({ ...n, adjuntos: adjuntos.filter((a) => a.novedad_id === n.id) })),
      adjuntos,
      seguidores: segRows,
      autorizadores: autorizadores.map((a) => ({ ...a, es_externo: Boolean(a.es_externo) })),
      transiciones_permitidas: transiciones
    };
  }

  async updateSolicitud(id, patch, currentUser) {
    const [rows] = await getPool().query(`SELECT * FROM ${tbl('solicitudes')} WHERE id = ? LIMIT 1`, [Number(id)]);
    if (rows.length === 0) return null;
    const current = rows[0];

    await withActorConnection(currentUser.email, async (conn) => {
      let nextEstadoEsFinal = null;
      if (patch.estado_id !== undefined && Number(patch.estado_id) !== current.estado_id) {
        const shouldEnforce = isWorkflowEnforced() && current.nivel_jerarquia !== 'subtarea' && !currentUser.roles.includes('sysadmin');
        if (shouldEnforce) {
          const [validRows] = await conn.query(
            `SELECT 1 FROM ${tbl('workflow_transiciones')} WHERE workflow_id = ? AND estado_origen_id = ? AND estado_destino_id = ? LIMIT 1`,
            [current.workflow_id, current.estado_id, Number(patch.estado_id)]
          );
          if (validRows.length === 0) {
            const err = new Error('Transición de estado no permitida por el workflow configurado.');
            err.statusCode = 400;
            throw err;
          }
        }
        const [[nextEst]] = await conn.query(
          `SELECT es_final FROM ${tbl('workflow_estados')} WHERE id = ? LIMIT 1`,
          [Number(patch.estado_id)]
        );
        if (!nextEst) {
          const err = new Error('Estado destino inválido.');
          err.statusCode = 400;
          throw err;
        }
        nextEstadoEsFinal = Boolean(nextEst.es_final);
      }

      if ((patch.prioridad_sistemas !== undefined || patch.justificacion_prioridad !== undefined) && !currentUser.es_equipo_sistemas) {
        const err = new Error('Solo el equipo operativo puede definir la prioridad de gestión.');
        err.statusCode = 403;
        throw err;
      }

      if (patch.equipo_sistemas !== undefined && patch.equipo_sistemas !== current.equipo_sistemas) {
        if (!currentUser.es_equipo_sistemas) {
          const err = new Error('Solo el equipo de Sistemas puede derivar solicitudes a otro equipo.');
          err.statusCode = 403;
          throw err;
        }
        const nextTeam = patch.equipo_sistemas;
        await conn.query(`UPDATE ${tbl('solicitudes')} SET equipo_sistemas = ?, sprint_id = NULL WHERE id = ?`, [nextTeam, Number(id)]);
        patch = { ...patch, sprint_id: undefined };
        const targetAssigneeId = patch.asignado_a_id !== undefined ? patch.asignado_a_id : current.asignado_a_id;
        if (targetAssigneeId && (nextTeam === 'software' || nextTeam === 'hardware')) {
          const [roleRows] = await conn.query(
            `SELECT r.codigo FROM ${tbl('usuario_roles')} ur INNER JOIN ${tbl('roles')} r ON r.id = ur.rol_id WHERE ur.usuario_id = ?`,
            [Number(targetAssigneeId)]
          );
          const assigneeTeam = resolveUserTeam(roleRows.map((r) => r.codigo));
          if (assigneeTeam !== nextTeam) {
            await conn.query(`UPDATE ${tbl('solicitudes')} SET asignado_a_id = NULL WHERE id = ?`, [Number(id)]);
            patch = { ...patch, asignado_a_id: undefined };
          }
        }
        const currentDyn = parseJsonSafe(current.datos_dinamicos_json, {});
        if (currentDyn && typeof currentDyn === 'object' && Object.prototype.hasOwnProperty.call(currentDyn, 'equipo_destino')) {
          const nextDyn = {
            ...(patch.datos_dinamicos_json || currentDyn),
            equipo_destino: TEAMS_META[nextTeam]?.label || nextTeam
          };
          patch = { ...patch, datos_dinamicos_json: nextDyn };
        }
        await conn.query(
          `INSERT INTO ${tbl('novedades')} (solicitud_id, tipo_novedad, visibilidad, autor_id, contenido, horas_hombre, notificar_email)
           VALUES (?, 'sistema', 'publica', ?, ?, 0, 0)`,
          [
            Number(id),
            currentUser.id,
            current.equipo_sistemas === 'sin_clasificar'
              ? `Solicitud clasificada para el equipo **${TEAMS_META[nextTeam]?.label || nextTeam}**.`
              : `Solicitud derivada al equipo **${TEAMS_META[nextTeam]?.label || nextTeam}**.`
          ]
        );
      }

      const fields = [];
      const values = [];
      const simpleCols = [
        'titulo', 'descripcion', 'modalidad', 'nivel_jerarquia', 'tipo_solicitud_id', 'categoria_id', 'area_id',
        'padre_id', 'epica_id', 'sprint_id', 'objetivo_id', 'asignado_a_id',
        'estado_id', 'prioridad_usuario', 'prioridad_sistemas', 'justificacion_prioridad',
        'fecha_necesidad', 'estimacion_horas', 'solucion_propuesta', 'resumen_estado', 'orden_kanban', 'orden_backlog'
      ];
      for (const col of simpleCols) {
        if (patch[col] !== undefined) {
          fields.push(`${col} = ?`);
          values.push(col === 'descripcion' ? sanitizeRichHtml(patch[col]) : patch[col]);
        }
      }
      if (patch.datos_dinamicos_json !== undefined) {
        fields.push('datos_dinamicos_json = ?');
        values.push(JSON.stringify(patch.datos_dinamicos_json));
      }
      if (nextEstadoEsFinal !== null) {
        fields.push('cerrado_en = ?');
        values.push(nextEstadoEsFinal ? new Date() : null);
      }
      if (fields.length > 0) {
        values.push(Number(id));
        await conn.query(`UPDATE ${tbl('solicitudes')} SET ${fields.join(', ')} WHERE id = ?`, values);
      }
      if (patch.objetivo_id) {
        await conn.query(`INSERT IGNORE INTO ${tbl('objetivo_solicitudes')} (objetivo_id, solicitud_id) VALUES (?, ?)`, [Number(patch.objetivo_id), Number(id)]);
      }
      await this._flushPendingEpicClosures(conn, currentUser);
    }, { transactional: true });

    const [updated] = await this._fetchHydratedSolicitudes('s.id = ?', [Number(id)]);
    return updated;
  }

  async _flushPendingEpicClosures(conn, currentUser) {
    const [pending] = await conn.query(`SELECT epica_id, workflow_id FROM ${tbl('epica_cierre_pendiente')}`);
    for (const row of pending) {
      const [[epica]] = await conn.query(
        `SELECT s.id, s.workflow_id, we.es_final
         FROM ${tbl('solicitudes')} s
         INNER JOIN ${tbl('workflow_estados')} we ON we.id = s.estado_id
         WHERE s.id = ? AND s.nivel_jerarquia = 'epica' LIMIT 1`,
        [row.epica_id]
      );
      if (epica && !epica.es_final) {
        const [[resolvedEst]] = await conn.query(
          `SELECT id FROM ${tbl('workflow_estados')} WHERE workflow_id = ? AND codigo = 'RESUELTA' LIMIT 1`,
          [epica.workflow_id]
        );
        if (resolvedEst) {
          await conn.query(
            `UPDATE ${tbl('solicitudes')} SET estado_id = ?, cerrado_en = NOW() WHERE id = ?`,
            [resolvedEst.id, epica.id]
          );
          await conn.query(
            `INSERT INTO ${tbl('novedades')} (solicitud_id, tipo_novedad, visibilidad, autor_id, contenido, horas_hombre)
             VALUES (?, 'sistema', 'publica', ?, 'Épica cerrada automáticamente al completarse todas sus tareas asociadas.', 0)`,
            [epica.id, currentUser.id]
          );
        }
      }
      await conn.query(`DELETE FROM ${tbl('epica_cierre_pendiente')} WHERE epica_id = ?`, [row.epica_id]);
    }
  }

  async approveSolicitud(id, approved, comentario, currentUser) {
    const pool = getPool();
    const [[isAssignedAut]] = await pool.query(
      `SELECT id FROM ${tbl('solicitud_autorizadores')} WHERE solicitud_id = ? AND usuario_id = ? LIMIT 1`,
      [Number(id), Number(currentUser.id)]
    );
    const canApprove =
      currentUser.roles.includes('sysadmin') ||
      currentUser.es_gerencia ||
      currentUser.roles.includes('gerencia') ||
      currentUser.es_equipo_sistemas ||
      currentUser.es_lider ||
      Boolean(isAssignedAut);
    if (!canApprove) {
      const err = new Error('Solo Responsables, Autorizadores designados, Gerencia o equipos de Sistemas pueden aprobar o rechazar solicitudes.');
      err.statusCode = 403;
      throw err;
    }

    if (isAssignedAut) {
      const res = await this.respondAutorizadorDecision({
        solicitudId: Number(id),
        usuarioId: Number(currentUser.id),
        approved,
        comentario,
        actorUser: currentUser
      });
      return res?.solicitud || this.getSolicitudById(id, currentUser);
    }

    await withActorConnection(currentUser.email, async (conn) => {
      const [[sol]] = await conn.query(`SELECT * FROM ${tbl('solicitudes')} WHERE id = ? LIMIT 1`, [Number(id)]);
      if (!sol) return;
      if (!currentUser.es_equipo_sistemas && (sol.estado_aprobacion === 'aprobada' || sol.estado_aprobacion === 'rechazada')) {
        const estadoLabel = sol.estado_aprobacion === 'aprobada' ? 'Aprobada' : 'Rechazada';
        const err = new Error(
          `Ya determinaste un estado (${estadoLabel}) para esta solicitud. Si necesitás cambiarlo, comunicate con el equipo de Sistemas para reabrir el caso.`
        );
        err.statusCode = 409;
        throw err;
      }
      const targetCode = approved
        ? (sol.nivel_jerarquia === 'solicitud' ? 'NUEVA' : 'ANALISIS')
        : 'RECHAZADA';
      const [[nextEst]] = await conn.query(`SELECT * FROM ${tbl('workflow_estados')} WHERE workflow_id = ? AND codigo = ? LIMIT 1`, [sol.workflow_id, targetCode]);
      await conn.query(
        `UPDATE ${tbl('solicitudes')}
         SET estado_aprobacion = ?, aprobado_por_id = ?, fecha_aprobacion = NOW(),
             comentario_aprobacion = ?, estado_id = COALESCE(?, estado_id),
             cerrado_en = CASE WHEN ? = 'RECHAZADA' THEN NOW() ELSE cerrado_en END
         WHERE id = ?`,
        [approved ? 'aprobada' : 'rechazada', currentUser.id, comentario || null, nextEst?.id || null, targetCode, Number(id)]
      );
      await conn.query(
        `INSERT INTO ${tbl('novedades')} (solicitud_id, tipo_novedad, visibilidad, autor_id, contenido, horas_hombre)
         VALUES (?, 'aprobacion', 'publica', ?, ?, 0)`,
        [
          Number(id),
          currentUser.id,
          approved
            ? (sol.nivel_jerarquia === 'solicitud'
                ? `Solicitud aprobada por ${currentUser.nombre}. Queda en estado **Nueva**, pendiente de aprobación e incorporación por Sistemas.${comentario ? ` Comentario: ${comentario}` : ''}`
                : `Solicitud aprobada por ${currentUser.nombre}.${comentario ? ` Comentario: ${comentario}` : ''}`)
            : `Solicitud rechazada por ${currentUser.nombre}.${comentario ? ` Motivo: ${comentario}` : ''}`
        ]
      );
    }, { transactional: true });

    const [updated] = await this._fetchHydratedSolicitudes('s.id = ?', [Number(id)]);
    return updated;
  }

  async reabrirSolicitud(id, { comentario = '', solicitar_nueva_aprobacion = false } = {}, currentUser) {
    if (!currentUser?.es_equipo_sistemas) {
      const err = new Error('Solo integrantes del equipo de Sistemas pueden reabrir solicitudes rechazadas.');
      err.statusCode = 403;
      throw err;
    }
    const sid = Number(id);
    const autorizadoresConToken = [];
    let shouldReRequest = false;

    await withActorConnection(currentUser.email, async (conn) => {
      const [[sol]] = await conn.query(
        `SELECT s.*, we.codigo AS estado_codigo
         FROM ${tbl('solicitudes')} s
         INNER JOIN ${tbl('workflow_estados')} we ON we.id = s.estado_id
         WHERE s.id = ? LIMIT 1`,
        [sid]
      );
      if (!sol) {
        const err = new Error('Solicitud no encontrada.');
        err.statusCode = 404;
        throw err;
      }
      if (sol.estado_aprobacion !== 'rechazada' && sol.estado_codigo !== 'RECHAZADA') {
        const err = new Error('Solo se pueden reabrir solicitudes que se encuentren rechazadas.');
        err.statusCode = 400;
        throw err;
      }

      const [autRows] = await conn.query(
        `SELECT sa.id, sa.usuario_id, u.nombre, u.email, u.es_externo, u.activo
         FROM ${tbl('solicitud_autorizadores')} sa
         INNER JOIN ${tbl('usuarios')} u ON u.id = sa.usuario_id
         WHERE sa.solicitud_id = ?`,
        [sid]
      );

      shouldReRequest = Boolean(solicitar_nueva_aprobacion && autRows.length > 0);
      if (shouldReRequest) {
        const ttlDays = Math.max(1, Number(process.env.APPROVAL_TOKEN_TTL_DAYS || 7));
        const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);
        for (const row of autRows) {
          const rawToken = crypto.randomBytes(32).toString('hex');
          const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
          await conn.query(
            `UPDATE ${tbl('solicitud_autorizadores')}
             SET estado = 'pendiente', comentario = NULL, token_hash = ?, token_expira_en = ?, token_usado_en = NULL, respondido_en = NULL
             WHERE id = ?`,
            [tokenHash, expiresAt, row.id]
          );
          if (row.activo) {
            autorizadoresConToken.push({
              usuario_id: row.usuario_id,
              nombre: row.nombre,
              email: row.email,
              es_externo: Boolean(row.es_externo),
              rawToken
            });
          }
        }
        const [[pendEst]] = await conn.query(
          `SELECT id FROM ${tbl('workflow_estados')} WHERE workflow_id = ? AND codigo = 'PEND_APROBACION' LIMIT 1`,
          [sol.workflow_id]
        );
        const [[nuevaEst]] = await conn.query(
          `SELECT id FROM ${tbl('workflow_estados')} WHERE workflow_id = ? AND codigo = 'NUEVA' LIMIT 1`,
          [sol.workflow_id]
        );
        await conn.query(
          `UPDATE ${tbl('solicitudes')}
           SET requiere_aprobacion = 1, estado_aprobacion = 'pendiente',
               aprobado_por_id = NULL, fecha_aprobacion = NULL, comentario_aprobacion = NULL,
               cerrado_en = NULL, estado_id = COALESCE(?, ?, estado_id)
           WHERE id = ?`,
          [pendEst?.id || null, nuevaEst?.id || null, sid]
        );
      } else {
        const targetCode = sol.nivel_jerarquia === 'solicitud' ? 'NUEVA' : 'ANALISIS';
        const [[openEst]] = await conn.query(
          `SELECT id FROM ${tbl('workflow_estados')} WHERE workflow_id = ? AND codigo = ? LIMIT 1`,
          [sol.workflow_id, targetCode]
        );
        const [[fallbackEst]] = await conn.query(
          `SELECT id FROM ${tbl('workflow_estados')} WHERE workflow_id = ? AND es_final = 0 ORDER BY orden ASC LIMIT 1`,
          [sol.workflow_id]
        );
        await conn.query(
          `UPDATE ${tbl('solicitudes')}
           SET requiere_aprobacion = 0, estado_aprobacion = 'no_requerida',
               aprobado_por_id = NULL, fecha_aprobacion = NULL, comentario_aprobacion = NULL,
               cerrado_en = NULL, estado_id = COALESCE(?, ?, estado_id)
           WHERE id = ?`,
          [openEst?.id || null, fallbackEst?.id || null, sid]
        );
      }

      const novMsg = `Solicitud **reabierta** por ${currentUser.nombre}${shouldReRequest ? ' (se volvió a solicitar aprobación a los autorizadores).' : ' (habilitada directamente para gestión de Sistemas).'}${comentario ? ` Motivo: ${comentario}` : ''}`;
      await conn.query(
        `INSERT INTO ${tbl('novedades')} (solicitud_id, tipo_novedad, visibilidad, autor_id, contenido, horas_hombre)
         VALUES (?, 'sistema', 'publica', ?, ?, 0)`,
        [sid, currentUser.id, novMsg]
      );
    }, { transactional: true });

    const solicitud = await this.getSolicitudById(sid, currentUser);
    return { solicitud, autorizadoresConToken };
  }

  async setSolicitudAutorizadores(solicitudId, { autorizadores_ids = [], modo_aprobacion = 'cualquiera' }, currentUser) {
    if (!currentUser?.es_equipo_sistemas) {
      const err = new Error('Solo el equipo de Sistemas puede asignar autorizadores.');
      err.statusCode = 403;
      throw err;
    }
    const sid = Number(solicitudId);
    const uniqueIds = Array.from(new Set(autorizadores_ids.map(Number).filter((n) => Number.isInteger(n) && n > 0)));
    const ttlDays = Math.max(1, Number(process.env.APPROVAL_TOKEN_TTL_DAYS || 7));
    const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);
    const autorizadoresConToken = [];

    await withActorConnection(currentUser.email, async (conn) => {
      const [[sol]] = await conn.query(`SELECT * FROM ${tbl('solicitudes')} WHERE id = ? LIMIT 1`, [sid]);
      if (!sol) {
        const err = new Error('Solicitud no encontrada.');
        err.statusCode = 404;
        throw err;
      }

      await conn.query(`DELETE FROM ${tbl('solicitud_autorizadores')} WHERE solicitud_id = ?`, [sid]);

      if (uniqueIds.length === 0) {
        const [[currEst]] = await conn.query(`SELECT codigo FROM ${tbl('workflow_estados')} WHERE id = ? LIMIT 1`, [sol.estado_id]);
        const [[nuevaEst]] = await conn.query(`SELECT id FROM ${tbl('workflow_estados')} WHERE workflow_id = ? AND codigo = 'NUEVA' LIMIT 1`, [sol.workflow_id]);
        const nextEstId = currEst?.codigo === 'PEND_APROBACION' && nuevaEst ? nuevaEst.id : sol.estado_id;
        await conn.query(
          `UPDATE ${tbl('solicitudes')} SET requiere_aprobacion = 0, estado_aprobacion = 'no_requerida', modo_aprobacion = ?, estado_id = ? WHERE id = ?`,
          [modo_aprobacion, nextEstId, sid]
        );
        await conn.query(
          `INSERT INTO ${tbl('novedades')} (solicitud_id, tipo_novedad, visibilidad, autor_id, contenido, horas_hombre)
           VALUES (?, 'sistema', 'publica', ?, 'Sistemas eliminó los autorizadores requeridos. La solicitud no requiere autorización externa.', 0)`,
          [sid, currentUser.id]
        );
        return;
      }

      const [users] = await conn.query(
        `SELECT id, nombre, email, es_externo FROM ${tbl('usuarios')} WHERE id IN (${uniqueIds.map(() => '?').join(',')}) AND activo = 1`,
        uniqueIds
      );
      for (const u of users) {
        const rawToken = crypto.randomBytes(32).toString('hex');
        const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
        await conn.query(
          `INSERT INTO ${tbl('solicitud_autorizadores')}
             (solicitud_id, usuario_id, estado, token_hash, token_expira_en, asignado_por_id)
           VALUES (?, ?, 'pendiente', ?, ?, ?)`,
          [sid, u.id, tokenHash, expiresAt, currentUser.id]
        );
        await conn.query(
          `INSERT IGNORE INTO ${tbl('solicitud_seguidores')} (solicitud_id, usuario_id, motivo) VALUES (?, ?, 'aprobador')`,
          [sid, u.id]
        );
        autorizadoresConToken.push({
          usuario_id: u.id,
          nombre: u.nombre,
          email: u.email,
          es_externo: Boolean(u.es_externo),
          rawToken
        });
      }

      const [[currEst]] = await conn.query(`SELECT codigo FROM ${tbl('workflow_estados')} WHERE id = ? LIMIT 1`, [sol.estado_id]);
      const [[pendEst]] = await conn.query(`SELECT id FROM ${tbl('workflow_estados')} WHERE workflow_id = ? AND codigo = 'PEND_APROBACION' LIMIT 1`, [sol.workflow_id]);
      const nextEstId = currEst?.codigo === 'NUEVA' && pendEst ? pendEst.id : sol.estado_id;
      await conn.query(
        `UPDATE ${tbl('solicitudes')} SET requiere_aprobacion = 1, estado_aprobacion = 'pendiente', modo_aprobacion = ?, estado_id = ? WHERE id = ?`,
        [modo_aprobacion, nextEstId, sid]
      );
      const modoLabel = modo_aprobacion === 'todos' ? 'todos deben aprobar' : 'al menos uno debe aprobar';
      await conn.query(
        `INSERT INTO ${tbl('novedades')} (solicitud_id, tipo_novedad, visibilidad, autor_id, contenido, horas_hombre)
         VALUES (?, 'sistema', 'publica', ?, ?, 0)`,
        [
          sid,
          currentUser.id,
          `Sistemas asignó autorizadores (${modoLabel}): **${autorizadoresConToken.map((a) => a.nombre).join(', ')}**.`
        ]
      );
    }, { transactional: true });

    const solicitud = await this.getSolicitudById(sid, currentUser);
    return { solicitud, autorizadoresConToken };
  }

  async getAutorizadorByToken(rawToken) {
    const tokenHash = crypto.createHash('sha256').update(String(rawToken || '')).digest('hex');
    const pool = getPool();
    const [[row]] = await pool.query(
      `SELECT sa.*, u.nombre, u.email, u.es_externo
       FROM ${tbl('solicitud_autorizadores')} sa
       INNER JOIN ${tbl('usuarios')} u ON u.id = sa.usuario_id
       WHERE sa.token_hash = ? LIMIT 1`,
      [tokenHash]
    );
    if (!row) return null;
    const [solicitud] = await this._fetchHydratedSolicitudes('s.id = ?', [row.solicitud_id]);
    if (!solicitud) return null;
    return {
      autorizador: { ...row, es_externo: Boolean(row.es_externo) },
      solicitud,
      usado: Boolean(row.token_usado_en) || row.estado !== 'pendiente',
      expirado: Boolean(row.token_expira_en && new Date(row.token_expira_en).getTime() < Date.now())
    };
  }

  async respondAutorizadorDecision({ solicitudId = null, usuarioId = null, token = null, approved, comentario = '', actorUser = null }) {
    const pool = getPool();
    let autRow = null;
    if (token) {
      const tokenHash = crypto.createHash('sha256').update(String(token)).digest('hex');
      const [[found]] = await pool.query(
        `SELECT sa.*, u.nombre, u.email FROM ${tbl('solicitud_autorizadores')} sa
         INNER JOIN ${tbl('usuarios')} u ON u.id = sa.usuario_id
         WHERE sa.token_hash = ? LIMIT 1`,
        [tokenHash]
      );
      autRow = found;
    } else if (solicitudId && usuarioId) {
      const [[found]] = await pool.query(
        `SELECT sa.*, u.nombre, u.email FROM ${tbl('solicitud_autorizadores')} sa
         INNER JOIN ${tbl('usuarios')} u ON u.id = sa.usuario_id
         WHERE sa.solicitud_id = ? AND sa.usuario_id = ? LIMIT 1`,
        [Number(solicitudId), Number(usuarioId)]
      );
      autRow = found;
    }
    if (!autRow) return null;

    if (autRow.token_usado_en || autRow.estado !== 'pendiente') {
      const estadoLabel = autRow.estado === 'aprobada' ? 'Aprobada' : 'Rechazada';
      const err = new Error(
        `Ya determinaste un estado (${estadoLabel}) para esta solicitud. Si necesitás cambiarlo, comunicate con el equipo de Sistemas para reabrir el caso.`
      );
      err.statusCode = 409;
      throw err;
    }
    if (token && autRow.token_expira_en && new Date(autRow.token_expira_en).getTime() < Date.now()) {
      const err = new Error('El enlace de autorización ha expirado.');
      err.statusCode = 410;
      throw err;
    }

    const actorEmail = actorUser?.email || autRow.email;
    const sid = autRow.solicitud_id;

    await withActorConnection(actorEmail, async (conn) => {
      const [[sol]] = await conn.query(`SELECT * FROM ${tbl('solicitudes')} WHERE id = ? LIMIT 1`, [sid]);
      if (!sol) return;
      if (sol.estado_aprobacion === 'aprobada' || sol.estado_aprobacion === 'rechazada') {
        const estadoLabel = sol.estado_aprobacion === 'aprobada' ? 'Aprobada' : 'Rechazada';
        const err = new Error(
          `Esta solicitud ya tiene un estado determinado (${estadoLabel}). Si necesitás modificarlo, comunicate con el equipo de Sistemas para reabrir el caso.`
        );
        err.statusCode = 409;
        throw err;
      }
      const decision = approved ? 'aprobada' : 'rechazada';
      await conn.query(
        `UPDATE ${tbl('solicitud_autorizadores')}
         SET estado = ?, comentario = ?, token_usado_en = NOW(), respondido_en = NOW()
         WHERE id = ?`,
        [decision, comentario || null, autRow.id]
      );

      const [allAuts] = await conn.query(
        `SELECT estado FROM ${tbl('solicitud_autorizadores')} WHERE solicitud_id = ?`,
        [sid]
      );
      const modo = sol.modo_aprobacion || 'cualquiera';
      let nextSolAprob = 'pendiente';
      let targetEstadoCodigo = null;

      // Regla confirmada: tanto en 'cualquiera' como en 'todos', 1 solo rechazo rechaza toda la solicitud
      if (!approved) {
        nextSolAprob = 'rechazada';
        targetEstadoCodigo = 'RECHAZADA';
      } else if (modo === 'cualquiera') {
        nextSolAprob = 'aprobada';
        targetEstadoCodigo = sol.nivel_jerarquia === 'solicitud' ? 'NUEVA' : 'ANALISIS';
      } else {
        const allApproved = allAuts.length > 0 && allAuts.every((a) => a.estado === 'aprobada');
        if (allApproved) {
          nextSolAprob = 'aprobada';
          targetEstadoCodigo = sol.nivel_jerarquia === 'solicitud' ? 'NUEVA' : 'ANALISIS';
        }
      }

      if (nextSolAprob !== 'pendiente') {
        const [[nextEst]] = await conn.query(
          `SELECT id FROM ${tbl('workflow_estados')} WHERE workflow_id = ? AND codigo = ? LIMIT 1`,
          [sol.workflow_id, targetEstadoCodigo]
        );
        await conn.query(
          `UPDATE ${tbl('solicitudes')}
           SET estado_aprobacion = ?, aprobado_por_id = ?, fecha_aprobacion = NOW(),
               comentario_aprobacion = ?, estado_id = COALESCE(?, estado_id),
               cerrado_en = CASE WHEN ? = 'RECHAZADA' THEN NOW() ELSE cerrado_en END
           WHERE id = ?`,
          [nextSolAprob, autRow.usuario_id, comentario || null, nextEst?.id || null, targetEstadoCodigo, sid]
        );
      }

      const content = approved
        ? `Autorizada por **${autRow.nombre}**${nextSolAprob === 'aprobada' ? ' (solicitud aprobada)' : ' (pendiente de otros autorizadores)'}.${comentario ? ` Comentario: ${comentario}` : ''}`
        : `Rechazada por **${autRow.nombre}**.${comentario ? ` Motivo: ${comentario}` : ''}`;

      await conn.query(
        `INSERT INTO ${tbl('novedades')} (solicitud_id, tipo_novedad, visibilidad, autor_id, contenido, horas_hombre)
         VALUES (?, 'aprobacion', 'publica', ?, ?, 0)`,
        [sid, autRow.usuario_id, content]
      );
    }, { transactional: true });

    const [solicitud] = await this._fetchHydratedSolicitudes('s.id = ?', [sid]);
    return {
      solicitud,
      autorizador: {
        ...autRow,
        estado: approved ? 'aprobada' : 'rechazada'
      }
    };
  }

  async approveSolicitudBySystems(id, payload, currentUser) {
    if (!currentUser.es_equipo_sistemas) {
      const err = new Error('Solo el equipo de Sistemas puede aprobar e incorporar solicitudes al Backlog o Sprint.');
      err.statusCode = 403;
      throw err;
    }

    const pool = getPool();
    const [[sol]] = await pool.query(`SELECT * FROM ${tbl('solicitudes')} WHERE id = ? LIMIT 1`, [Number(id)]);
    if (!sol) return null;

    const isSysadmin = Boolean(currentUser.es_sysadmin || currentUser.roles?.includes('sysadmin'));
    if (
      !isSysadmin &&
      sol.equipo_sistemas &&
      sol.equipo_sistemas !== 'sin_clasificar' &&
      sol.equipo_sistemas !== currentUser.equipo_sistemas
    ) {
      const err = new Error('Solo podés incorporar solicitudes asignadas a tu equipo de Sistemas.');
      err.statusCode = 403;
      throw err;
    }

    const nextEquipo = payload.equipo_sistemas || (sol.equipo_sistemas !== 'sin_clasificar' ? sol.equipo_sistemas : null);
    if (!nextEquipo || !['software', 'hardware'].includes(nextEquipo)) {
      const err = new Error('Debés clasificar el equipo destino (Software o Hardware) antes de incorporar la solicitud.');
      err.statusCode = 400;
      throw err;
    }
    const nextModalidad = payload.modalidad !== undefined ? payload.modalidad : (sol.modalidad || null);

    const nivel = payload.nivel_jerarquia || 'tarea';
    let padreId = null;
    let epicaId = payload.epica_id ? Number(payload.epica_id) : null;
    let sprintId = payload.sprint_id ? Number(payload.sprint_id) : null;

    if (nivel === 'subtarea') {
      if (!payload.padre_id) {
        const err = new Error('Para convertir en subtarea debés seleccionar una tarea padre abierta.');
        err.statusCode = 400;
        throw err;
      }
      const [[padre]] = await pool.query(
        `SELECT s.*, we.es_final FROM ${tbl('solicitudes')} s INNER JOIN ${tbl('workflow_estados')} we ON we.id = s.estado_id WHERE s.id = ? LIMIT 1`,
        [Number(payload.padre_id)]
      );
      if (!padre || padre.nivel_jerarquia !== 'tarea') {
        const err = new Error('La tarea padre seleccionada no existe o no es una Tarea.');
        err.statusCode = 400;
        throw err;
      }
      if (padre.es_final) {
        const err = new Error('No se puede asociar la subtarea a una tarea cerrada.');
        err.statusCode = 400;
        throw err;
      }
      padreId = padre.id;
      if (!epicaId && padre.epica_id) epicaId = padre.epica_id;
      if (!sprintId && padre.sprint_id) sprintId = padre.sprint_id;
    } else if (nivel === 'epica') {
      epicaId = null;
    }

    await withActorConnection(currentUser.email, async (conn) => {
      const [[currEst]] = await conn.query(`SELECT codigo FROM ${tbl('workflow_estados')} WHERE id = ? LIMIT 1`, [sol.estado_id]);
      let nextEstadoId = sol.estado_id;
      if (!currEst || ['NUEVA', 'PEND_APROBACION'].includes(currEst.codigo)) {
        const [[analisisEst]] = await conn.query(
          `SELECT id FROM ${tbl('workflow_estados')} WHERE workflow_id = ? AND codigo = 'ANALISIS' LIMIT 1`,
          [sol.workflow_id]
        );
        if (analisisEst) nextEstadoId = analisisEst.id;
      }

      const fields = [
        'equipo_sistemas = ?',
        'modalidad = ?',
        'nivel_jerarquia = ?',
        'padre_id = ?',
        'epica_id = ?',
        'sprint_id = ?',
        'estado_id = ?',
        "estado_aprobacion = CASE WHEN estado_aprobacion IN ('pendiente','no_requerida') THEN 'aprobada' ELSE estado_aprobacion END",
        'aprobado_por_id = ?',
        'fecha_aprobacion = NOW()'
      ];
      const vals = [nextEquipo, nextModalidad, nivel, padreId, epicaId, sprintId, nextEstadoId, currentUser.id];
      if (payload.prioridad_sistemas !== undefined) {
        fields.push('prioridad_sistemas = ?');
        vals.push(payload.prioridad_sistemas);
      }
      if (payload.asignado_a_id !== undefined) {
        fields.push('asignado_a_id = ?');
        vals.push(payload.asignado_a_id);
      }
      if (payload.comentario) {
        fields.push('comentario_aprobacion = ?');
        vals.push(payload.comentario);
      }
      vals.push(Number(id));
      await conn.query(`UPDATE ${tbl('solicitudes')} SET ${fields.join(', ')} WHERE id = ?`, vals);

      const nivelLabel = nivel === 'epica' ? 'Épica' : nivel === 'subtarea' ? 'Subtarea' : 'Tarea';
      let destLabel = 'Backlog';
      if (sprintId) {
        const [[sp]] = await conn.query(`SELECT nombre FROM ${tbl('sprints')} WHERE id = ? LIMIT 1`, [sprintId]);
        destLabel = sp?.nombre || `Sprint #${sprintId}`;
      }
      await conn.query(
        `INSERT INTO ${tbl('novedades')} (solicitud_id, tipo_novedad, visibilidad, autor_id, contenido, horas_hombre)
         VALUES (?, 'aprobacion', 'publica', ?, ?, 0)`,
        [
          Number(id),
          currentUser.id,
          `Aprobada e incorporada por **${currentUser.nombre}** (Sistemas) como **${nivelLabel}** en **${destLabel}**.${payload.comentario ? ` Comentario: ${payload.comentario}` : ''}`
        ]
      );
    }, { transactional: true });

    const [updated] = await this._fetchHydratedSolicitudes('s.id = ?', [Number(id)]);
    return updated;
  }

  async getSolicitudDeleteInfo(id, currentUser = null) {
    const s = await this.getSolicitudById(id, currentUser);
    if (!s) return null;
    const pool = getPool();
    const [[subRow]] = await pool.query(
      `SELECT COUNT(*) AS cnt FROM ${tbl('solicitudes')} WHERE padre_id = ? AND nivel_jerarquia = 'subtarea'`,
      [s.id]
    );
    let tareasCount = 0;
    if (s.nivel_jerarquia === 'epica') {
      const [[tRow]] = await pool.query(
        `SELECT COUNT(*) AS cnt FROM ${tbl('solicitudes')} WHERE nivel_jerarquia = 'tarea' AND (epica_id = ? OR padre_id = ?)`,
        [s.id, s.id]
      );
      tareasCount = Number(tRow?.cnt || 0);
    }
    const [objRows] = await pool.query(
      `SELECT DISTINCT o.id, o.titulo
       FROM ${tbl('objetivos')} o
       LEFT JOIN ${tbl('objetivo_solicitudes')} os ON os.objetivo_id = o.id
       WHERE os.solicitud_id = ? OR o.id = ?`,
      [s.id, s.objetivo_id || 0]
    );

    return {
      id: s.id,
      codigo: s.codigo,
      titulo: s.titulo,
      nivel_jerarquia: s.nivel_jerarquia,
      subtareas_count: Number(subRow?.cnt || 0),
      tareas_count: tareasCount,
      objetivos: objRows
    };
  }

  async deleteSolicitud(id, { confirm_subtareas = false } = {}, currentUser) {
    if (!currentUser.es_equipo_sistemas) {
      const err = new Error('Solo el equipo de Sistemas puede eliminar ítems.');
      err.statusCode = 403;
      throw err;
    }

    const pool = getPool();
    const [[s]] = await pool.query(`SELECT * FROM ${tbl('solicitudes')} WHERE id = ? LIMIT 1`, [Number(id)]);
    if (!s) return null;

    const isSysadmin = Boolean(currentUser.es_sysadmin || currentUser.roles?.includes('sysadmin'));
    if (!isSysadmin && s.equipo_sistemas && s.equipo_sistemas !== currentUser.equipo_sistemas) {
      const err = new Error('No podés eliminar ítems pertenecientes a otro equipo de Sistemas.');
      err.statusCode = 403;
      throw err;
    }

    if (s.nivel_jerarquia === 'epica') {
      const [[tRow]] = await pool.query(
        `SELECT COUNT(*) AS cnt FROM ${tbl('solicitudes')} WHERE nivel_jerarquia = 'tarea' AND (epica_id = ? OR padre_id = ?)`,
        [s.id, s.id]
      );
      if (Number(tRow?.cnt || 0) > 0) {
        const err = new Error(`No se puede eliminar la épica ${s.codigo} porque tiene ${tRow.cnt} tarea(s) asociada(s).`);
        err.statusCode = 409;
        throw err;
      }
    }

    const [subRows] = await pool.query(
      `SELECT id, codigo FROM ${tbl('solicitudes')} WHERE padre_id = ? AND nivel_jerarquia = 'subtarea'`,
      [s.id]
    );
    if (subRows.length > 0 && !confirm_subtareas) {
      const err = new Error(`Esta tarea tiene ${subRows.length} subtarea(s) asociada(s). Debés confirmar explícitamente su eliminación en cascada.`);
      err.statusCode = 400;
      throw err;
    }

    await withActorConnection(currentUser.email, async (conn) => {
      const idsToDelete = [...subRows.map((sub) => sub.id), s.id];

      // Auditar y eliminar vínculos con objetivos antes del borrado en cascada
      for (const targetId of idsToDelete) {
        const [objs] = await conn.query(
          `SELECT o.id, o.titulo, sol.codigo
           FROM ${tbl('objetivo_solicitudes')} os
           INNER JOIN ${tbl('objetivos')} o ON o.id = os.objetivo_id
           INNER JOIN ${tbl('solicitudes')} sol ON sol.id = os.solicitud_id
           WHERE os.solicitud_id = ?`,
          [targetId]
        );
        for (const obj of objs) {
          await conn.query(
            `INSERT INTO ${tbl('auditoria')} (tabla_nombre, registro_id, operacion, usuario_actor, datos_anteriores_json)
             VALUES ('objetivo_solicitudes', ?, 'DELETE', ?, ?)`,
            [`${obj.id}:${targetId}`, currentUser.email, JSON.stringify({
              objetivo_id: obj.id,
              objetivo_titulo: obj.titulo,
              solicitud_id: targetId,
              solicitud_codigo: obj.codigo,
              motivo: 'eliminacion_cascada'
            })]
          );
        }
        await conn.query(`DELETE FROM ${tbl('objetivo_solicitudes')} WHERE solicitud_id = ?`, [targetId]);
        await conn.query(`DELETE FROM ${tbl('adjuntos')} WHERE solicitud_id = ?`, [targetId]);
        await conn.query(`DELETE FROM ${tbl('novedades')} WHERE solicitud_id = ?`, [targetId]);
        await conn.query(
          `DELETE FROM ${tbl('solicitud_relaciones')} WHERE solicitud_origen_id = ? OR solicitud_destino_id = ?`,
          [targetId, targetId]
        );
        await conn.query(`DELETE FROM ${tbl('solicitud_seguidores')} WHERE solicitud_id = ?`, [targetId]);
        await conn.query(`DELETE FROM ${tbl('solicitudes')} WHERE id = ?`, [targetId]);
      }

      // Los triggers de BD ya poblaron epica_cierre_pendiente si correspondía
      await this._flushPendingEpicClosures(conn, currentUser);
    }, { transactional: true });

    return { ok: true, deleted_id: s.id, deleted_subtareas: subRows.length };
  }

  async cloneSolicitud(id, options, currentUser) {
    const original = await this.getSolicitudById(id, currentUser);
    if (!original) return null;

    const { solicitud: cloned } = await this.createSolicitud({
      titulo: options.titulo || `${original.titulo} (Copia)`,
      descripcion: original.descripcion,
      nivel_jerarquia: original.nivel_jerarquia,
      tipo_solicitud_id: original.tipo_solicitud_id,
      categoria_id: original.categoria_id,
      area_id: original.area_id,
      padre_id: original.padre_id,
      epica_id: original.epica_id,
      sprint_id: options.incluir_en_sprint_actual ? original.sprint_id : null,
      objetivo_id: original.objetivo_id,
      asignado_a_id: original.asignado_a_id,
      prioridad_usuario: original.prioridad_usuario,
      prioridad_sistemas: currentUser.es_equipo_sistemas ? original.prioridad_sistemas : null,
      justificacion_prioridad: original.justificacion_prioridad,
      fecha_necesidad: original.fecha_necesidad,
      estimacion_horas: original.estimacion_horas,
      solucion_propuesta: original.solucion_propuesta,
      datos_dinamicos_json: original.datos_dinamicos_json,
      clonada_desde_id: original.id
    }, currentUser);

    await this.addRelacion(cloned.id, original.id, 'clonada_de', currentUser);
    return this.getSolicitudById(cloned.id, currentUser);
  }

  async addRelacion(origenId, destinoId, tipoRelacion, currentUser) {
    if (Number(origenId) === Number(destinoId)) {
      const err = new Error('No se puede relacionar una solicitud consigo misma.');
      err.statusCode = 400;
      throw err;
    }
    return withActorConnection(currentUser?.email, async (conn) => {
      await conn.query(
        `INSERT IGNORE INTO ${tbl('solicitud_relaciones')} (solicitud_origen_id, solicitud_destino_id, tipo_relacion, creado_por_id) VALUES (?, ?, ?, ?)`,
        [Number(origenId), Number(destinoId), tipoRelacion, currentUser?.id || null]
      );
      const inv = RELATION_INVERSES[tipoRelacion];
      if (inv) {
        await conn.query(
          `INSERT IGNORE INTO ${tbl('solicitud_relaciones')} (solicitud_origen_id, solicitud_destino_id, tipo_relacion, creado_por_id) VALUES (?, ?, ?, ?)`,
          [Number(destinoId), Number(origenId), inv, currentUser?.id || null]
        );
      }
      const [rows] = await conn.query(
        `SELECT * FROM ${tbl('solicitud_relaciones')} WHERE solicitud_origen_id = ? AND solicitud_destino_id = ? AND tipo_relacion = ? LIMIT 1`,
        [Number(origenId), Number(destinoId), tipoRelacion]
      );
      return rows[0];
    });
  }

  async deleteRelacion(relId) {
    const pool = getPool();
    const [[rel]] = await pool.query(`SELECT * FROM ${tbl('solicitud_relaciones')} WHERE id = ? LIMIT 1`, [Number(relId)]);
    if (!rel) return false;
    await pool.query(`DELETE FROM ${tbl('solicitud_relaciones')} WHERE id = ?`, [Number(relId)]);
    const inv = RELATION_INVERSES[rel.tipo_relacion];
    if (inv) {
      await pool.query(
        `DELETE FROM ${tbl('solicitud_relaciones')} WHERE solicitud_origen_id = ? AND solicitud_destino_id = ? AND tipo_relacion = ?`,
        [rel.solicitud_destino_id, rel.solicitud_origen_id, inv]
      );
    }
    return true;
  }

  async addChecklistItem(solicitudId, { texto }, currentUser) {
    const sid = Number(solicitudId);
    const [[sol]] = await getPool().query(`SELECT id FROM ${tbl('solicitudes')} WHERE id = ? LIMIT 1`, [sid]);
    if (!sol) return null;
    const [[ordRow]] = await getPool().query(
      `SELECT COALESCE(MAX(orden), 0) AS max_ord FROM ${tbl('solicitud_checklist')} WHERE solicitud_id = ?`,
      [sid]
    );
    const nextOrden = Number(ordRow?.max_ord || 0) + 1;
    const insertedId = await withActorConnection(currentUser.email, async (conn) => {
      const [res] = await conn.query(
        `INSERT INTO ${tbl('solicitud_checklist')} (solicitud_id, texto, completado, orden, creado_por_id)
         VALUES (?, ?, 0, ?, ?)`,
        [sid, String(texto || '').trim(), nextOrden, currentUser.id]
      );
      await conn.query(`UPDATE ${tbl('solicitudes')} SET actualizado_en = NOW() WHERE id = ?`, [sid]);
      return res.insertId;
    }, { transactional: true });
    const [[row]] = await getPool().query(
      `SELECT * FROM ${tbl('solicitud_checklist')} WHERE id = ? LIMIT 1`,
      [insertedId]
    );
    return row ? { ...row, completado: Boolean(row.completado) } : null;
  }

  async updateChecklistItem(solicitudId, itemId, patch = {}, currentUser) {
    const sid = Number(solicitudId);
    const cid = Number(itemId);
    const [[existing]] = await getPool().query(
      `SELECT * FROM ${tbl('solicitud_checklist')} WHERE id = ? AND solicitud_id = ? LIMIT 1`,
      [cid, sid]
    );
    if (!existing) return null;

    const sets = [];
    const params = [];
    if (patch.texto !== undefined) { sets.push('texto = ?'); params.push(String(patch.texto).trim()); }
    if (patch.completado !== undefined) { sets.push('completado = ?'); params.push(patch.completado ? 1 : 0); }
    if (patch.orden !== undefined) { sets.push('orden = ?'); params.push(Number(patch.orden)); }

    if (sets.length > 0) {
      await withActorConnection(currentUser.email, async (conn) => {
        await conn.query(
          `UPDATE ${tbl('solicitud_checklist')} SET ${sets.join(', ')} WHERE id = ? AND solicitud_id = ?`,
          [...params, cid, sid]
        );
        await conn.query(`UPDATE ${tbl('solicitudes')} SET actualizado_en = NOW() WHERE id = ?`, [sid]);
      }, { transactional: true });
    }

    const [[row]] = await getPool().query(`SELECT * FROM ${tbl('solicitud_checklist')} WHERE id = ? LIMIT 1`, [cid]);
    return row ? { ...row, completado: Boolean(row.completado) } : null;
  }

  async deleteChecklistItem(solicitudId, itemId, currentUser) {
    const sid = Number(solicitudId);
    const cid = Number(itemId);
    let affected = 0;
    await withActorConnection(currentUser.email, async (conn) => {
      const [res] = await conn.query(
        `DELETE FROM ${tbl('solicitud_checklist')} WHERE id = ? AND solicitud_id = ?`,
        [cid, sid]
      );
      affected = Number(res?.affectedRows || 0);
      if (affected > 0) {
        await conn.query(`UPDATE ${tbl('solicitudes')} SET actualizado_en = NOW() WHERE id = ?`, [sid]);
      }
    }, { transactional: true });
    return affected > 0;
  }

  async addNovedad(solicitudId, data, currentUser) {
    let visibilidad = data.visibilidad || 'publica';
    if (data.tipo_novedad === 'nota_interna') visibilidad = 'interna';
    if (!currentUser.es_equipo_sistemas && visibilidad === 'interna') visibilidad = 'publica';
    const horas = Number(data.horas_hombre || 0);

    const insertedId = await withActorConnection(currentUser.email, async (conn) => {
      const [res] = await conn.query(
        `INSERT INTO ${tbl('novedades')} (solicitud_id, tipo_novedad, visibilidad, autor_id, contenido, horas_hombre, url_referencia, notificar_email)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          Number(solicitudId),
          data.tipo_novedad,
          visibilidad,
          currentUser.id,
          sanitizeRichHtml(data.contenido),
          horas,
          data.url_referencia || null,
          data.notificar_email || data.tipo_novedad === 'respuesta_sistemas' ? 1 : 0
        ]
      );
      if (horas > 0) {
        await conn.query(`UPDATE ${tbl('solicitudes')} SET horas_registradas = horas_registradas + ? WHERE id = ?`, [horas, Number(solicitudId)]);
      }
      return res.insertId;
    }, { transactional: true });

    const [[row]] = await getPool().query(
      `SELECT n.*, u.nombre AS autor_nombre, u.email AS autor_email FROM ${tbl('novedades')} n INNER JOIN ${tbl('usuarios')} u ON u.id = n.autor_id WHERE n.id = ?`,
      [insertedId]
    );
    return row;
  }

  async updateNovedad(solicitudId, novedadId, data, currentUser) {
    const pool = getPool();
    const [[nov]] = await pool.query(
      `SELECT * FROM ${tbl('novedades')} WHERE id = ? AND solicitud_id = ? LIMIT 1`,
      [Number(novedadId), Number(solicitudId)]
    );
    if (!nov) return null;
    if (['sistema', 'cambio_estado', 'aprobacion'].includes(nov.tipo_novedad)) {
      const err = new Error('Los registros automáticos del sistema no se pueden editar.');
      err.statusCode = 400;
      throw err;
    }
    if (Number(nov.autor_id) !== Number(currentUser.id)) {
      const err = new Error('Solo el autor puede editar este comentario.');
      err.statusCode = 403;
      throw err;
    }
    const maxHours = getCommentEditWindowHours();
    const ageMs = Date.now() - new Date(nov.creado_en).getTime();
    if (ageMs > maxHours * 3600 * 1000) {
      const err = new Error(`Solo se pueden editar comentarios dentro de las primeras ${maxHours} horas desde su envío.`);
      err.statusCode = 403;
      throw err;
    }

    await withActorConnection(currentUser.email, async (conn) => {
      await conn.query(
        `UPDATE ${tbl('novedades')} SET contenido = ?, actualizado_en = NOW() WHERE id = ?`,
        [sanitizeRichHtml(data.contenido), Number(novedadId)]
      );
    }, { transactional: true });

    const [[row]] = await pool.query(
      `SELECT n.*, u.nombre AS autor_nombre, u.email AS autor_email
       FROM ${tbl('novedades')} n INNER JOIN ${tbl('usuarios')} u ON u.id = n.autor_id WHERE n.id = ?`,
      [Number(novedadId)]
    );
    const [adjRows] = await pool.query(
      `SELECT id, solicitud_id, novedad_id, nombre_original, nombre_almacenado, mime_type, extension, tamano_bytes, sha256_hash, storage_driver, remote_url, remote_path, subido_por_id, creado_en
       FROM ${tbl('adjuntos')} WHERE novedad_id = ?`,
      [Number(novedadId)]
    );
    return { ...row, editado: true, adjuntos: adjRows };
  }

  async markNovedadNotification(novedadId, { emailSent, teamsSent }) {
    const sets = [];
    if (emailSent) sets.push('email_enviado_en = NOW()');
    if (teamsSent) sets.push('teams_enviado_en = NOW()');
    if (sets.length > 0) {
      await getPool().query(`UPDATE ${tbl('novedades')} SET ${sets.join(', ')} WHERE id = ?`, [Number(novedadId)]);
    }
  }

  async getSeguidoresBySolicitud(solicitudId) {
    const [rows] = await getPool().query(
      `SELECT ss.*, u.email, u.nombre
       FROM ${tbl('solicitud_seguidores')} ss
       INNER JOIN ${tbl('usuarios')} u ON u.id = ss.usuario_id
       WHERE ss.solicitud_id = ?`,
      [Number(solicitudId)]
    );
    return rows;
  }

  async addAdjunto(data, currentUser) {
    const [res] = await getPool().query(
      `INSERT INTO ${tbl('adjuntos')}
         (solicitud_id, novedad_id, es_inline, nombre_original, nombre_almacenado, mime_type, extension, tamano_bytes, sha256_hash, storage_driver, storage_path, remote_url, remote_path, contenido_blob, subido_por_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        Number(data.solicitud_id),
        data.novedad_id ? Number(data.novedad_id) : null,
        data.es_inline ? 1 : 0,
        data.originalName,
        data.nombre_almacenado,
        data.mimeType,
        data.ext,
        data.size,
        data.sha256,
        data.storage_driver,
        data.storage_path || null,
        data.remote_url || null,
        data.remote_path || null,
        data.contenido_blob || null,
        currentUser.id
      ]
    );
    const [[row]] = await getPool().query(
      `SELECT a.id, a.solicitud_id, a.novedad_id, a.es_inline, a.nombre_original, a.nombre_almacenado,
              a.mime_type, a.extension, a.tamano_bytes, a.sha256_hash, a.storage_driver,
              a.remote_url, a.remote_path, a.subido_por_id, a.creado_en, u.nombre AS subido_por_nombre
       FROM ${tbl('adjuntos')} a INNER JOIN ${tbl('usuarios')} u ON u.id = a.subido_por_id WHERE a.id = ?`,
      [res.insertId]
    );
    return row ? { ...row, es_inline: Boolean(row.es_inline) } : null;
  }

  async getAdjuntoById(id) {
    const [rows] = await getPool().query(`SELECT * FROM ${tbl('adjuntos')} WHERE id = ? LIMIT 1`, [Number(id)]);
    return rows[0] || null;
  }

  async listSprints(filters = {}, currentUser = null) {
    const team = resolveEffectiveTeam(currentUser, filters?.equipo_sistemas);
    const clauses = [];
    const params = [];
    if (team) {
      clauses.push('sp.equipo_sistemas = ?');
      params.push(team);
    }
    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const [rows] = await getPool().query(
      `SELECT sp.*,
              (SELECT COUNT(*) FROM ${tbl('solicitudes')} s WHERE s.sprint_id = sp.id) AS total_items,
              (SELECT COUNT(*) FROM ${tbl('solicitudes')} s INNER JOIN ${tbl('workflow_estados')} we ON we.id = s.estado_id WHERE s.sprint_id = sp.id AND we.tipo_estado = 'completado') AS completadas
       FROM ${tbl('sprints')} sp
       ${whereSql}
       ORDER BY sp.id DESC`,
      params
    );
    return rows.map((r) => ({
      ...r,
      equipo_sistemas: r.equipo_sistemas || 'software',
      fecha_inicio: formatDateOnly(r.fecha_inicio),
      fecha_fin: formatDateOnly(r.fecha_fin)
    }));
  }

  async createSprint(data, currentUser) {
    return withActorConnection(currentUser.email, async (conn) => {
      const code = data.codigo || `SPR-${new Date().getFullYear()}-${Date.now().toString().slice(-3)}`;
      const team =
        data.equipo_sistemas === 'hardware' || data.equipo_sistemas === 'software'
          ? data.equipo_sistemas
          : (currentUser?.equipo_sistemas || 'software');
      const [res] = await conn.query(
        `INSERT INTO ${tbl('sprints')} (codigo, nombre, equipo_sistemas, objetivo_sprint, fecha_inicio, fecha_fin, estado, creado_por_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [code, data.nombre, team, data.objetivo_sprint || '', data.fecha_inicio, data.fecha_fin, 'planificado', currentUser.id]
      );
      const [rows] = await conn.query(`SELECT * FROM ${tbl('sprints')} WHERE id = ?`, [res.insertId]);
      return rows[0];
    });
  }

  async updateSprint(id, patch, currentUser) {
    return withActorConnection(currentUser.email, async (conn) => {
      const [[existing]] = await conn.query(`SELECT * FROM ${tbl('sprints')} WHERE id = ? LIMIT 1`, [Number(id)]);
      if (!existing) return null;
      if (patch.estado === 'activo') {
        const spTeam = patch.equipo_sistemas || existing.equipo_sistemas || 'software';
        await conn.query(
          `UPDATE ${tbl('sprints')} SET estado = 'cerrado' WHERE estado = 'activo' AND equipo_sistemas = ? AND id <> ?`,
          [spTeam, Number(id)]
        );
      }
      const fields = [];
      const values = [];
      for (const key of ['nombre', 'equipo_sistemas', 'objetivo_sprint', 'fecha_inicio', 'fecha_fin', 'estado']) {
        if (patch[key] !== undefined) { fields.push(`${key} = ?`); values.push(patch[key]); }
      }
      if (fields.length > 0) {
        values.push(Number(id));
        await conn.query(`UPDATE ${tbl('sprints')} SET ${fields.join(', ')} WHERE id = ?`, values);
      }
      const [rows] = await conn.query(`SELECT * FROM ${tbl('sprints')} WHERE id = ?`, [Number(id)]);
      return rows[0] || null;
    }, { transactional: true });
  }

  async getKanbanData({ sprint_id = null, tipo_solicitud_id = null, asignado_a_id = null, equipo_sistemas = null, incluir_epicas = false, q = '' } = {}, currentUser = null) {
    const team = resolveEffectiveTeam(currentUser, equipo_sistemas);
    const [cols] = await getPool().query(`SELECT * FROM ${tbl('workflow_estados')} WHERE visible_en_kanban = 1 ORDER BY orden ASC`);
    const niveles = incluir_epicas ? 'tarea,subtarea,epica' : 'tarea,subtarea';
    const items = await this.listSolicitudes(
      {
        sprint_id,
        tipo_solicitud_id,
        asignado_a_id,
        q,
        niveles,
        equipo_sistemas: team || undefined,
        solo_mi_equipo: Boolean(team),
        incluir_novedades: false
      },
      currentUser
    );
    items.sort((a, b) => (a.orden_kanban || 0) - (b.orden_kanban || 0) || b.id - a.id);
    return {
      columnas: cols.map((col) => ({
        ...col,
        items: items.filter((it) => it.estado_id === col.id)
      }))
    };
  }

  async reorderKanbanColumn({ estado_id, ordered_ids = [], moved_solicitud_id = null }, currentUser) {
    const targetEstadoId = Number(estado_id);
    if (moved_solicitud_id) {
      const [rows] = await getPool().query(`SELECT id, estado_id FROM ${tbl('solicitudes')} WHERE id = ? LIMIT 1`, [Number(moved_solicitud_id)]);
      if (rows.length === 0) {
        const err = new Error('Tarjeta no encontrada.');
        err.statusCode = 404;
        throw err;
      }
      if (rows[0].estado_id !== targetEstadoId) {
        await this.updateSolicitud(Number(moved_solicitud_id), { estado_id: targetEstadoId }, currentUser);
      }
    }

    await withActorConnection(currentUser.email, async (conn) => {
      const cleanIds = ordered_ids.map(Number);
      for (let i = 0; i < cleanIds.length; i += 1) {
        await conn.query(
          `UPDATE ${tbl('solicitudes')} SET orden_kanban = ? WHERE id = ? AND estado_id = ?`,
          [i + 1, cleanIds[i], targetEstadoId]
        );
      }
      if (cleanIds.length > 0) {
        const placeholders = cleanIds.map(() => '?').join(',');
        await conn.query(
          `UPDATE ${tbl('solicitudes')}
           SET orden_kanban = ?
           WHERE estado_id = ? AND id NOT IN (${placeholders}) AND orden_kanban <= ?`,
          [cleanIds.length + 1, targetEstadoId, ...cleanIds, cleanIds.length]
        );
      }
    }, { transactional: true });

    return { ok: true };
  }

  async reorderBacklogGroup({ sprint_id = null, ordered_ids = [], moved_solicitud_id = null }, currentUser) {
    const targetSprintId = sprint_id ? Number(sprint_id) : null;
    if (moved_solicitud_id) {
      const [rows] = await getPool().query(`SELECT id, sprint_id FROM ${tbl('solicitudes')} WHERE id = ? LIMIT 1`, [Number(moved_solicitud_id)]);
      if (rows.length === 0) {
        const err = new Error('Ítem no encontrado.');
        err.statusCode = 404;
        throw err;
      }
      if ((rows[0].sprint_id || null) !== targetSprintId) {
        await this.updateSolicitud(Number(moved_solicitud_id), { sprint_id: targetSprintId }, currentUser);
      }
    }

    await withActorConnection(currentUser.email, async (conn) => {
      const cleanIds = ordered_ids.map(Number);
      for (let i = 0; i < cleanIds.length; i += 1) {
        await conn.query(
          `UPDATE ${tbl('solicitudes')} SET sprint_id = ?, orden_backlog = ? WHERE id = ?`,
          [targetSprintId, i + 1, cleanIds[i]]
        );
      }
      if (cleanIds.length > 0) {
        const placeholders = cleanIds.map(() => '?').join(',');
        const sprintCond = targetSprintId ? 'sprint_id = ?' : 'sprint_id IS NULL';
        const sprintParams = targetSprintId ? [targetSprintId] : [];
        await conn.query(
          `UPDATE ${tbl('solicitudes')}
           SET orden_backlog = ?
           WHERE ${sprintCond} AND id NOT IN (${placeholders}) AND orden_backlog <= ?`,
          [cleanIds.length + 1, ...sprintParams, ...cleanIds, cleanIds.length]
        );
      }
    }, { transactional: true });

    return { ok: true };
  }

  async _hydrateObjetivosRows(rows) {
    if (!rows || rows.length === 0) return [];
    const pool = getPool();
    const objIds = rows.map((r) => r.id);
    const placeholders = objIds.map(() => '?').join(',');

    const [ownerRows] = await pool.query(
      `SELECT op.objetivo_id, u.id, u.nombre, u.email
       FROM ${tbl('objetivo_propietarios')} op
       INNER JOIN ${tbl('usuarios')} u ON u.id = op.usuario_id
       WHERE op.objetivo_id IN (${placeholders})
       ORDER BY u.nombre ASC`,
      objIds
    );

    const [novRows] = await pool.query(
      `SELECT n.*, u.nombre AS autor_nombre
       FROM ${tbl('objetivo_novedades')} n
       INNER JOIN ${tbl('usuarios')} u ON u.id = n.autor_id
       WHERE n.objetivo_id IN (${placeholders})
       ORDER BY n.creado_en DESC, n.id DESC`,
      objIds
    );

    const results = [];
    for (const obj of rows) {
      const ownersList = ownerRows
        .filter((r) => r.objetivo_id === obj.id)
        .map((r) => ({ id: r.id, nombre: r.nombre, email: r.email }));
      if (ownersList.length === 0 && obj.usuario_id && obj.usuario_nombre) {
        ownersList.push({ id: obj.usuario_id, nombre: obj.usuario_nombre, email: obj.usuario_email });
      }

      const vinculadas = await this._fetchHydratedSolicitudes(
        `s.objetivo_id = ? OR EXISTS(SELECT 1 FROM ${tbl('objetivo_solicitudes')} os WHERE os.objetivo_id = ? AND os.solicitud_id = s.id)`,
        [obj.id, obj.id]
      );

      results.push({
        ...obj,
        fecha_inicio: formatDateOnly(obj.fecha_inicio),
        fecha_fin: formatDateOnly(obj.fecha_fin),
        propietarios: ownersList,
        usuario_id: ownersList[0]?.id || obj.usuario_id || null,
        usuario_nombre: ownersList.map((p) => p.nombre).join(', ') || obj.usuario_nombre || null,
        usuario_email: ownersList[0]?.email || obj.usuario_email || null,
        vinculadas,
        novedades: novRows.filter((n) => n.objetivo_id === obj.id)
      });
    }
    return results;
  }

  async listObjetivos(filters = {}, currentUser = null) {
    const clauses = ['1=1'];
    const params = [];

    const team = resolveEffectiveTeam(currentUser, filters.equipo_sistemas);
    if (team) {
      clauses.push('o.equipo_sistemas = ?');
      params.push(team);
    }

    const ownerFilter = filters.propietario_id || filters.usuario_id;
    if (ownerFilter) {
      const uid = Number(ownerFilter);
      clauses.push(`(o.usuario_id = ? OR EXISTS(SELECT 1 FROM ${tbl('objetivo_propietarios')} op WHERE op.objetivo_id = o.id AND op.usuario_id = ?))`);
      params.push(uid, uid);
    }

    if (filters.estado) {
      clauses.push('LOWER(o.estado) = LOWER(?)');
      params.push(String(filters.estado).trim());
    }

    if (filters.q) {
      clauses.push('(o.titulo LIKE ? OR o.descripcion LIKE ?)');
      const like = `%${String(filters.q).trim()}%`;
      params.push(like, like);
    }

    const bounds = getPeriodBounds(filters.anio, filters.mes);
    const cierre = filters.estado_cierre || 'todos';
    if (bounds) {
      if (cierre === 'no_finalizados') {
        clauses.push('o.fecha_inicio <= ? AND (o.fecha_fin IS NULL OR o.fecha_fin > ?)');
        params.push(bounds.finPeriodo, bounds.finPeriodo);
      } else if (cierre === 'finalizados') {
        clauses.push('o.fecha_fin IS NOT NULL AND o.fecha_fin >= ? AND o.fecha_fin <= ?');
        params.push(bounds.inicioPeriodo, bounds.finPeriodo);
      } else {
        clauses.push('o.fecha_inicio <= ? AND (o.fecha_fin IS NULL OR o.fecha_fin >= ?)');
        params.push(bounds.finPeriodo, bounds.inicioPeriodo);
      }
    } else if (cierre === 'no_finalizados') {
      clauses.push('o.fecha_fin IS NULL');
    } else if (cierre === 'finalizados') {
      clauses.push('o.fecha_fin IS NOT NULL');
    }

    const [rows] = await getPool().query(
      `SELECT o.*, u.nombre AS usuario_nombre, u.email AS usuario_email
       FROM ${tbl('objetivos')} o
       LEFT JOIN ${tbl('usuarios')} u ON u.id = o.usuario_id
       WHERE ${clauses.join(' AND ')}
       ORDER BY o.fecha_inicio DESC, o.id DESC`,
      params
    );

    return this._hydrateObjetivosRows(rows);
  }

  async createObjetivo(data, currentUser) {
    const estados = getObjetivoEstados();
    const resolvedEstado = data.estado ? normalizeLegacyEstado(data.estado, estados) : estados[0];
    if (!resolvedEstado) {
      const err = new Error('Estado de objetivo no permitido.');
      err.statusCode = 400;
      throw err;
    }

    const fechaInicio = resolveFechaInicioInput(data);
    const dt = new Date(`${fechaInicio}T00:00:00`);
    const rawOwners = Array.isArray(data.propietarios_ids) && data.propietarios_ids.length > 0
      ? data.propietarios_ids.map(Number)
      : (data.usuario_id ? [Number(data.usuario_id)] : [currentUser.id]);
    const owners = Array.from(new Set(rawOwners.filter((n) => Number.isFinite(n) && n > 0)));
    if (owners.length === 0) owners.push(currentUser.id);

    const id = await withActorConnection(currentUser.email, async (conn) => {
      const team =
        data.equipo_sistemas === 'hardware' || data.equipo_sistemas === 'software'
          ? data.equipo_sistemas
          : (currentUser?.equipo_sistemas || 'software');
      const [res] = await conn.query(
        `INSERT INTO ${tbl('objetivos')}
           (usuario_id, equipo_sistemas, anio, mes, fecha_inicio, fecha_fin, titulo, descripcion, peso_porcentaje, estado, progreso_porcentaje, creado_por_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          owners[0],
          team,
          dt.getFullYear(),
          dt.getMonth() + 1,
          fechaInicio,
          formatDateOnly(data.fecha_fin) || null,
          data.titulo,
          data.descripcion || '',
          Number(data.peso_porcentaje || 25),
          resolvedEstado,
          Number(data.progreso_porcentaje || 0),
          currentUser.id
        ]
      );
      for (const uid of owners) {
        await conn.query(`INSERT IGNORE INTO ${tbl('objetivo_propietarios')} (objetivo_id, usuario_id) VALUES (?, ?)`, [res.insertId, uid]);
      }
      return res.insertId;
    }, { transactional: true });

    const [rows] = await getPool().query(
      `SELECT o.*, u.nombre AS usuario_nombre, u.email AS usuario_email
       FROM ${tbl('objetivos')} o
       LEFT JOIN ${tbl('usuarios')} u ON u.id = o.usuario_id
       WHERE o.id = ? LIMIT 1`,
      [id]
    );
    const [hydrated] = await this._hydrateObjetivosRows(rows);
    return hydrated;
  }

  async updateObjetivo(id, patch, currentUser) {
    const estados = getObjetivoEstados();
    let resolvedEstado;
    if (patch.estado !== undefined) {
      resolvedEstado = normalizeLegacyEstado(patch.estado, estados);
      if (!resolvedEstado) {
        const err = new Error('Estado de objetivo no permitido.');
        err.statusCode = 400;
        throw err;
      }
    }

    await withActorConnection(currentUser.email, async (conn) => {
      const fields = [];
      const values = [];

      if (patch.fecha_inicio !== undefined) {
        const fIni = formatDateOnly(patch.fecha_inicio);
        if (fIni) {
          const dt = new Date(`${fIni}T00:00:00`);
          fields.push('fecha_inicio = ?', 'anio = ?', 'mes = ?');
          values.push(fIni, dt.getFullYear(), dt.getMonth() + 1);
        }
      }
      if (patch.fecha_fin !== undefined) {
        fields.push('fecha_fin = ?');
        values.push(patch.fecha_fin ? formatDateOnly(patch.fecha_fin) : null);
      }
      if (resolvedEstado !== undefined) {
        fields.push('estado = ?');
        values.push(resolvedEstado);
      }
      for (const k of ['titulo', 'descripcion', 'peso_porcentaje', 'progreso_porcentaje']) {
        if (patch[k] !== undefined) {
          fields.push(`${k} = ?`);
          values.push(patch[k]);
        }
      }

      if (Array.isArray(patch.propietarios_ids) && patch.propietarios_ids.length > 0) {
        const owners = Array.from(new Set(patch.propietarios_ids.map(Number).filter((n) => n > 0)));
        if (owners.length > 0) {
          await conn.query(`DELETE FROM ${tbl('objetivo_propietarios')} WHERE objetivo_id = ?`, [Number(id)]);
          for (const uid of owners) {
            await conn.query(`INSERT IGNORE INTO ${tbl('objetivo_propietarios')} (objetivo_id, usuario_id) VALUES (?, ?)`, [Number(id), uid]);
          }
          fields.push('usuario_id = ?');
          values.push(owners[0]);
        }
      } else if (patch.usuario_id !== undefined && patch.usuario_id !== null) {
        await conn.query(`INSERT IGNORE INTO ${tbl('objetivo_propietarios')} (objetivo_id, usuario_id) VALUES (?, ?)`, [Number(id), Number(patch.usuario_id)]);
        fields.push('usuario_id = ?');
        values.push(Number(patch.usuario_id));
      }

      if (fields.length > 0) {
        values.push(Number(id));
        await conn.query(`UPDATE ${tbl('objetivos')} SET ${fields.join(', ')} WHERE id = ?`, values);
      }
    }, { transactional: true });

    const [rows] = await getPool().query(
      `SELECT o.*, u.nombre AS usuario_nombre, u.email AS usuario_email
       FROM ${tbl('objetivos')} o
       LEFT JOIN ${tbl('usuarios')} u ON u.id = o.usuario_id
       WHERE o.id = ? LIMIT 1`,
      [Number(id)]
    );
    if (rows.length === 0) return null;
    const [hydrated] = await this._hydrateObjetivosRows(rows);
    return hydrated;
  }

  async addObjetivoNovedad(objetivoId, data, currentUser) {
    const [existsRows] = await getPool().query(`SELECT id FROM ${tbl('objetivos')} WHERE id = ? LIMIT 1`, [Number(objetivoId)]);
    if (existsRows.length === 0) return null;

    let resolvedEstado = null;
    if (data.estado_objetivo) {
      resolvedEstado = normalizeLegacyEstado(data.estado_objetivo, getObjetivoEstados());
      if (!resolvedEstado) {
        const err = new Error('Estado de objetivo no permitido.');
        err.statusCode = 400;
        throw err;
      }
    }

    const novId = await withActorConnection(currentUser.email, async (conn) => {
      const [res] = await conn.query(
        `INSERT INTO ${tbl('objetivo_novedades')} (objetivo_id, autor_id, contenido, progreso_porcentaje, estado_objetivo)
         VALUES (?, ?, ?, ?, ?)`,
        [Number(objetivoId), currentUser.id, data.contenido, data.progreso_porcentaje ?? null, resolvedEstado]
      );

      const objFields = [];
      const objValues = [];
      if (data.progreso_porcentaje !== undefined && data.progreso_porcentaje !== null) {
        objFields.push('progreso_porcentaje = ?');
        objValues.push(Number(data.progreso_porcentaje));
      }
      if (resolvedEstado) {
        objFields.push('estado = ?');
        objValues.push(resolvedEstado);
      }
      if (objFields.length > 0) {
        objValues.push(Number(objetivoId));
        await conn.query(`UPDATE ${tbl('objetivos')} SET ${objFields.join(', ')} WHERE id = ?`, objValues);
      }
      return res.insertId;
    }, { transactional: true });

    const [novRows] = await getPool().query(
      `SELECT n.*, u.nombre AS autor_nombre
       FROM ${tbl('objetivo_novedades')} n
       INNER JOIN ${tbl('usuarios')} u ON u.id = n.autor_id
       WHERE n.id = ? LIMIT 1`,
      [novId]
    );
    const [objRows] = await getPool().query(
      `SELECT o.*, u.nombre AS usuario_nombre, u.email AS usuario_email
       FROM ${tbl('objetivos')} o
       LEFT JOIN ${tbl('usuarios')} u ON u.id = o.usuario_id
       WHERE o.id = ? LIMIT 1`,
      [Number(objetivoId)]
    );
    const [hydratedObj] = await this._hydrateObjetivosRows(objRows);
    return {
      novedad: novRows[0],
      objetivo: hydratedObj
    };
  }

  async deleteObjetivo(id, currentUser) {
    return withActorConnection(currentUser.email, async (conn) => {
      const [res] = await conn.query(`DELETE FROM ${tbl('objetivos')} WHERE id = ?`, [Number(id)]);
      return res.affectedRows > 0;
    });
  }

  async linkSolicitudToObjetivo(objetivoId, solicitudId) {
    await getPool().query(`INSERT IGNORE INTO ${tbl('objetivo_solicitudes')} (objetivo_id, solicitud_id) VALUES (?, ?)`, [Number(objetivoId), Number(solicitudId)]);
    return true;
  }

  async unlinkSolicitudFromObjetivo(objetivoId, solicitudId) {
    await getPool().query(`DELETE FROM ${tbl('objetivo_solicitudes')} WHERE objetivo_id = ? AND solicitud_id = ?`, [Number(objetivoId), Number(solicitudId)]);
    return true;
  }

  async getDashboardData(currentUser, filters = {}) {
    const team = resolveEffectiveTeam(currentUser, filters?.equipo_sistemas);
    const defaults = defaultDashboardRange();
    const desde = filters?.desde || defaults.desde;
    const hasta = filters?.hasta || defaults.hasta;

    const novClauses = ['n.creado_en BETWEEN ? AND ?'];
    const novParams = [`${desde} 00:00:00`, `${hasta} 23:59:59`];
    if (!currentUser.es_equipo_sistemas) novClauses.push("n.visibilidad = 'publica'");
    if (team) {
      novClauses.push('s.equipo_sistemas = ?');
      novParams.push(team);
    }

    const [visible, sprints, [recentNovs]] = await Promise.all([
      this.listSolicitudes(
        {
          ...(team ? { equipo_sistemas: team, solo_mi_equipo: true } : {}),
          desde,
          hasta,
          incluir_novedades: false
        },
        currentUser
      ),
      this.listSprints({ equipo_sistemas: team }, currentUser),
      getPool().query(
        `SELECT n.*, s.codigo AS solicitud_codigo, s.titulo AS solicitud_titulo, u.nombre AS autor_nombre
         FROM ${tbl('novedades')} n
         INNER JOIN ${tbl('solicitudes')} s ON s.id = n.solicitud_id
         INNER JOIN ${tbl('usuarios')} u ON u.id = n.autor_id
         WHERE ${novClauses.join(' AND ')}
         ORDER BY n.creado_en DESC LIMIT 8`,
        novParams
      )
    ]);

    const activas = visible.filter((s) => !s.estado_es_final);
    const resueltas = visible.filter((s) => s.estado_tipo === 'completado');
    const bloqueadas = visible.filter((s) => s.estado_tipo === 'bloqueado' || s.esta_bloqueada);
    const pendAprob = visible.filter((s) => s.estado_aprobacion === 'pendiente');
    const criticas = activas.filter((s) => (s.prioridad_sistemas || s.prioridad_usuario) === 'critica');

    const porEstadoMap = new Map();
    const porCategoriaMap = new Map();
    const cargaTecnicosMap = new Map();

    for (const s of visible) {
      porEstadoMap.set(s.estado_nombre, { nombre: s.estado_nombre, color: s.estado_color, cantidad: (porEstadoMap.get(s.estado_nombre)?.cantidad || 0) + 1 });
      const cat = s.tipo_categoria || 'soporte';
      porCategoriaMap.set(cat, (porCategoriaMap.get(cat) || 0) + 1);
      if (s.asignado_nombre && !s.estado_es_final) {
        cargaTecnicosMap.set(s.asignado_nombre, (cargaTecnicosMap.get(s.asignado_nombre) || 0) + 1);
      }
    }

    const sprintActivo = sprints.find((sp) => sp.estado === 'activo') || null;

    return {
      periodo: { desde, hasta },
      kpis: {
        total_visibles: visible.length,
        activas: activas.length,
        resueltas: resueltas.length,
        bloqueadas: bloqueadas.length,
        pendientes_aprobacion: pendAprob.length,
        criticas: criticas.length
      },
      sprint_activo: sprintActivo,
      por_estado: Array.from(porEstadoMap.values()),
      por_categoria: Array.from(porCategoriaMap.entries()).map(([categoria, cantidad]) => ({ categoria, cantidad })),
      carga_tecnicos: Array.from(cargaTecnicosMap.entries()).map(([tecnico, activasCount]) => ({ tecnico, activas: activasCount })),
      pendientes_aprobacion_lista: pendAprob.slice(0, 5),
      recientes: visible.slice(0, 6),
      actividad_reciente: recentNovs
    };
  }

  async getAvancesReportData({ desde, hasta, solicitud_id = null, area_id = null, asignado_a_id = null, equipo_sistemas = null }) {
    const clauses = ['n.creado_en BETWEEN ? AND ?'];
    const params = [`${desde} 00:00:00`, `${hasta} 23:59:59`];
    if (equipo_sistemas) { clauses.push('s.equipo_sistemas = ?'); params.push(equipo_sistemas); }
    if (solicitud_id) { clauses.push('s.id = ?'); params.push(Number(solicitud_id)); }
    if (area_id) { clauses.push('s.area_id = ?'); params.push(Number(area_id)); }
    if (asignado_a_id) { clauses.push('s.asignado_a_id = ?'); params.push(Number(asignado_a_id)); }

    const [rows] = await getPool().query(
      `SELECT n.id AS novedad_id, DATE_FORMAT(n.creado_en, '%Y-%m-%d %H:%i:%s') AS fecha,
              n.tipo_novedad, n.visibilidad, n.contenido, n.horas_hombre,
              u.nombre AS autor_nombre,
              s.id AS solicitud_id, s.codigo AS solicitud_codigo, s.titulo AS solicitud_titulo,
              s.equipo_sistemas, s.nivel_jerarquia, we.nombre AS estado_nombre,
              COALESCE(a.nombre, 'Sin área') AS area_nombre,
              COALESCE(ua.nombre, 'Sin asignar') AS asignado_nombre
       FROM ${tbl('novedades')} n
       INNER JOIN ${tbl('solicitudes')} s ON s.id = n.solicitud_id
       INNER JOIN ${tbl('usuarios')} u ON u.id = n.autor_id
       INNER JOIN ${tbl('workflow_estados')} we ON we.id = s.estado_id
       LEFT JOIN ${tbl('areas')} a ON a.id = s.area_id
       LEFT JOIN ${tbl('usuarios')} ua ON ua.id = s.asignado_a_id
       WHERE ${clauses.join(' AND ')}
       ORDER BY n.creado_en ASC`,
      params
    );
    return rows;
  }

  async getGerencialReportData({ desde, hasta, equipo_sistemas = null }) {
    const startStr = `${desde} 00:00:00`;
    const endStr = `${hasta} 23:59:59`;
    const all = equipo_sistemas
      ? await this._fetchHydratedSolicitudes('s.equipo_sistemas = ?', [equipo_sistemas])
      : await this._fetchHydratedSolicitudes('1=1', []);
    const enPeriodo = all.filter((s) => {
      const f = new Date(s.creado_en).toISOString().slice(0, 19).replace('T', ' ');
      return f >= startStr && f <= endStr;
    });
    const novs = await this.getAvancesReportData({ desde, hasta, equipo_sistemas });
    const objetivos = await this.listObjetivos({ equipo_sistemas });
    const areas = await this.listAreas();

    const resueltas = enPeriodo.filter((s) => s.estado_tipo === 'completado');
    const activas = all.filter((s) => !s.estado_es_final);
    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');
    const slaVencidas = activas.filter((s) => s.fecha_limite_sla && String(s.fecha_limite_sla) < nowStr);
    const horasPeriodo = novs.reduce((acc, n) => acc + Number(n.horas_hombre || 0), 0);
    const promObj = objetivos.length > 0
      ? Math.round(objetivos.reduce((acc, o) => acc + Number(o.progreso_porcentaje || 0), 0) / objetivos.length)
      : 0;

    return {
      kpis: {
        ingresadas: enPeriodo.length,
        resueltas: resueltas.length,
        activas: activas.length,
        sla_vencidas: slaVencidas.length,
        horas_periodo: Number(horasPeriodo.toFixed(1)),
        promedio_objetivos: promObj,
        soporte_count: enPeriodo.filter((s) => s.tipo_categoria !== 'proyecto').length,
        proyecto_count: enPeriodo.filter((s) => s.tipo_categoria === 'proyecto').length
      },
      por_area: areas.map((a) => ({
        area: a.nombre,
        total: enPeriodo.filter((s) => s.area_id === a.id).length,
        activas: activas.filter((s) => s.area_id === a.id).length
      })),
      objetivos_equipo: objetivos,
      criticas_activas: activas.filter((s) => (s.prioridad_sistemas || s.prioridad_usuario) === 'critica')
    };
  }

  async addNotificationLog(entry) {
    const [res] = await getPool().query(
      `INSERT INTO ${tbl('notificaciones_log')} (canal, destinatarios, asunto, solicitud_id, novedad_id, estado, detalle_error) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [entry.canal, entry.destinatarios, entry.asunto, entry.solicitud_id || null, entry.novedad_id || null, entry.estado || 'enviado', entry.detalle_error || null]
    );
    return { id: res.insertId, ...entry };
  }

  async listNotificationLogs() {
    const [rows] = await getPool().query(`SELECT * FROM ${tbl('notificaciones_log')} ORDER BY id DESC LIMIT 100`);
    return rows;
  }

  async savePushSubscription(email, subscription) {
    const clean = String(email).toLowerCase();
    const [existing] = await getPool().query(
      `SELECT id, subscription FROM ${tbl('push_subscriptions')} WHERE email = ?`,
      [clean]
    );
    const already = existing.find((row) => parseJsonSafe(row.subscription, {})?.endpoint === subscription?.endpoint);
    if (already) return { id: already.id, email: clean, subscription };

    const [res] = await getPool().query(`INSERT INTO ${tbl('push_subscriptions')} (email, subscription) VALUES (?, ?)`, [
      clean,
      JSON.stringify(subscription)
    ]);
    return { id: res.insertId, email: clean, subscription };
  }

  async getPushSubscriptionsByEmails(emails = []) {
    const cleanEmails = Array.from(new Set((emails || []).map((e) => String(e || '').trim().toLowerCase()).filter(Boolean)));
    if (cleanEmails.length === 0) return [];
    const placeholders = cleanEmails.map(() => '?').join(',');
    const [rows] = await getPool().query(
      `SELECT id, email, subscription FROM ${tbl('push_subscriptions')} WHERE LOWER(email) IN (${placeholders})`,
      cleanEmails
    );
    return rows.map((r) => ({ ...r, subscription: parseJsonSafe(r.subscription, null) })).filter((r) => r.subscription);
  }

  async deletePushSubscriptionById(id) {
    await getPool().query(`DELETE FROM ${tbl('push_subscriptions')} WHERE id = ?`, [Number(id)]);
  }

  async deletePushSubscriptionByEndpoint(email, endpoint) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanEndpoint = String(endpoint || '').trim();
    if (!cleanEmail || !cleanEndpoint) return { deleted: 0 };
    const [existing] = await getPool().query(
      `SELECT id, subscription FROM ${tbl('push_subscriptions')} WHERE LOWER(email) = ?`,
      [cleanEmail]
    );
    const ids = existing
      .filter((row) => parseJsonSafe(row.subscription, {})?.endpoint === cleanEndpoint)
      .map((row) => row.id);
    if (ids.length === 0) return { deleted: 0 };
    const placeholders = ids.map(() => '?').join(',');
    const [res] = await getPool().query(
      `DELETE FROM ${tbl('push_subscriptions')} WHERE id IN (${placeholders})`,
      ids
    );
    return { deleted: Number(res?.affectedRows || ids.length) };
  }

  async listAuditoria(filters = {}, currentUser = null) {
    const isSysadmin = Boolean(!currentUser || currentUser.es_sysadmin || currentUser.roles?.includes('sysadmin'));
    const teamFilter = isSysadmin
      ? (filters.equipo_sistemas === 'hardware' || filters.equipo_sistemas === 'software' ? filters.equipo_sistemas : null)
      : (currentUser?.equipo_sistemas || resolveUserTeam(currentUser?.roles) || 'software');

    const clauses = ['1=1'];
    const params = [];
    if (!isSysadmin) {
      clauses.push("tabla_nombre IN ('solicitudes', 'novedades', 'sprints', 'objetivos')");
    }
    if (filters.tabla_nombre) { clauses.push('tabla_nombre = ?'); params.push(filters.tabla_nombre); }
    if (filters.operacion) { clauses.push('operacion = ?'); params.push(filters.operacion); }
    if (filters.usuario_actor) { clauses.push('usuario_actor LIKE ?'); params.push(`%${filters.usuario_actor}%`); }

    const [rows] = await getPool().query(
      `SELECT * FROM ${tbl('auditoria')} WHERE ${clauses.join(' AND ')} ORDER BY id DESC LIMIT 400`,
      params
    );
    let parsed = rows.map((r) => ({
      ...r,
      datos_anteriores_json: parseJsonSafe(r.datos_anteriores_json, null),
      datos_nuevos_json: parseJsonSafe(r.datos_nuevos_json, null)
    }));

    if (teamFilter) {
      const pool = getPool();
      const [[solIdsRows], [spIdsRows], [objIdsRows]] = await Promise.all([
        pool.query(`SELECT id FROM ${tbl('solicitudes')} WHERE equipo_sistemas = ?`, [teamFilter]),
        pool.query(`SELECT id FROM ${tbl('sprints')} WHERE equipo_sistemas = ?`, [teamFilter]),
        pool.query(`SELECT id FROM ${tbl('objetivos')} WHERE equipo_sistemas = ?`, [teamFilter])
      ]);
      const solSet = new Set(solIdsRows.map((x) => String(x.id)));
      const spSet = new Set(spIdsRows.map((x) => String(x.id)));
      const objSet = new Set(objIdsRows.map((x) => String(x.id)));

      parsed = parsed.filter((a) => {
        if (a.tabla_nombre === 'solicitudes') {
          const recTeam = a.datos_nuevos_json?.equipo_sistemas || a.datos_anteriores_json?.equipo_sistemas;
          return recTeam ? recTeam === teamFilter : solSet.has(String(a.registro_id));
        }
        if (a.tabla_nombre === 'novedades') {
          const solId = a.datos_nuevos_json?.solicitud_id || a.datos_anteriores_json?.solicitud_id;
          return solId ? solSet.has(String(solId)) : false;
        }
        if (a.tabla_nombre === 'sprints') {
          const recTeam = a.datos_nuevos_json?.equipo_sistemas || a.datos_anteriores_json?.equipo_sistemas;
          return recTeam ? recTeam === teamFilter : spSet.has(String(a.registro_id));
        }
        if (a.tabla_nombre === 'objetivos') {
          const recTeam = a.datos_nuevos_json?.equipo_sistemas || a.datos_anteriores_json?.equipo_sistemas;
          return recTeam ? recTeam === teamFilter : objSet.has(String(a.registro_id));
        }
        return isSysadmin;
      });
    }

    return parsed.slice(0, 200);
  }

  async getOperationalResetSummary() {
    const pool = getPool();
    const [[[solRow]], [[agiRow]], [[spRow]], [[objRow]], [[notifRow]], [[audRow]]] = await Promise.all([
      pool.query(`SELECT COUNT(*) AS cnt FROM ${tbl('solicitudes')} WHERE nivel_jerarquia = 'solicitud'`),
      pool.query(`SELECT COUNT(*) AS cnt FROM ${tbl('solicitudes')} WHERE nivel_jerarquia IN ('epica','tarea','subtarea')`),
      pool.query(`SELECT COUNT(*) AS cnt FROM ${tbl('sprints')}`),
      pool.query(`SELECT COUNT(*) AS cnt FROM ${tbl('objetivos')}`),
      pool.query(`SELECT COUNT(*) AS cnt FROM ${tbl('notificaciones_log')}`),
      pool.query(`SELECT COUNT(*) AS cnt FROM ${tbl('auditoria')}`)
    ]);
    return {
      solicitudes: Number(solRow?.cnt || 0),
      items_agiles: Number(agiRow?.cnt || 0),
      sprints: Number(spRow?.cnt || 0),
      objetivos: Number(objRow?.cnt || 0),
      notificaciones_log: Number(notifRow?.cnt || 0),
      auditoria: Number(audRow?.cnt || 0)
    };
  }

  async resetOperationalData(options = {}, currentUser = null) {
    const isSysadmin = Boolean(currentUser?.es_sysadmin || currentUser?.roles?.includes('sysadmin'));
    if (!isSysadmin) {
      const err = new Error('Solo usuarios Sysadmin pueden reiniciar los datos operativos.');
      err.statusCode = 403;
      throw err;
    }
    if (String(options.confirmacion || '').trim().toLowerCase() !== 'vaciar') {
      const err = new Error('Debés escribir exactamente "vaciar" para confirmar el reinicio.');
      err.statusCode = 400;
      throw err;
    }

    const incSol = Boolean(options.incluir_solicitudes);
    const incAgiles = Boolean(options.incluir_items_agiles);
    const incSprints = Boolean(options.incluir_sprints);
    const incObjetivos = Boolean(options.incluir_objetivos);
    const incNotifLog = Boolean(options.incluir_notificaciones_log);

    if (!incSol && !incAgiles && !incSprints && !incObjetivos && !incNotifLog) {
      const err = new Error('Seleccioná al menos un bloque de datos para vaciar.');
      err.statusCode = 400;
      throw err;
    }
    if ((incObjetivos || incNotifLog) && !incAgiles) {
      const err = new Error('Para eliminar objetivos o el historial de informes/notificaciones debés seleccionar también Tareas, Épicas y Subtareas.');
      err.statusCode = 400;
      throw err;
    }

    const eliminados = {
      solicitudes: 0,
      items_agiles: 0,
      novedades: 0,
      adjuntos: 0,
      sprints: 0,
      objetivos: 0,
      notificaciones_log: 0
    };

    await withActorConnection(currentUser.email, async (conn) => {
      const niveles = [];
      if (incSol) niveles.push('solicitud');
      if (incAgiles) niveles.push('subtarea', 'tarea', 'epica');

      if (niveles.length > 0) {
        const levelPh = niveles.map(() => '?').join(',');
        const [rows] = await conn.query(
          `SELECT id, nivel_jerarquia FROM ${tbl('solicitudes')} WHERE nivel_jerarquia IN (${levelPh})`,
          niveles
        );
        const ids = rows.map((r) => r.id);
        for (const r of rows) {
          if (r.nivel_jerarquia === 'solicitud') eliminados.solicitudes += 1;
          else eliminados.items_agiles += 1;
        }

        if (ids.length > 0) {
          const idPh = ids.map(() => '?').join(',');
          await conn.query(
            `UPDATE ${tbl('solicitudes')} SET padre_id = NULL WHERE padre_id IN (${idPh})`,
            ids
          );
          await conn.query(
            `UPDATE ${tbl('solicitudes')} SET epica_id = NULL WHERE epica_id IN (${idPh})`,
            ids
          );
          await conn.query(
            `UPDATE ${tbl('solicitudes')} SET clonada_desde_id = NULL WHERE clonada_desde_id IN (${idPh})`,
            ids
          );

          const [adjDel] = await conn.query(`DELETE FROM ${tbl('adjuntos')} WHERE solicitud_id IN (${idPh})`, ids);
          eliminados.adjuntos = Number(adjDel?.affectedRows || 0);

          const [novDel] = await conn.query(`DELETE FROM ${tbl('novedades')} WHERE solicitud_id IN (${idPh})`, ids);
          eliminados.novedades = Number(novDel?.affectedRows || 0);

          await conn.query(`DELETE FROM ${tbl('solicitud_autorizadores')} WHERE solicitud_id IN (${idPh})`, ids);
          await conn.query(`DELETE FROM ${tbl('solicitud_checklist')} WHERE solicitud_id IN (${idPh})`, ids);
          await conn.query(`DELETE FROM ${tbl('solicitud_seguidores')} WHERE solicitud_id IN (${idPh})`, ids);
          await conn.query(
            `DELETE FROM ${tbl('solicitud_relaciones')} WHERE solicitud_origen_id IN (${idPh}) OR solicitud_destino_id IN (${idPh})`,
            [...ids, ...ids]
          );
          await conn.query(`DELETE FROM ${tbl('objetivo_solicitudes')} WHERE solicitud_id IN (${idPh})`, ids);
          await conn.query(`DELETE FROM ${tbl('solicitudes')} WHERE id IN (${idPh})`, ids);
        }

        if (incAgiles) {
          await conn.query(`DELETE FROM ${tbl('epica_cierre_pendiente')}`);
        }
      }

      if (incSprints) {
        await conn.query(`UPDATE ${tbl('solicitudes')} SET sprint_id = NULL WHERE sprint_id IS NOT NULL`);
        const [spDel] = await conn.query(`DELETE FROM ${tbl('sprints')}`);
        eliminados.sprints = Number(spDel?.affectedRows || 0);
      }

      if (incObjetivos) {
        await conn.query(`UPDATE ${tbl('solicitudes')} SET objetivo_id = NULL WHERE objetivo_id IS NOT NULL`);
        await conn.query(`DELETE FROM ${tbl('objetivo_solicitudes')}`);
        await conn.query(`DELETE FROM ${tbl('objetivo_novedades')}`);
        await conn.query(`DELETE FROM ${tbl('objetivo_propietarios')}`);
        const [objDel] = await conn.query(`DELETE FROM ${tbl('objetivos')}`);
        eliminados.objetivos = Number(objDel?.affectedRows || 0);
      }

      if (incNotifLog) {
        const [notifDel] = await conn.query(`DELETE FROM ${tbl('notificaciones_log')}`);
        eliminados.notificaciones_log = Number(notifDel?.affectedRows || 0);
      }

      // La tabla auditoria NUNCA se vacía y registra explícitamente el reinicio
      await conn.query(
        `INSERT INTO ${tbl('auditoria')} (tabla_nombre, registro_id, operacion, usuario_actor, datos_anteriores_json, datos_nuevos_json)
         VALUES ('sistema_mantenimiento', 'reset_operativo', 'DELETE', ?, ?, ?)`,
        [
          currentUser.email,
          JSON.stringify({
            opciones: {
              incluir_solicitudes: incSol,
              incluir_items_agiles: incAgiles,
              incluir_sprints: incSprints,
              incluir_objetivos: incObjetivos,
              incluir_notificaciones_log: incNotifLog
            },
            eliminados
          }),
          JSON.stringify({
            accion: 'reinicio_operativo_selectivo',
            auditoria_preservada: true,
            maestros_preservados: true
          })
        ]
      );
    }, { transactional: true });

    const resumen_actual = await this.getOperationalResetSummary();
    return { ok: true, eliminados, resumen_actual };
  }

  async ensureUploadChunksTable() {
    if (this._uploadChunksReady) return;
    const tableName = tbl('upload_chunks');
    const p = tableName.slice(0, tableName.length - 'upload_chunks'.length);
    await getPool().query(
      `CREATE TABLE IF NOT EXISTS \`${tableName}\` (
        \`upload_id\` VARCHAR(64) NOT NULL,
        \`solicitud_id\` INT NOT NULL,
        \`usuario_id\` INT NOT NULL,
        \`chunk_index\` INT NOT NULL,
        \`total_chunks\` INT NOT NULL,
        \`contenido\` MEDIUMBLOB NOT NULL,
        \`creado_en\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (\`upload_id\`, \`chunk_index\`),
        KEY \`idx_${p}uc_solicitud\` (\`solicitud_id\`),
        KEY \`idx_${p}uc_creado\` (\`creado_en\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
    );
    this._uploadChunksReady = true;
  }

  async saveUploadChunk({ upload_id, solicitud_id, usuario_id, chunk_index, total_chunks, buffer }) {
    await this.ensureUploadChunksTable();
    const tableName = tbl('upload_chunks');
    // Limpiar bloques huérfanos mayores a 1 hora de forma oportunista
    await getPool().query(
      `DELETE FROM ${tableName} WHERE creado_en < DATE_SUB(NOW(), INTERVAL 1 HOUR)`
    ).catch(() => {});
    await getPool().query(
      `INSERT INTO ${tableName} (upload_id, solicitud_id, usuario_id, chunk_index, total_chunks, contenido)
       VALUES (?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         solicitud_id = VALUES(solicitud_id),
         usuario_id = VALUES(usuario_id),
         total_chunks = VALUES(total_chunks),
         contenido = VALUES(contenido),
         creado_en = CURRENT_TIMESTAMP`,
      [String(upload_id), Number(solicitud_id), Number(usuario_id), Number(chunk_index), Number(total_chunks), buffer]
    );
  }

  async getUploadChunks({ upload_id, solicitud_id, usuario_id }) {
    await this.ensureUploadChunksTable();
    const [rows] = await getPool().query(
      `SELECT upload_id, solicitud_id, usuario_id, chunk_index, total_chunks, contenido
       FROM ${tbl('upload_chunks')}
       WHERE upload_id = ? AND solicitud_id = ? AND usuario_id = ?
       ORDER BY chunk_index ASC`,
      [String(upload_id), Number(solicitud_id), Number(usuario_id)]
    );
    return rows;
  }

  async deleteUploadChunks(upload_id) {
    await this.ensureUploadChunksTable();
    await getPool().query(`DELETE FROM ${tbl('upload_chunks')} WHERE upload_id = ?`, [String(upload_id)]);
  }
}

module.exports = { MysqlRepository };
