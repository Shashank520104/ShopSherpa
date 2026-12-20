import { createServiceServer } from '../../shared/http.ts';
import { buildRoutes } from './routes/checkoutRoutes.ts';

const PORT = Number(process.env.CHECKOUT_PORT || 4007);
createServiceServer('checkout-service', PORT, buildRoutes());
