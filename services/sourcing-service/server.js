const { createServiceServer } = require('../../shared/http');
const { buildRoutes } = require('./routes/sourcingRoutes');

const PORT = Number(process.env.SOURCING_PORT || 4008);
createServiceServer('sourcing-service', PORT, buildRoutes());
