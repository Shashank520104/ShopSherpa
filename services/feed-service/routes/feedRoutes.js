const { createRouter } = require('../../../shared/http');
const ctrl = require('../controllers/feedController');

function buildRoutes() {
  const router = createRouter();
  router.get('/api/v1/merchant/feeds', ctrl.listFeeds);
  router.post('/api/v1/merchant/feeds/:feedId/mapping', ctrl.saveMapping);
  router.post('/api/v1/merchant/feeds/:feedId/runs', ctrl.runFeed);
  router.patch('/api/v1/merchant/offers/stock', ctrl.patchStock);
  router.get('/api/v1/files/errors/:runId', ctrl.downloadErrors);
  return router;
}

module.exports = { buildRoutes };
