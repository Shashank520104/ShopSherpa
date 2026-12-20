const { createRouter } = require('../../../shared/http');
const ctrl = require('../controllers/agentController');

function buildRoutes() {
  const router = createRouter();
  router.get('/agent/v1/tools', ctrl.listTools);
  router.post('/agent/v1/tools/:toolName', ctrl.callTool);
  router.get('/api/v1/agent-apps', ctrl.listApps);
  router.get('/api/v1/agent-profiles', ctrl.listProfiles);
  router.post('/api/v1/agent-profiles', ctrl.connectProfile);
  router.post('/api/v1/agent-profiles/:id/token', ctrl.mintToken);
  router.patch('/api/v1/agent-profiles/:id/limits', ctrl.updateLimits);
  router.post('/api/v1/agent-profiles/:id/revoke', ctrl.revokeProfile);
  router.get('/api/v1/ops/agents', ctrl.opsListAgents);
  router.post('/api/v1/ops/agents/:id/stop', ctrl.opsStopAgent);
  return router;
}

module.exports = { buildRoutes };
