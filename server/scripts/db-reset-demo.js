'use strict';

const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });

const { getPool } = require('../config/db');
const { tbl, getTablePrefix } = require('../config/tables');

/**
 * Reinicia / vacía los datos transaccionales (solicitudes ficticias, novedades, adjuntos,
 * sprints, objetivos, notificaciones y auditoría), conservando intactas todas las tablas maestras.
 * Usar `--clean-demo-users` para limpiar también usuarios demo manteniendo a gabrielt@donyeyo.com.ar.
 */
async function resetDemo() {
  const cleanUsers = process.argv.includes('--clean-demo-users');
  const pool = getPool();
  const conn = await pool.getConnection();
  const prefix = getTablePrefix();

  try {
    await conn.beginTransaction();
    await conn.query('SET FOREIGN_KEY_CHECKS = 0');

    const transactionalTables = [
      'adjuntos',
      'novedades',
      'solicitud_checklist',
      'solicitud_autorizadores',
      'solicitud_seguidores',
      'solicitud_relaciones',
      'objetivo_solicitudes',
      'objetivo_novedades',
      'objetivo_propietarios',
      'solicitudes',
      'objetivos',
      'sprints',
      'notificaciones_log',
      'auditoria'
    ];

    for (const name of transactionalTables) {
      await conn.query(`TRUNCATE TABLE \`${tbl(name)}\``);
    }

    if (cleanUsers) {
      await conn.query(`DELETE FROM \`${tbl('reglas_aprobacion')}\``);
      await conn.query(`DELETE FROM \`${tbl('usuario_notificadores')}\``);
      await conn.query(
        `DELETE ur FROM \`${tbl('usuario_roles')}\` ur
         INNER JOIN \`${tbl('usuarios')}\` u ON u.id = ur.usuario_id
         WHERE LOWER(u.email) <> 'gabrielt@donyeyo.com.ar'`
      );
      await conn.query(
        `DELETE FROM \`${tbl('usuarios')}\` WHERE LOWER(email) <> 'gabrielt@donyeyo.com.ar'`
      );
    }

    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
    await conn.commit();
    console.log(`[db:reset-demo] OK — Datos transaccionales "${prefix}*" vaciados. Tablas maestras intactas.${cleanUsers ? ' Usuarios demo removidos.' : ''}`);
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
    await pool.end();
  }
}

resetDemo().catch((err) => {
  console.error('[db:reset-demo] Error:', err.message);
  process.exit(1);
});
