const { createRouter } = require('../../../shared/http');
const ctrl = require('../controllers/aiController');

function buildRoutes() {
  const router = createRouter();
  router.post('/internal/ai/query-to-filters', ctrl.queryToFilters);
  router.post('/internal/ai/suggest-attributes', ctrl.suggestAttributes);
  return router;
}

module.exports = { buildRoutes };
