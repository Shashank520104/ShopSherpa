const { createServiceServer } = require('../../shared/http');
const { buildRoutes } = require('./routes/agentRoutes');

const PORT = Number(process.env.AGENT_GATEWAY_PORT || 4006);
createServiceServer('agent-gateway-service', PORT, buildRoutes());
