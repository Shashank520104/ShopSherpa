const { createServiceServer } = require('../../shared/http');
const { buildRoutes } = require('./routes/authRoutes');

const PORT = Number(process.env.IDENTITY_PORT || 4001);
createServiceServer('identity-service', PORT, buildRoutes());
