import { createServiceServer } from '../../shared/http.ts';
import { buildRoutes } from './routes/merchantRoutes.ts';

const PORT = Number(process.env.MERCHANT_PORT || 4002);
createServiceServer('merchant-service', PORT, buildRoutes());
