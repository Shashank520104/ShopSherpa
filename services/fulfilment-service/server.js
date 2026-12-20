const { createServiceServer } = require('../../shared/http');
const { buildRoutes } = require('./routes/fulfilmentRoutes');

const PORT = Number(process.env.FULFILMENT_PORT || 4009);
createServiceServer('fulfilment-service', PORT, buildRoutes());
