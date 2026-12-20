import { AppError } from '../../../shared/errors.ts';
import { getDb } from '../../../shared/db.ts';
import { requireHuman } from '../../../shared/authMiddleware.ts';
import { serviceFetch } from '../../../shared/http.ts';
import { recordAudit } from '../../../shared/audit.ts';
import type { RequestContext } from '../../../shared/types.ts';
import * as catalogueModel from '../models/catalogueModel.ts';
import * as searchModel from '../models/searchModel.ts';
import * as catalogueView from '../views/catalogueView.ts';

const AI_GATEWAY_URL = process.env.AI_GATEWAY_URL || 'http://127.0.0.1:4010';

export async function search(ctx: RequestContext): Promise<void> {
  const b = ctx.body || {};
  const query = b.query ? String(b.query).trim() : '';
  const deliverTo = b.deliver_to ? String(b.deliver_to).trim() : undefined;
  if (deliverTo && !/^[1-9][0-9]{5}$/.test(deliverTo)) {
    throw new AppError(422, 'INVALID_PIN', 'PIN code must be 6 digits');
  }

  let filters = b.filters || null;
  let mode = b.filters ? 'filters' : 'assistant';
  let note: string | null = null;

  if (!filters && query) {
    const today = b.today || '2026-12-15';
    const patterned = searchModel.extractPatterns(query, today);
    let aiFilters: any = null;
    try {
      const aiRes = await serviceFetch(`${AI_GATEWAY_URL}/internal/ai/query-to-filters`, {
        method: 'POST',
        body: { query, today }
      });
      if (aiRes.ok && aiRes.data && aiRes.data.filters) {
        aiFilters = aiRes.data.filters;
      } else if (aiRes.status === 503) {
        mode = 'word_fallback';
        note = 'We are using simple word search at the moment';
      }
    } catch (_) {
      mode = 'word_fallback';
      note = 'We are using simple word search at the moment';
    }

    if (aiFilters) {
      const cats = catalogueModel.listCategories().map((c) => c.slug);
      if (aiFilters.category && !cats.includes(aiFilters.category)) {
        mode = 'word_fallback';
        note = 'Results for your words';
        filters = {
          attributes: patterned.attributes,
          max_landed_cost: patterned.max_landed_cost,
          deliver_to: patterned.deliver_to || deliverTo,
          deliver_by: patterned.deliver_by
        };
      } else {
        filters = {
          category: aiFilters.category || patterned.category,
          attributes: aiFilters.attributes && aiFilters.attributes.length > 0 ? aiFilters.attributes : patterned.attributes,
          max_landed_cost: aiFilters.max_landed_cost ?? patterned.max_landed_cost,
          deliver_to: aiFilters.deliver_to || patterned.deliver_to || deliverTo,
          deliver_by: aiFilters.deliver_by || patterned.deliver_by,
          unclear: aiFilters.unclear || []
        };
      }
    } else {
      filters = patterned;
    }
  } else if (!filters) {
    filters = { attributes: [] };
  }

  const result = searchModel.searchOffers({
    filters,
    queryText: query,
    deliverTo: deliverTo || filters.deliver_to,
    mode,
    nowIso: b.now
  });
  if (note) result.note = note;
  ctx.send(200, result);
}

export async function getProduct(ctx: RequestContext): Promise<void> {
  const bundle = catalogueModel.getProductWithOffers(ctx.params.id);
  if (!bundle) throw new AppError(404, 'NOT_FOUND', 'Product not found');
  ctx.send(200, catalogueView.formatProductDetail(bundle));
}

export async function listCategories(ctx: RequestContext): Promise<void> {
  ctx.send(200, { categories: catalogueModel.listCategories() });
}

export async function importCandidate(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx, ['merchant_owner', 'catalogue_manager', 'platform_operator']);
  const res = catalogueModel.importProductCandidate(actor.organizationId, actor.userId, ctx.body || {});
  ctx.send(res.status === 'pending_operator' ? 202 : 201, res);
}

export async function merchantProducts(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx, ['merchant_owner', 'catalogue_manager']);
  const m = getDb().prepare(`SELECT id FROM merchant WHERE organization_id = ?`).get(actor.organizationId) as { id: string } | undefined;
  if (!m) throw new AppError(404, 'MERCHANT_NOT_FOUND', 'Merchant not found');
  const items = catalogueModel.listProductsForMerchant(m.id);
  ctx.send(200, { products: items });
}

export async function opsListJoins(ctx: RequestContext): Promise<void> {
  requireHuman(ctx, ['platform_operator']);
  ctx.send(200, { joins: catalogueModel.listPendingJoins() });
}

export async function opsDecideJoin(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx, ['platform_operator']);
  const { decision } = ctx.body || {};
  if (!['approve', 'separate'].includes(String(decision))) {
    throw new AppError(422, 'INVALID_DECISION', 'decision must be approve or separate');
  }
  const updated = catalogueModel.decideJoin(ctx.params.id, String(decision), actor.userId);
  recordAudit({
    organizationId: actor.organizationId,
    actorId: actor.userId,
    action: `product_join.${decision}`,
    objectType: 'match_decision',
    objectId: String(updated.id),
    after: { decision: updated.decision },
    requestId: ctx.requestId
  });
  ctx.send(200, { join: updated });
}

export async function suggestAttributes(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx, ['catalogue_manager', 'merchant_owner']);
  const { product_id, title, description } = ctx.body || {};
  const aiRes = await serviceFetch(`${AI_GATEWAY_URL}/internal/ai/suggest-attributes`, {
    method: 'POST',
    body: { organization_id: actor.organizationId, title, description }
  });
  if (!aiRes.ok) {
    throw new AppError(aiRes.status, 'AI_UNAVAILABLE', 'Attribute suggestion unavailable right now');
  }
  ctx.send(200, { product_id, suggestions: aiRes.data.suggestions || [], status: 'suggested' });
}

export async function confirmAttr(ctx: RequestContext): Promise<void> {
  const actor = requireHuman(ctx, ['catalogue_manager', 'merchant_owner', 'platform_operator']);
  const updated = catalogueModel.confirmSuggestedAttribute(ctx.params.id, ctx.params.attrId, actor.userId);
  ctx.send(200, { attribute: updated });
}
