const { createServiceServer } = require('../../shared/http');
const { buildRoutes } = require('./routes/merchantRoutes');

const PORT = Number(process.env.MERCHANT_PORT || 4002);
createServiceServer('merchant-service', PORT, buildRoutes());
