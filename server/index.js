'use strict';

const app = require('./app');

const PORT = Number(process.env.PORT || 5000);

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`[DY Planner API] Escuchando en http://localhost:${PORT} (driver: ${process.env.DB_DRIVER || 'mysql'})`);
  });
}

module.exports = app;
