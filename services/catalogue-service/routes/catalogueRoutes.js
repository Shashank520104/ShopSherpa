const { createRouter } = require('../../../shared/http');
const ctrl = require('../controllers/catalogueController');

function buildRoutes() {
  const router = createRouter();
  router.post('/api/v1/search', ctrl.search);
  router.get('/api/v1/categories', ctrl.listCategories);
  router.get('/api/v1/products/:id', ctrl.getProduct);
  router.post('/api/v1/products/import-candidate', ctrl.importCandidate);
  router.post('/api/v1/products/:id/attributes/:attrId/confirm', ctrl.confirmAttr);
  router.get('/api/v1/merchant/products', ctrl.merchantProducts);
  router.get('/api/v1/ops/joins', ctrl.opsListJoins);
  router.post('/api/v1/ops/joins/:id/decision', ctrl.opsDecideJoin);
  router.post('/api/v1/ai/suggest-attributes', ctrl.suggestAttributes);
  return router;
}

module.exports = { buildRoutes };
