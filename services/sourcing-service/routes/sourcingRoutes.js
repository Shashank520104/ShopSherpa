const { createRouter } = require('../../../shared/http');
const ctrl = require('../controllers/sourcingController');

function buildRoutes() {
  const router = createRouter();
  router.get('/api/v1/rfqs', ctrl.listRfqs);
  router.post('/api/v1/rfqs', ctrl.createRfq);
  router.post('/api/v1/rfqs/:id/quotes', ctrl.submitQuote);
  router.get('/api/v1/rfqs/:id/comparison', ctrl.getComparison);
  router.post('/api/v1/rfqs/:id/award', ctrl.awardRfq);
  router.get('/api/v1/approvals', ctrl.listApprovals);
  router.post('/api/v1/approvals/:id/decision', ctrl.decideApproval);
  router.get('/api/v1/purchase-orders', ctrl.listPos);
  router.post('/api/v1/purchase-orders/:id/receipts', ctrl.recordReceipt);
  router.post('/api/v1/purchase-orders/:id/invoices', ctrl.matchInvoice);
  router.get('/api/v1/reports/sourcing', ctrl.sourcingReport);
  router.post('/internal/rfq-draft', ctrl.internalDraft);
  return router;
}

module.exports = { buildRoutes };
