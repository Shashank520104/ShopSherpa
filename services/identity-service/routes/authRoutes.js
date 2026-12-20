const { createRouter } = require('../../../shared/http');
const ctrl = require('../controllers/authController');

function buildRoutes() {
  const router = createRouter();
  router.post('/api/v1/auth/login', ctrl.login);
  router.post('/api/v1/auth/logout', ctrl.logout);
  router.get('/api/v1/me', ctrl.me);
  router.get('/api/v1/addresses', ctrl.listAddresses);
  router.post('/api/v1/addresses', ctrl.createAddress);
  router.get('/api/v1/auth/demo-accounts', ctrl.demoAccounts);
  return router;
}

module.exports = { buildRoutes };
