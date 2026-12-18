'use strict';

const mysql = require('mysql2/promise');
const { getTlsConfig } = require('@don-yeyo/security-kit');

let pool = null;

function buildDbConfig() {
  const host = process.env.DB_HOST || 'localhost';
  const port = Number(process.env.DB_PORT || 3306);
  const user = process.env.DB_USER || '';
  const password = process.env.DB_PASS || '';
  const database = process.env.DB_NAME || 'dy_planner_db';

  const config = {
    host,
    port,
    user,
    password,
    database,
    waitForConnections: true,
    connectionLimit: Number(process.env.DB_POOL_LIMIT || 10),
    queueLimit: 0,
    charset: 'utf8mb4',
    timezone: 'Z'
  };

  if (process.env.DB_USE_SSL === 'true') {
    config.ssl = getTlsConfig({ envVar: 'DB_SSL_REJECT_UNAUTHORIZED' });
  }

  return config;
}

function getPool() {
  if (!pool) {
    pool = mysql.createPool(buildDbConfig());
  }
  return pool;
}

/**
 * Ejecuta una operación SQL dentro de una conexión (y opcional transacción)
 * seteando `@app_current_user` para que los triggers de auditoría registren al actor.
 */
async function withActorConnection(actorEmail, fn, { transactional = false } = {}) {
  const conn = await getPool().getConnection();
  try {
    await conn.query('SET @app_current_user = ?', [actorEmail || 'sistema@donyeyo.com.ar']);
    if (transactional) {
      await conn.beginTransaction();
    }
    const result = await fn(conn);
    if (transactional) {
      await conn.commit();
    }
    return result;
  } catch (err) {
    if (transactional) {
      try {
        await conn.rollback();
      } catch {
        // Ignorar error de rollback secundario
      }
    }
    throw err;
  } finally {
    try {
      await conn.query('SET @app_current_user = NULL');
    } catch {
      // Ignorar limpieza de variable de sesión
    }
    conn.release();
  }
}

async function pingDatabase() {
  const conn = await getPool().getConnection();
  try {
    await conn.ping();
    return true;
  } finally {
    conn.release();
  }
}

module.exports = {
  getPool,
  withActorConnection,
  pingDatabase
};
