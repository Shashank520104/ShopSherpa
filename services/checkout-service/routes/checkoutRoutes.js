const { createRouter } = require('../../../shared/http');
const ctrl = require('../controllers/checkoutController');

function buildRoutes() {
  const router = createRouter();
  router.post('/api/v1/quotes/:id/approve', ctrl.approve);
  router.post('/api/v1/quotes/:id/decline', ctrl.decline);
  router.post('/api/v1/integrations/payment-events', ctrl.paymentWebhook);
  router.post('/api/v1/payments/:id/complete-demo', ctrl.simulatePartnerSuccess);
  return router;
}

module.exports = { buildRoutes };
