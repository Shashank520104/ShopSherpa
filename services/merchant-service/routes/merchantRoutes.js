const { createRouter } = require('../../../shared/http');
const ctrl = require('../controllers/merchantController');

function buildRoutes() {
  const router = createRouter();
  router.get('/api/v1/merchant/me', ctrl.getMyMerchant);
  router.post('/api/v1/merchant/register', ctrl.register);
  router.post('/api/v1/merchant/delivery-rules', ctrl.addRule);
  router.post('/api/v1/merchant/bank-change', ctrl.changeBank);
  router.post('/api/v1/merchant/status', ctrl.pauseOrResume);
  router.get('/api/v1/ops/merchants', ctrl.opsListMerchants);
  router.post('/api/v1/ops/merchants/:id/decision', ctrl.opsDecision);
  router.get('/api/v1/reports/merchant-quality', ctrl.qualityReport);
  router.get('/api/v1/ops/audit', ctrl.auditHistory);
  return router;
}

module.exports = { buildRoutes };
