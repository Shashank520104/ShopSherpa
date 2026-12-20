import { createServiceServer } from '../../shared/http.ts';
import { buildRoutes } from './routes/fulfilmentRoutes.ts';

const PORT = Number(process.env.FULFILMENT_PORT || 4009);
createServiceServer('fulfilment-service', PORT, buildRoutes());
