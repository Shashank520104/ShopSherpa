import { createServiceServer } from '../../shared/http.ts';
import { buildRoutes } from './routes/agentRoutes.ts';

const PORT = Number(process.env.AGENT_GATEWAY_PORT || 4006);
createServiceServer('agent-gateway-service', PORT, buildRoutes());
