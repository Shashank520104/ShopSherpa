import crypto from 'node:crypto';
import { getDb, withTransaction } from '../../../shared/db.ts';
import { AppError } from '../../../shared/errors.ts';
import { toPaise } from '../../../shared/money.ts';

function parseCsvText(csvText: string) {
  const lines = String(csvText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').filter((l) => l.trim() !== '');
  if (lines.length < 2) return { headers: [] as string[], rows: [] as Array<{ rowNumber: number; raw: Record<string, string> }> };
  const splitLine = (line: string) => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };
  const headers = splitLine(lines[0]);
  const rows: Array<{ rowNumber: number; raw: Record<string, string> }> = [];
  for (let i = 1; i < lines.length; i++) {
    const vals = splitLine(lines[i]);
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = vals[idx] !== undefined ? vals[idx] : '';
    });
    rows.push({ rowNumber: i + 1, raw: obj });
  }
  return { headers, rows };
}

function sanitizeFormulaCell(val: unknown): string {
  const s = String(val ?? '');
  if (/^[=+\-@]/.test(s)) return "'" + s;
  return s;
}

export function getMerchantFeeds(organizationId: string): Record<string, any>[] {
  return getDb().prepare(`
    SELECT f.*, m.trade_name
    FROM feed f
    JOIN merchant m ON m.id = f.merchant_id
    WHERE f.organization_id = ?
    ORDER BY f.created_at DESC
  `).all(organizationId) as Record<string, any>[];
}

export function getFeedRuns(feedId: string, organizationId: string): Record<string, any>[] {
  return getDb().prepare(`
    SELECT * FROM feed_run
    WHERE feed_id = ? AND organization_id = ?
    ORDER BY created_at DESC
    LIMIT 25
  `).all(feedId, organizationId) as Record<string, any>[];
}

function getRunErrors(runId: string, organizationId: string): Record<string, any>[] {
  return getDb().prepare(`
    SELECT * FROM feed_row_error
    WHERE feed_run_id = ? AND organization_id = ?
    ORDER BY row_number ASC
  `).all(runId, organizationId) as Record<string, any>[];
}

export function getFeedMapping(feedId: string): Record<string, string> | null {
  const row = getDb().prepare(`SELECT * FROM feed_mapping WHERE feed_id = ? ORDER BY version_no DESC LIMIT 1`).get(feedId) as { mapping_json: string } | undefined;
  return row ? JSON.parse(row.mapping_json) : null;
}

export function saveFeedMapping(organizationId: string, feedId: string, userId: string, mapping: Record<string, string>) {
  const db = getDb();
  const required = ['sku', 'title', 'price', 'stock', 'updated_at'];
  const mappedTargets = Object.values(mapping || {});
  for (const reqField of required) {
    if (!mappedTargets.includes(reqField)) {
      throw new AppError(422, 'MAPPING_MISSING', `Required field ${reqField} is not mapped`);
    }
  }
  const prev = db.prepare(`SELECT MAX(version_no) as v FROM feed_mapping WHERE feed_id = ?`).get(feedId) as { v: number | null } | undefined;
  const nextV = (prev?.v || 0) + 1;
  db.prepare(`
    INSERT INTO feed_mapping (id, organization_id, feed_id, mapping_json, version_no, created_at, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(crypto.randomUUID(), organizationId, feedId, JSON.stringify(mapping), nextV, new Date().toISOString(), userId);
  return { version_no: nextV, mapping };
}

function applyMapping(rawRow: Record<string, any>, mapping: Record<string, string> | null) {
  if (!mapping) return rawRow;
  const out: Record<string, any> = {};
  for (const [srcCol, val] of Object.entries(rawRow)) {
    const target = mapping[srcCol] || srcCol;
    if (target !== 'not_used') {
      out[target] = val;
    }
  }
  return out;
}

export function processFeedRun(params: {
  feedId: string;
  organizationId: string;
  userId: string;
  csvContent?: string;
  jsonRows?: Record<string, any>[];
  kind?: string;
  mode?: string;
  nowIso?: string;
}) {
  const { feedId, organizationId, userId, csvContent, jsonRows, kind = 'full', mode = 'live', nowIso } = params;
  const db = getDb();
  const feed = db.prepare(`SELECT * FROM feed WHERE id = ? AND organization_id = ?`).get(feedId, organizationId) as Record<string, any> | undefined;
  if (!feed) throw new AppError(404, 'FEED_NOT_FOUND', 'Feed not found');

  const rawText = csvContent || JSON.stringify(jsonRows || []);
  if (/à¤/.test(rawText)) {
    throw new AppError(422, 'BAD_ENCODING', 'Invalid character encoding detected. Please upload UTF-8');
  }

  const fileSha = crypto.createHash('sha256').update(rawText).digest('hex');
  if (mode === 'live' && feed.last_fingerprint === fileSha) {
    const prevRun = db.prepare(`SELECT * FROM feed_run WHERE feed_id = ? AND file_sha256 = ? ORDER BY created_at DESC LIMIT 1`).get(feedId, fileSha) as Record<string, any> | undefined;
    if (prevRun) {
      return {
        run_id: prevRun.id,
        status: prevRun.status,
        rows: prevRun.rows_total,
        accepted: prevRun.rows_accepted,
        changed: prevRun.rows_changed,
        rejected_count: prevRun.rows_rejected,
        rejected: getRunErrors(prevRun.id, organizationId).map((e) => ({
          row: e.row_number, sku: e.sku, field: e.field_name, reason: e.reason
        })),
        deduplicated: true
      };
    }
  }

  const mapping = getFeedMapping(feedId);
  const parsed = csvContent ? parseCsvText(csvContent) : {
    rows: (jsonRows || []).map((r, i) => ({ rowNumber: i + 2, raw: r }))
  };

  if (kind === 'full' && feed.last_row_count > 0 && parsed.rows.length < feed.last_row_count * 0.6) {
    const runId = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO feed_run (id, organization_id, feed_id, file_sha256, kind, mode, rows_total, status, stop_reason, created_at, finished_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'stopped', ?, ?, ?)
    `).run(runId, organizationId, feedId, fileSha, kind, mode, parsed.rows.length, 'Fewer rows than expected', now, now);
    throw new AppError(422, 'ROWS_DROPPED', `The file has ${parsed.rows.length} rows. The last one had ${feed.last_row_count}. Nothing was changed.`);
  }

  const nowMs = nowIso ? new Date(nowIso).getTime() : Date.now();
  const runId = crypto.randomUUID();
  const nowStr = new Date(nowMs).toISOString();
  const seenSkus = new Set<string>();
  const rejected: Array<{ row: number; sku: string; field: string | null; reason: string; raw: Record<string, any> }> = [];
  let accepted = 0;
  let changed = 0;

  withTransaction((tx) => {
    tx.prepare(`
      INSERT INTO feed_run (id, organization_id, feed_id, file_sha256, kind, mode, rows_total, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'running', ?)
    `).run(runId, organizationId, feedId, fileSha, kind, mode, parsed.rows.length, nowStr);

    const defaultCat = tx.prepare(`SELECT id FROM category LIMIT 1`).get() as { id: string };

    for (const item of parsed.rows) {
      const r = applyMapping(item.raw, mapping);
      const sku = String(r.sku || '').trim();
      const title = String(r.title || '').trim();
      const priceNum = Number(r.price);
      const stockNum = Number(r.stock);
      const updatedAt = String(r.updated_at || nowStr).trim();

      let errField: string | null = null;
      let errReason: string | null = null;

      if (!sku || sku.length > 64) {
        errField = 'sku';
        errReason = 'sku required (max 64 chars)';
      } else if (seenSkus.has(sku)) {
        errField = 'sku';
        errReason = 'duplicate sku in file';
      } else if (!title || title.length < 10 || title.length > 150) {
        errField = 'title';
        errReason = 'title must be 10 to 150 characters';
      } else if (r.price === '' || r.price === undefined || Number.isNaN(priceNum) || priceNum <= 0) {
        errField = 'price';
        errReason = 'price must be above 0';
      } else if (r.stock === '' || r.stock === undefined || !Number.isInteger(stockNum) || stockNum < 0) {
        errField = 'stock';
        errReason = 'stock must be whole number 0 or more';
      } else if (Number.isNaN(Date.parse(updatedAt)) || Date.parse(updatedAt) > nowMs + 60000) {
        errField = 'updated_at';
        errReason = 'updated_at must be valid and not in the future';
      }

      if (errReason) {
        rejected.push({ row: item.rowNumber, sku, field: errField, reason: errReason, raw: item.raw });
        tx.prepare(`
          INSERT INTO feed_row_error (id, organization_id, feed_run_id, row_number, sku, field_name, reason, raw_row_json, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(crypto.randomUUID(), organizationId, runId, item.rowNumber, sku, errField, errReason, JSON.stringify(item.raw), nowStr);
        continue;
      }

      seenSkus.add(sku);
      accepted++;

      if (mode === 'live') {
        const pricePaise = toPaise(priceNum);
        const mrpPaise = r.mrp ? Math.max(pricePaise, toPaise(Number(r.mrp))) : Math.round(pricePaise * 1.15);
        const existing = tx.prepare(`SELECT * FROM offer WHERE merchant_id = ? AND sku = ?`).get(feed.merchant_id, sku) as Record<string, any> | undefined;

        if (existing) {
          if (new Date(updatedAt).getTime() <= new Date(existing.stock_as_of).getTime()) {
            continue;
          }
          const isChanged = existing.price_paise !== pricePaise || existing.stock !== stockNum;
          if (isChanged) {
            changed++;
            tx.prepare(`
              UPDATE offer SET price_paise = ?, mrp_paise = ?, stock = ?, stock_as_of = ?, pin_codes = COALESCE(?, pin_codes), missing_runs = 0, version = version + 1, updated_at = ?, updated_by = ?
              WHERE id = ?
            `).run(pricePaise, mrpPaise, stockNum, updatedAt, r.pin_codes || null, nowStr, userId, existing.id);
            tx.prepare(`
              INSERT INTO offer_change (id, organization_id, feed_run_id, offer_id, field_name, old_value, new_value, created_at)
              VALUES (?, ?, ?, ?, 'price_stock', ?, ?, ?)
            `).run(crypto.randomUUID(), organizationId, runId, existing.id, `${existing.price_paise}:${existing.stock}`, `${pricePaise}:${stockNum}`, nowStr);
          } else {
            tx.prepare(`UPDATE offer SET stock_as_of = ?, updated_at = ? WHERE id = ?`).run(updatedAt, nowStr, existing.id);
          }
        } else {
          changed++;
          const catRow = (r.category
            ? tx.prepare(`SELECT id FROM category WHERE lower(name) = lower(?) OR lower(slug) = lower(?)`).get(r.category, r.category) || defaultCat
            : defaultCat) as { id: string };
          const prodId = crypto.randomUUID();
          const varId = crypto.randomUUID();
          const offId = crypto.randomUUID();
          const brand = r.brand || title.split(' ')[0];
          const model = r.model || sku;
          tx.prepare(`
            INSERT INTO product (id, organization_id, category_id, title, brand, model_number, cleaned_model, country_of_origin, status, version, created_at, updated_at, created_by, updated_by)
            VALUES (?, ?, ?, ?, ?, ?, ?, 'India', 'active', 1, ?, ?, ?, ?)
          `).run(prodId, organizationId, catRow.id, title, brand, model, String(model).toUpperCase().replace(/[^A-Z0-9]/g, ''), nowStr, nowStr, userId, userId);

          tx.prepare(`
            INSERT INTO variant (id, organization_id, product_id, label, version, created_at, updated_at, created_by, updated_by)
            VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?)
          `).run(varId, organizationId, prodId, r.variant || 'Standard', nowStr, nowStr, userId, userId);

          tx.prepare(`
            INSERT INTO offer (id, organization_id, merchant_id, sku, variant_id, price_paise, mrp_paise, stock, stock_as_of, moq, pin_codes, status, version, created_at, updated_at, created_by, updated_by)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 'active', 1, ?, ?, ?, ?)
          `).run(offId, organizationId, feed.merchant_id, sku, varId, pricePaise, mrpPaise, stockNum, updatedAt, r.pin_codes || null, nowStr, nowStr, userId, userId);
        }
      }
    }

    tx.prepare(`
      UPDATE feed_run SET rows_accepted = ?, rows_changed = ?, rows_rejected = ?, status = 'done', finished_at = ?
      WHERE id = ?
    `).run(accepted, changed, rejected.length, new Date().toISOString(), runId);

    if (mode === 'live') {
      tx.prepare(`
        UPDATE feed SET last_fingerprint = ?, last_row_count = ?, updated_at = ? WHERE id = ?
      `).run(fileSha, parsed.rows.length, new Date().toISOString(), feedId);
    }
  });

  return {
    run_id: runId,
    status: 'done',
    mode,
    rows: parsed.rows.length,
    accepted,
    changed,
    rejected_count: rejected.length,
    rejected: rejected.map(({ row, sku, field, reason }) => ({ row, sku, field, reason })),
    errors_file: rejected.length > 0 ? `/api/v1/files/errors/${runId}` : null
  };
}

export function patchStockBatch(organizationId: string, userId: string, items: Array<{ sku: string; stock: number; updated_at: string }>) {
  if (!Array.isArray(items) || items.length > 500) {
    throw new AppError(422, 'INVALID_BATCH', 'items must be an array of at most 500 items');
  }
  const db = getDb();
  const merchant = db.prepare(`SELECT id FROM merchant WHERE organization_id = ?`).get(organizationId) as { id: string } | undefined;
  if (!merchant) throw new AppError(404, 'MERCHANT_NOT_FOUND', 'Merchant not found');

  let updated = 0;
  let ignoredOlder = 0;
  const unknownSku: string[] = [];

  withTransaction((tx) => {
    for (const item of items) {
      const offer = tx.prepare(`SELECT * FROM offer WHERE merchant_id = ? AND sku = ?`).get(merchant.id, item.sku) as Record<string, any> | undefined;
      if (!offer) {
        unknownSku.push(item.sku);
        continue;
      }
      if (new Date(item.updated_at).getTime() <= new Date(offer.stock_as_of).getTime()) {
        ignoredOlder++;
        continue;
      }
      tx.prepare(`
        UPDATE offer SET stock = ?, stock_as_of = ?, version = version + 1, updated_at = ?, updated_by = ?
        WHERE id = ?
      `).run(Number(item.stock), item.updated_at, new Date().toISOString(), userId, offer.id);
      updated++;
    }
  });

  return { updated, ignored_older: ignoredOlder, unknown_sku: unknownSku };
}

export function exportErrorCsv(runId: string, organizationId: string): string {
  const errors = getRunErrors(runId, organizationId);
  const lines = ['row,sku,field,reason,raw_title'];
  for (const e of errors) {
    const raw = JSON.parse(e.raw_row_json || '{}');
    const cells = [
      e.row_number,
      sanitizeFormulaCell(e.sku || ''),
      sanitizeFormulaCell(e.field_name || ''),
      sanitizeFormulaCell(e.reason),
      sanitizeFormulaCell(raw.title || '')
    ].map((c) => `"${String(c).replace(/"/g, '""')}"`);
    lines.push(cells.join(','));
  }
  return lines.join('\n');
}
