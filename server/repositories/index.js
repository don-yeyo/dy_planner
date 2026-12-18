'use strict';

const { MemoryRepository } = require('./memoryRepository');
const { MysqlRepository } = require('./mysqlRepository');

let activeRepository = null;

function resolveRepositoryDriver() {
  const explicit = String(process.env.DB_DRIVER || '').trim().toLowerCase();
  if (explicit === 'memory' || explicit === 'mysql') return explicit;
  if (process.env.NODE_ENV === 'test') return 'memory';
  return 'mysql';
}

function getRepository() {
  if (!activeRepository) {
    const driver = resolveRepositoryDriver();
    activeRepository = driver === 'memory' ? new MemoryRepository() : new MysqlRepository();
  }
  return activeRepository;
}

function setRepositoryForTests(repo) {
  activeRepository = repo;
}

module.exports = {
  resolveRepositoryDriver,
  getRepository,
  setRepositoryForTests
};
