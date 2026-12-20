const { createRouter } = require('../../../shared/http');
const ctrl = require('../controllers/pricingController');

function buildRoutes() {
  const router = createRouter();
  router.post('/api/v1/quotes', ctrl.createQuote);
  router.get('/api/v1/quotes/:id', ctrl.getQuote);
  router.post('/api/v1/quotes/:id/refresh', ctrl.refreshQuote);
  router.post('/internal/pricing/business', ctrl.internalCalculateBusiness);
  return router;
}

module.exports = { buildRoutes };
