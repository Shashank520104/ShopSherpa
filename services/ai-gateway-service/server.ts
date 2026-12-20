import { createServiceServer } from '../../shared/http.ts';
import { buildRoutes } from './routes/aiRoutes.ts';

const PORT = Number(process.env.AI_GATEWAY_PORT || 4010);
createServiceServer('ai-gateway-service', PORT, buildRoutes());
