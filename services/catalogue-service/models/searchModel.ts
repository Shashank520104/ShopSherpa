import crypto from 'node:crypto';
import { getDb } from '../../../shared/db.ts';
import { AppError } from '../../../shared/errors.ts';
import { toRupees, toPaise, formatINR } from '../../../shared/money.ts';

const KNOWN_ATTRIBUTES = new Set(['power_w', 'jars', 'color', 'wattage', 'capacity_l']);

export interface SearchFilter {
  category?: string;
  attributes?: Array<{ name: string; op: string; value: string | number }>;
  max_landed_cost?: number;
  deliver_to?: string;
  deliver_by?: string;
  unclear?: string[];
}

export function extractPatterns(query: string, todayStr?: string): SearchFilter {
  const q = String(query || '');
  const filters: SearchFilter = { attributes: [] };
  const powerMatch = q.match(/(\d+)\s*(?:watt|watts|w)\b/i);
  if (powerMatch) {
    filters.attributes!.push({ name: 'power_w', op: '=', value: Number(powerMatch[1]) });
  }
  const priceMatch = q.match(/(?:under|below|upto|up to|max|less than)\s*(?:₹|rs\.?|inr)?\s*(\d[\d,]*)/i);
  if (priceMatch) {
    filters.max_landed_cost = Number(priceMatch[1].replace(/,/g, ''));
  }
  const pinMatch = q.match(/\b([1-9][0-9]{5})\b/);
  if (pinMatch) {
    filters.deliver_to = pinMatch[1];
  }
  if (/by\s+saturday/i.test(q)) {
    const base = new Date((todayStr || '2026-12-15') + 'T00:00:00Z');
    const day = base.getUTCDay();
    const diff = (6 - day + 7) % 7 || 7;
    base.setUTCDate(base.getUTCDate() + diff);
    filters.deliver_by = base.toISOString().slice(0, 10);
  }
  if (/mixer\s*grinder|mixer/i.test(q)) {
    filters.category = 'mixer_grinder';
  } else if (/kettle/i.test(q)) {
    filters.category = 'kettle';
  } else if (/batten|led|light/i.test(q)) {
    filters.category = 'led_batten';
  } else if (/pressure\s*cooker|cooker/i.test(q)) {
    filters.category = 'pressure_cooker';
  }
  return filters;
}

export function getFreshness(stockAsOf: string, nowMs: number) {
  const ageMin = Math.max(0, Math.round((nowMs - new Date(stockAsOf).getTime()) / 60000));
  const ageHours = ageMin / 60;
  if (ageHours <= 4) return { tier: 'fresh', weight: 1.0, ageMin };
  if (ageHours <= 24) return { tier: 'getting_old', weight: 0.5, ageMin };
  if (ageHours <= 72) return { tier: 'old', weight: 0.2, ageMin };
  return { tier: 'too_old', weight: 0, ageMin };
}

export function computeDelivery(merchantId: string, pinCode: string, itemPricePaise: number, quantity: number, nowDate: Date) {
  const db = getDb();
  const rules = db.prepare(`SELECT * FROM delivery_rule WHERE merchant_id = ?`).all(merchantId) as Record<string, any>[];
  let matched: Record<string, any> | undefined;
  if (pinCode) {
    matched = rules.find((r) => pinCode >= r.pin_start && pinCode <= r.pin_end);
  } else {
    matched = rules[0];
  }
  if (pinCode && !matched && rules.length > 0) {
    return { served: false as const };
  }
  const packing = matched ? Number(matched.packing_days) : 1;
  const travel = matched ? Number(matched.travel_days) : 1;
  const subtotal = itemPricePaise * quantity;
  let deliveryPaise = matched ? Number(matched.charge_paise) : 0;
  if (matched && matched.free_above_paise > 0 && subtotal >= matched.free_above_paise) {
    deliveryPaise = 0;
  }
  const arr = new Date(nowDate.getTime() + (packing + travel) * 86400000);
  return {
    served: true as const,
    deliveryPaise,
    landedPaise: subtotal + deliveryPaise,
    arrives: arr.toISOString().slice(0, 10)
  };
}

export function searchOffers(params: {
  filters: SearchFilter;
  queryText?: string;
  deliverTo?: string;
  mode?: string;
  nowIso?: string;
}) {
  const { filters, queryText, deliverTo, mode, nowIso } = params;
  const db = getDb();
  const nowDate = nowIso ? new Date(nowIso) : new Date();
  const nowMs = nowDate.getTime();
  const pin = deliverTo || filters.deliver_to || '411038';

  for (const attr of filters.attributes || []) {
    if (!KNOWN_ATTRIBUTES.has(attr.name)) {
      throw new AppError(422, 'UNKNOWN_ATTRIBUTE', `Unknown filter attribute: ${attr.name}`, [{ name: attr.name, problem: 'not a known attribute' }]);
    }
  }

  const rows = db.prepare(`
    SELECT o.*, v.id as vid, v.label as variant_label, v.color,
           p.id as product_id, p.title, p.brand, p.model_number, p.images, p.data_quality,
           c.slug as category_slug, c.name as category_name,
           m.id as merchant_id, m.trade_name as seller_name, m.reliability_score, m.total_orders, m.return_rule as merchant_return_rule
    FROM offer o
    JOIN variant v ON v.id = o.variant_id
    JOIN product p ON p.id = v.product_id
    JOIN category c ON c.id = p.category_id
    JOIN merchant m ON m.id = o.merchant_id
    WHERE o.status = 'active' AND m.status = 'active' AND p.status = 'active'
  `).all() as Record<string, any>[];

  const allAttrs = db.prepare(`SELECT * FROM product_attribute`).all() as Record<string, any>[];
  const attrsByProduct = new Map<string, Record<string, any>[]>();
  for (const a of allAttrs) {
    const list = attrsByProduct.get(a.product_id) || [];
    list.push(a);
    attrsByProduct.set(a.product_id, list);
  }

  const maxLandedPaise = filters.max_landed_cost ? toPaise(filters.max_landed_cost) : null;
  const deliverBy = filters.deliver_by || null;
  const wordTokens = String(queryText || '').toLowerCase().split(/\s+/).filter((t) => t.length > 2 && !['under', 'with', 'delivered', 'saturday', 'need', 'watt'].includes(t));

  const passed: any[] = [];
  const leftOut: any[] = [];
  let lowestRealPaise: number | null = null;

  for (const r of rows) {
    const fresh = getFreshness(r.stock_as_of, nowMs);
    if (fresh.tier === 'too_old') continue;
    if (filters.category && r.category_slug !== filters.category) continue;

    const prodAttrs = attrsByProduct.get(r.product_id) || [];
    let attrMatch = 1.0;
    let attrOk = true;
    let hasSuggestedMatch = false;

    for (const fAttr of filters.attributes || []) {
      const found = prodAttrs.find((pa) => pa.attr_name === fAttr.name && String(pa.attr_value) === String(fAttr.value));
      if (!found) {
        attrOk = false;
        break;
      }
      if (found.status === 'suggested') {
        hasSuggestedMatch = true;
        attrMatch = 0.85;
      }
    }
    if (!attrOk) continue;

    if (mode === 'word_fallback' && wordTokens.length > 0) {
      const hay = `${r.title} ${r.brand} ${r.model_number}`.toLowerCase();
      const hits = wordTokens.filter((w) => hay.includes(w));
      if (hits.length === 0) continue;
    }

    const del = computeDelivery(r.merchant_id, pin, r.price_paise, 1, nowDate);
    if (!del.served) continue;

    if (lowestRealPaise === null || del.landedPaise < lowestRealPaise) {
      lowestRealPaise = del.landedPaise;
    }

    if (maxLandedPaise !== null && del.landedPaise > maxLandedPaise) {
      leftOut.push({ offer_id: r.id, title: r.title, seller: r.seller_name, reason: `${formatINR(del.landedPaise - maxLandedPaise)} above your limit` });
      continue;
    }

    if (deliverBy && del.arrives > deliverBy) {
      leftOut.push({ offer_id: r.id, title: r.title, seller: r.seller_name, arrives: del.arrives, landed_cost: toRupees(del.landedPaise), reason: `arrives ${del.arrives}` });
      continue;
    }

    passed.push({ row: r, fresh, del, attrMatch, hasSuggestedMatch });
  }

  const minLandedInResults = passed.reduce((min, item) => (item.del.landedPaise < min ? item.del.landedPaise : min), Infinity);

  const scored = passed.map((item) => {
    const { row, fresh, del, attrMatch, hasSuggestedMatch } = item;
    const rel = row.total_orders < 20 ? 80 : row.reliability_score;
    const arrivesOnTime = !deliverBy || del.arrives <= deliverBy ? 1 : 0;

    const matchPts = 40 * attrMatch;
    const costPts = 25 * (minLandedInResults / del.landedPaise);
    const freshPts = 15 * fresh.weight;
    const relPts = 10 * (rel / 100);
    const datePts = 10 * arrivesOnTime;
    const total = Math.round((matchPts + costPts + freshPts + relPts + datePts) * 10) / 10;

    let forText = 'Fits everything';
    if (fresh.tier === 'fresh') forText += ', stock is fresh';
    else if (del.landedPaise === minLandedInResults) forText = 'Lowest landed cost in time';

    let againstText = 'None';
    if (fresh.tier === 'old') {
      againstText = `Stock is ${Math.round(fresh.ageMin / 1440)} days old`;
    } else if (fresh.tier === 'getting_old') {
      againstText = 'Stock to be confirmed';
    } else if (hasSuggestedMatch) {
      againstText = 'Power rating not confirmed by seller';
    } else if (del.landedPaise > minLandedInResults) {
      againstText = `Another offer is ${formatINR(del.landedPaise - minLandedInResults)} cheaper`;
    } else if (leftOut.length > 0 && leftOut[0].landed_cost && toPaise(leftOut[0].landed_cost) < del.landedPaise) {
      againstText = `Another offer is ${formatINR(del.landedPaise - toPaise(leftOut[0].landed_cost))} cheaper but arrives ${leftOut[0].arrives}`;
    }

    return {
      offer_id: row.id,
      product_id: row.product_id,
      variant_id: row.variant_id,
      category_id: row.category_id,
      category_slug: row.category_slug,
      title: row.title,
      variant_label: row.variant_label,
      seller: row.seller_name,
      merchant_id: row.merchant_id,
      reliability_score: row.total_orders < 20 ? null : row.reliability_score,
      price: toRupees(row.price_paise),
      delivery: toRupees(del.deliveryPaise),
      landed_cost: toRupees(del.landedPaise),
      currency: 'INR',
      arrives: del.arrives,
      stock: row.stock,
      stock_age_min: fresh.ageMin,
      freshness_tier: fresh.tier,
      return_rule: row.return_rule || row.merchant_return_rule,
      has_suggested_attr: hasSuggestedMatch,
      score: total,
      score_parts: { matchPts, costPts: Math.round(costPts * 10) / 10, freshPts, relPts, datePts },
      why: { for: forText, against: againstText }
    };
  });

  scored.sort((a, b) => b.score - a.score || a.landed_cost - b.landed_cost);

  setImmediate(() => {
    try {
      const sessionId = crypto.randomUUID();
      db.prepare(`
        INSERT INTO search_session (id, query_text, filters_json, ranking_version, mode, created_at)
        VALUES (?, ?, ?, 'rank-5', ?, ?)
      `).run(sessionId, queryText || null, JSON.stringify(filters), mode || 'assistant', new Date().toISOString());

      scored.forEach((o, idx) => {
        db.prepare(`
          INSERT INTO search_result (id, search_session_id, offer_id, position, score, score_parts_json)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(crypto.randomUUID(), sessionId, o.offer_id, idx + 1, o.score, JSON.stringify(o.score_parts));
      });
    } catch (_) {}
  });

  return {
    understood: filters,
    mode: mode || 'assistant',
    ranking_version: 'rank-5',
    offers: scored,
    left_out: leftOut,
    lowest_real_price: lowestRealPaise !== null ? toRupees(lowestRealPaise) : null,
    note: undefined as string | undefined
  };
}
