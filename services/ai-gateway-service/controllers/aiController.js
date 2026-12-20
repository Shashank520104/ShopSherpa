const aiModel = require('../models/aiModel');

async function queryToFilters(ctx) {
  const { query, today, organization_id } = ctx.body || {};
  const result = await aiModel.queryToFilters({ query, today, organizationId: organization_id });
  ctx.send(200, result);
}

async function suggestAttributes(ctx) {
  const { title, description, organization_id } = ctx.body || {};
  const result = await aiModel.suggestAttributes({ title, description, organizationId: organization_id });
  ctx.send(200, result);
}

module.exports = { queryToFilters, suggestAttributes };
