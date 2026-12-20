import { createServiceServer } from '../../shared/http.ts';
import { buildRoutes } from './routes/pricingRoutes.ts';

const PORT = Number(process.env.PRICING_PORT || 4005);
createServiceServer('pricing-service', PORT, buildRoutes());
