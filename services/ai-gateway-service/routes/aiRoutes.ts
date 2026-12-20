import { createRouter } from '../../../shared/http.ts';
import * as ctrl from '../controllers/aiController.ts';

export function buildRoutes() {
  const router = createRouter();
  router.post('/internal/ai/query-to-filters', ctrl.queryToFilters);
  router.post('/internal/ai/suggest-attributes', ctrl.suggestAttributes);
  return router;
}
