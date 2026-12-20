import type { RequestContext } from '../../../shared/types.ts';
import * as aiModel from '../models/aiModel.ts';

export async function queryToFilters(ctx: RequestContext): Promise<void> {
  const { query, today, organization_id } = ctx.body || {};
  const result = await aiModel.queryToFilters({ query: String(query || ''), today, organizationId: organization_id });
  ctx.send(200, result);
}

export async function suggestAttributes(ctx: RequestContext): Promise<void> {
  const { title, description, organization_id } = ctx.body || {};
  const result = await aiModel.suggestAttributes({ title: String(title || ''), description, organizationId: organization_id });
  ctx.send(200, result);
}
