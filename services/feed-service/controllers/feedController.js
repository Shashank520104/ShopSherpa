const { requireHuman } = require('../../../shared/authMiddleware');
const { AppError } = require('../../../shared/errors');
const feedModel = require('../models/feedModel');
const feedView = require('../views/feedView');

async function listFeeds(ctx) {
  const actor = requireHuman(ctx, ['merchant_owner', 'catalogue_manager']);
  const feeds = feedModel.getMerchantFeeds(actor.organizationId);
  ctx.send(200, {
    feeds: feedView.formatFeedList(feeds, feedModel.getFeedRuns, feedModel.getFeedMapping)
  });
}

async function saveMapping(ctx) {
  const actor = requireHuman(ctx, ['merchant_owner', 'catalogue_manager']);
  const res = feedModel.saveFeedMapping(actor.organizationId, ctx.params.feedId, actor.userId, ctx.body?.mapping);
  ctx.send(200, res);
}

async function runFeed(ctx) {
  const actor = requireHuman(ctx, ['merchant_owner', 'catalogue_manager']);
  const b = ctx.body || {};
  const result = feedModel.processFeedRun({
    feedId: ctx.params.feedId,
    organizationId: actor.organizationId,
    userId: actor.userId,
    csvContent: b.csv_content,
    jsonRows: b.rows,
    kind: b.kind || 'full',
    mode: b.mode || 'live',
    nowIso: b.now
  });
  ctx.send(200, result);
}

async function patchStock(ctx) {
  const actor = requireHuman(ctx, ['merchant_owner', 'catalogue_manager']);
  const res = feedModel.patchStockBatch(actor.organizationId, actor.userId, ctx.body?.items);
  ctx.send(200, res);
}

async function downloadErrors(ctx) {
  const actor = requireHuman(ctx, ['merchant_owner', 'catalogue_manager']);
  const csv = feedModel.exportErrorCsv(ctx.params.runId, actor.organizationId);
  if (!csv) throw new AppError(404, 'NOT_FOUND', 'Error file not found');
  ctx.res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="feed-errors-${ctx.params.runId}.csv"`,
    'X-Content-Type-Options': 'nosniff'
  });
  ctx.res.end(csv);
}

module.exports = { listFeeds, saveMapping, runFeed, patchStock, downloadErrors };
