import { createServiceServer } from '../../shared/http.ts';
import { buildRoutes } from './routes/sourcingRoutes.ts';

const PORT = Number(process.env.SOURCING_PORT || 4008);
createServiceServer('sourcing-service', PORT, buildRoutes());
