const { createRouter } = require('../../../shared/http');
const ctrl = require('../controllers/fulfilmentController');

function buildRoutes() {
  const router = createRouter();
  router.get('/api/v1/orders', ctrl.listOrders);
  router.get('/api/v1/orders/:no', ctrl.getOrder);
  router.post('/api/v1/orders/:no/merchant-action', ctrl.merchantAction);
  router.post('/api/v1/orders/:no/shipment-events', ctrl.shipmentEvent);
  router.post('/api/v1/orders/:no/cancel', ctrl.cancel);
  router.post('/api/v1/orders/:no/returns', ctrl.requestReturn);
  router.post('/api/v1/orders/:no/refunds', ctrl.refund);
  router.post('/api/v1/refunds/calculate-part', ctrl.calculatePartRefund);
  router.get('/api/v1/merchant/returns', ctrl.listReturns);
  router.post('/api/v1/merchant/returns/:id/decision', ctrl.decideReturn);
  return router;
}

module.exports = { buildRoutes };
