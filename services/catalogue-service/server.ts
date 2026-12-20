import { createServiceServer } from '../../shared/http.ts';
import { buildRoutes } from './routes/catalogueRoutes.ts';

const PORT = Number(process.env.CATALOGUE_PORT || 4003);
createServiceServer('catalogue-service', PORT, buildRoutes());
