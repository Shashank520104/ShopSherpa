import { createRouter } from '../../../shared/http.ts';
import * as ctrl from '../controllers/pricingController.ts';

export function buildRoutes() {
  const router = createRouter();
  router.post('/api/v1/quotes', ctrl.createQuote);
  router.get('/api/v1/quotes/:id', ctrl.getQuote);
  router.post('/api/v1/quotes/:id/refresh', ctrl.refreshQuote);
  router.post('/internal/pricing/business', ctrl.internalCalculateBusiness);
  return router;
}
