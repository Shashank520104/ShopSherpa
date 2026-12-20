import { createServiceServer } from '../../shared/http.ts';
import { buildRoutes } from './routes/authRoutes.ts';

const PORT = Number(process.env.IDENTITY_PORT || 4001);
createServiceServer('identity-service', PORT, buildRoutes());
