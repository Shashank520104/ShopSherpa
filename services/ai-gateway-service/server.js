const { createServiceServer } = require('../../shared/http');
const { buildRoutes } = require('./routes/aiRoutes');

const PORT = Number(process.env.AI_GATEWAY_PORT || 4010);
createServiceServer('ai-gateway-service', PORT, buildRoutes());
