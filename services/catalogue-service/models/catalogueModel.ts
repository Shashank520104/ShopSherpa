import crypto from 'node:crypto';
import { getDb } from '../../../shared/db.ts';
import { AppError } from '../../../shared/errors.ts';

export function cleanModelNumber(model: string): string {
  return String(model || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function normalizeUnits(text: string): string {
  return String(text || '').replace(/(\d+)\s*[wW]\b/g, '$1 W').replace(/\s+/g, ' ').trim();
}

export function titleSimilarity(a: string, b: string): number {
  const tokA = new Set(String(a || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean));
  const tokB = new Set(String(b || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean));
  if (tokA.size === 0 || tokB.size === 0) return 0;
  let inter = 0;
  for (const t of tokA) if (tokB.has(t)) inter++;
  return (2 * inter) / (tokA.size + tokB.size);
}

export function isValidGtin(gtin: string): boolean {
  if (!gtin) return false;
  const s = String(gtin).trim();
  if (!/^\d{8}$|^\d{12}$|^\d{13}$|^\d{14}$/.test(s)) return false;
  let sum = 0;
  const digits = s.split('').map(Number);
  const check = digits.pop()!;
  digits.reverse().forEach((d, idx) => {
    sum += d * (idx % 2 === 0 ? 3 : 1);
  });
  return (10 - (sum % 10)) % 10 === check;
}

export function scoreCandidate(
  incoming: Record<string, any>,
  candidate: Record<string, any>,
  candidateAttrs: Record<string, any>[]
) {
  if (incoming.gtin && candidate.gtin && incoming.gtin === candidate.gtin) {
    const sameBrand = String(incoming.brand).toLowerCase() === String(candidate.brand).toLowerCase();
    const sameCat = incoming.category_id === candidate.category_id;
    if (!sameBrand && !sameCat) {
      return { points: 0, blocked: true, reason: 'Same barcode for different brand and category' };
    }
    return { points: 100, blocked: false, reason: 'Same barcode' };
  }

  let points = 0;
  if (incoming.brand && candidate.brand && String(incoming.brand).toLowerCase() === String(candidate.brand).toLowerCase()) {
    points += 30;
  }
  if (cleanModelNumber(incoming.model_number) && cleanModelNumber(incoming.model_number) === candidate.cleaned_model) {
    points += 40;
  }
  const incPower = incoming.attributes?.power_w;
  const candPower = candidateAttrs.find((a) => a.attr_name === 'power_w')?.attr_value;
  if (incPower && candPower && String(incPower) === String(candPower)) {
    points += 15;
  }
  const incVariant = String(incoming.variant_label || '').toLowerCase();
  if (incVariant && (incVariant.includes('red') || incVariant.includes('3 jar')) && String(candidate.title).toLowerCase().includes('red')) {
    points += 10;
  } else if (
    incoming.attributes?.color &&
    candidateAttrs.find((a) => a.attr_name === 'color')?.attr_value?.toLowerCase() === String(incoming.attributes.color).toLowerCase()
  ) {
    points += 10;
  }
  if (titleSimilarity(incoming.title, candidate.title) > 0.85) {
    points += 5;
  }
  return { points, blocked: false, reason: `Matched ${points} points` };
}

export function importProductCandidate(organizationId: string, userId: string, incoming: Record<string, any>) {
  const db = getDb();
  const candidates = db.prepare(`SELECT * FROM product WHERE status = 'active'`).all() as Record<string, any>[];
  let best: Record<string, any> | null = null;
  let bestScore = { points: 0, blocked: false };

  for (const c of candidates) {
    const attrs = db.prepare(`SELECT * FROM product_attribute WHERE product_id = ?`).all(c.id) as Record<string, any>[];
    const s = scoreCandidate(incoming, c, attrs);
    if (!s.blocked && s.points > bestScore.points) {
      bestScore = s;
      best = c;
    }
  }

  const now = new Date().toISOString();
  let decisionType = 'new_product';
  if (bestScore.points >= 90) decisionType = 'auto_joined';
  else if (bestScore.points >= 70) decisionType = 'pending_operator';

  const decisionId = crypto.randomUUID();
  db.prepare(`
    INSERT INTO match_decision (id, organization_id, incoming_title, incoming_brand, incoming_model, incoming_gtin, incoming_attrs, candidate_product_id, points, decision, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    decisionId, organizationId, normalizeUnits(incoming.title), incoming.brand || '',
    incoming.model_number || '', incoming.gtin || null, JSON.stringify(incoming.attributes || {}),
    best ? best.id : null, bestScore.points, decisionType, now
  );

  if (decisionType === 'pending_operator') {
    return { status: 'pending_operator', points: bestScore.points, decision_id: decisionId, product: null };
  }

  if (decisionType === 'auto_joined' && best) {
    let variant = db.prepare(`SELECT * FROM variant WHERE product_id = ? AND lower(label) = lower(?)`).get(best.id, incoming.variant_label || 'Standard');
    if (!variant) {
      const vid = crypto.randomUUID();
      db.prepare(`
        INSERT INTO variant (id, organization_id, product_id, label, color, attributes, version, created_at, updated_at, created_by, updated_by)
        VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
      `).run(vid, organizationId, best.id, incoming.variant_label || 'Standard', incoming.attributes?.color || null, JSON.stringify(incoming.attributes || {}), now, now, userId, userId);
      variant = db.prepare(`SELECT * FROM variant WHERE id = ?`).get(vid);
    }
    return { status: 'auto_joined', points: bestScore.points, decision_id: decisionId, product: best, variant };
  }

  const pid = crypto.randomUUID();
  db.prepare(`
    INSERT INTO product (id, organization_id, category_id, title, brand, model_number, cleaned_model, gtin, description, country_of_origin, images, data_quality, status, version, created_at, updated_at, created_by, updated_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 85, 'active', 1, ?, ?, ?, ?)
  `).run(
    pid, organizationId, incoming.category_id, normalizeUnits(incoming.title),
    incoming.brand || 'Generic', incoming.model_number || 'STD', cleanModelNumber(incoming.model_number || 'STD'),
    incoming.gtin || null, incoming.description || '', incoming.country_of_origin || 'India',
    JSON.stringify(incoming.images || []), now, now, userId, userId
  );

  for (const [k, v] of Object.entries(incoming.attributes || {})) {
    db.prepare(`
      INSERT INTO product_attribute (id, organization_id, product_id, attr_name, attr_value, unit, source, is_safety, status, version, created_at, updated_at, created_by, updated_by)
      VALUES (?, ?, ?, ?, ?, ?, 'merchant', 0, 'confirmed', 1, ?, ?, ?, ?)
    `).run(crypto.randomUUID(), organizationId, pid, k, String(v), k === 'power_w' ? 'W' : '', now, now, userId, userId);
  }

  const vid = crypto.randomUUID();
  db.prepare(`
    INSERT INTO variant (id, organization_id, product_id, label, color, attributes, version, created_at, updated_at, created_by, updated_by)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
  `).run(vid, organizationId, pid, incoming.variant_label || 'Standard', incoming.attributes?.color || null, JSON.stringify(incoming.attributes || {}), now, now, userId, userId);

  return {
    status: 'new_product',
    points: bestScore.points,
    decision_id: decisionId,
    product: db.prepare(`SELECT * FROM product WHERE id = ?`).get(pid),
    variant: db.prepare(`SELECT * FROM variant WHERE id = ?`).get(vid)
  };
}

export function getProductWithOffers(productId: string) {
  const db = getDb();
  const product = db.prepare(`
    SELECT p.*, c.name as category_name, c.slug as category_slug
    FROM product p
    JOIN category c ON c.id = p.category_id
    WHERE p.id = ?
  `).get(productId) as Record<string, any> | undefined;
  if (!product) return null;

  const attributes = db.prepare(`SELECT * FROM product_attribute WHERE product_id = ?`).all(productId) as Record<string, any>[];
  const variants = db.prepare(`SELECT * FROM variant WHERE product_id = ?`).all(productId) as Record<string, any>[];
  const offers = db.prepare(`
    SELECT o.*, v.label as variant_label, m.trade_name as seller_name, m.reliability_score, m.total_orders, m.return_rule as merchant_return_rule, m.status as merchant_status
    FROM offer o
    JOIN variant v ON v.id = o.variant_id
    JOIN merchant m ON m.id = o.merchant_id
    WHERE v.product_id = ? AND o.status = 'active' AND m.status = 'active'
    ORDER BY o.price_paise ASC
  `).all(productId) as Record<string, any>[];

  return { product, attributes, variants, offers };
}

export function listCategories(): Record<string, any>[] {
  return getDb().prepare(`SELECT * FROM category ORDER BY name ASC`).all() as Record<string, any>[];
}

export function listPendingJoins(): Record<string, any>[] {
  return getDb().prepare(`
    SELECT md.*, p.title as candidate_title, p.brand as candidate_brand, p.model_number as candidate_model
    FROM match_decision md
    LEFT JOIN product p ON p.id = md.candidate_product_id
    WHERE md.decision = 'pending_operator'
    ORDER BY md.created_at DESC
  `).all() as Record<string, any>[];
}

export function decideJoin(decisionId: string, decision: string, operatorId: string) {
  const db = getDb();
  const md = db.prepare(`SELECT * FROM match_decision WHERE id = ?`).get(decisionId);
  if (!md) throw new AppError(404, 'NOT_FOUND', 'Match decision not found');
  const next = decision === 'approve' ? 'approved_join' : 'separated';
  db.prepare(`UPDATE match_decision SET decision = ?, decided_by = ? WHERE id = ?`).run(next, operatorId, decisionId);
  return db.prepare(`SELECT * FROM match_decision WHERE id = ?`).get(decisionId) as Record<string, any>;
}

export function confirmSuggestedAttribute(productId: string, attrId: string, userId: string) {
  const db = getDb();
  const now = new Date().toISOString();
  const attr = db.prepare(`SELECT * FROM product_attribute WHERE id = ? AND product_id = ?`).get(attrId, productId);
  if (!attr) throw new AppError(404, 'NOT_FOUND', 'Attribute not found');
  db.prepare(`
    UPDATE product_attribute SET status = 'confirmed', source = 'merchant', version = version + 1, updated_at = ?, updated_by = ?
    WHERE id = ?
  `).run(now, userId, attrId);
  return db.prepare(`SELECT * FROM product_attribute WHERE id = ?`).get(attrId);
}

export function listProductsForMerchant(merchantId: string) {
  return getDb().prepare(`
    SELECT p.id, p.title, p.brand, p.model_number, p.data_quality, c.name as category_name,
           o.id as offer_id, o.sku, o.price_paise, o.mrp_paise, o.stock, o.stock_as_of, o.status as offer_status
    FROM offer o
    JOIN variant v ON v.id = o.variant_id
    JOIN product p ON p.id = v.product_id
    JOIN category c ON c.id = p.category_id
    WHERE o.merchant_id = ?
    ORDER BY o.updated_at DESC
  `).all(merchantId);
}
