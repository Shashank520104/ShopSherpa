const { createServiceServer } = require('../../shared/http');
const { buildRoutes } = require('./routes/catalogueRoutes');

const PORT = Number(process.env.CATALOGUE_PORT || 4003);
createServiceServer('catalogue-service', PORT, buildRoutes());
