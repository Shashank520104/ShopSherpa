import crypto from 'node:crypto';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { getDb, withTransaction, DB_PATH } from './db.ts';
import { hashPassword } from '../services/identity-service/models/userModel.ts';
import { hashToken } from './authMiddleware.ts';

export function seedDatabase(reset: boolean = true): void {
  if (reset && fs.existsSync(DB_PATH)) {
    try {
      fs.unlinkSync(DB_PATH);
    } catch (_) {}
  }
  const db = getDb();
  const existing = (db.prepare(`SELECT COUNT(*) as c FROM organization`).get() as { c: number }).c;
  if (existing > 0 && !reset) return;

  const now = new Date();
  const nowStr = now.toISOString();
  const min12Ago = new Date(now.getTime() - 12 * 60000).toISOString();
  const hrs2Ago = new Date(now.getTime() - 2 * 3600000).toISOString();
  const days3Ago = new Date(now.getTime() - 70 * 3600000).toISOString();
  const passHash = hashPassword('sherpa123');

  const ids = {
    orgConsumer: 'org_consumer_neha',
    orgSahyadri: 'org_merchant_sahyadri',
    orgDeccan: 'org_merchant_deccan',
    orgMula: 'org_merchant_mula',
    orgTrimurti: 'org_b2b_trimurti',
    orgPrakash: 'org_sup_prakash',
    orgUjjwal: 'org_sup_ujjwal',
    orgNova: 'org_sup_nova',
    orgOps: 'org_platform_ops',

    userNeha: 'usr_neha',
    userAshok: 'usr_ashok',
    userPallavi: 'usr_pallavi',
    userDeccan: 'usr_deccan',
    userMula: 'usr_mula',
    userImtiaz: 'usr_imtiaz',
    userShalini: 'usr_shalini',
    userPrakash: 'usr_prakash',
    userUjjwal: 'usr_ujjwal',
    userNova: 'usr_nova',
    userRohini: 'usr_rohini',

    addrNeha: 'adr_home',

    mSahyadri: 'mer_sahyadri',
    mDeccan: 'mer_deccan',
    mMula: 'mer_mula',
    mPrakash: 'mer_prakash',
    mUjjwal: 'mer_ujjwal',
    mNova: 'mer_nova',

    catMixer: 'cat_mixer_grinder',
    catKettle: 'cat_kettle',
    catBatten: 'cat_led_batten',
    catTv: 'cat_television',

    prodVayu: 'prd_vayu_750',
    prodKettle: 'prd_kettle_15',
    prodBatten: 'prd_led_20w',
    prodTv: 'prd_tv_43',

    varVayuRed: 'var_vayu_red',
    varVayuBlack: 'var_vayu_black',
    varKettle: 'var_kettle',
    varBatten: 'var_batten',
    varTv: 'var_tv',

    offA: 'off_a1',
    offB: 'off_b3',
    offC: 'off_c7',
    offKettle: 'off_kettle',
    offTv: 'off_tv',

    feedSahyadri: 'feed_sahyadri_main',
    appMitra: 'app_mitra',
    appQuickBuy: 'app_quickbuy',
    profNehaMitra: 'prof_neha_mitra',

    rfq031: 'rfq_2026_031'
  };

  withTransaction((tx) => {
    const orgs: Array<[string, string]> = [
      [ids.orgConsumer, 'Neha Kapoor Household'],
      [ids.orgSahyadri, 'Sahyadri Home Store'],
      [ids.orgDeccan, 'Deccan Appliances'],
      [ids.orgMula, 'Mula Electricals'],
      [ids.orgTrimurti, 'Trimurti Warehousing Pvt. Ltd.'],
      [ids.orgPrakash, 'Prakash Lighting'],
      [ids.orgUjjwal, 'Ujjwal Electricals'],
      [ids.orgNova, 'Nova Lumen'],
      [ids.orgOps, 'ShopSherpa Operations']
    ];
    for (const [id, name] of orgs) {
      tx.prepare(`INSERT INTO organization (id, name, created_at, updated_at) VALUES (?, ?, ?, ?)`).run(id, name, nowStr, nowStr);
    }

    const users: Array<[string, string, string, string, string[], number]> = [
      [ids.userNeha, ids.orgConsumer, 'neha@example.in', 'Neha Kapoor', ['consumer'], 0],
      [ids.userAshok, ids.orgSahyadri, 'ashok@sahyadri.in', 'Ashok Deshpande', ['merchant_owner'], 0],
      [ids.userPallavi, ids.orgSahyadri, 'pallavi@sahyadri.in', 'Pallavi Joshi', ['catalogue_manager'], 0],
      [ids.userDeccan, ids.orgDeccan, 'owner@deccan.in', 'Ramesh Kulkarni', ['merchant_owner'], 0],
      [ids.userMula, ids.orgMula, 'owner@mula.in', 'Suresh Pawar', ['merchant_owner'], 0],
      [ids.userImtiaz, ids.orgTrimurti, 'imtiaz@trimurti.in', 'Imtiaz Khan', ['business_requester'], 10000000],
      [ids.userShalini, ids.orgTrimurti, 'shalini@trimurti.in', 'Shalini Nair', ['purchase_approver'], 50000000],
      [ids.userPrakash, ids.orgPrakash, 'sales@prakash.in', 'Prakash Lighting Sales', ['supplier_user', 'merchant_owner'], 0],
      [ids.userUjjwal, ids.orgUjjwal, 'sales@ujjwal.in', 'Ujjwal Electricals Sales', ['supplier_user', 'merchant_owner'], 0],
      [ids.userNova, ids.orgNova, 'sales@novalumen.in', 'Nova Lumen Sales', ['supplier_user', 'merchant_owner'], 0],
      [ids.userRohini, ids.orgOps, 'rohini@shopsherpa.in', 'Rohini Sharma', ['platform_operator'], 0]
    ];
    for (const [id, orgId, email, name, roles, limit] of users) {
      tx.prepare(`
        INSERT INTO app_user (id, organization_id, email, full_name, password_hash, roles, spend_limit_paise, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
      `).run(id, orgId, email, name, passHash, JSON.stringify(roles), limit, nowStr, nowStr);
    }

    tx.prepare(`
      INSERT INTO user_address (id, organization_id, user_id, label, line1, city, pin_code, created_at, updated_at)
      VALUES (?, ?, ?, 'Home', '14 Paud Road, Kothrud', 'Pune', '411038', ?, ?)
    `).run(ids.addrNeha, ids.orgConsumer, ids.userNeha, nowStr, nowStr);

    const merchants: Array<[string, string, string, string, string, string, string, string, string, string, string, string, number, number, number, number, number]> = [
      [ids.mSahyadri, ids.orgSahyadri, 'Sahyadri Home Store', 'Sahyadri Home Store', '27ABCDE1234F1Z5', 'FC Road, Pune', '411004', 'tok_sahyadri_1', '7 days, unused', '9822001122', 'support@sahyadri.in', 'active', 86, 100, 2, 4, 0.94],
      [ids.mDeccan, ids.orgDeccan, 'Deccan Appliances Pvt Ltd', 'Deccan Appliances', '27AABCU9603R1ZM', 'Camp, Pune', '411001', 'tok_deccan_1', '7 days, unused', '9822003344', 'support@deccan.in', 'active', 88, 80, 2, 3, 0.93],
      [ids.mMula, ids.orgMula, 'Mula Electricals', 'Mula Electricals', '27AAACM1234B1Z2', 'Aundh, Pune', '411007', 'tok_mula_1', '7 days, unused', '9822005566', 'support@mula.in', 'active', 90, 120, 2, 2, 0.95],
      [ids.mPrakash, ids.orgPrakash, 'Prakash Lighting Industries', 'Prakash Lighting', '27AAACP1111A1Z1', 'MIDC, Pune', '411026', 'tok_prakash_1', '14 days B2B', '9822007788', 'sales@prakash.in', 'active', 96, 200, 1, 2, 0.96],
      [ids.mUjjwal, ids.orgUjjwal, 'Ujjwal Electricals LLP', 'Ujjwal Electricals', '27AAACU2222B1Z2', 'Nashik', '422001', 'tok_ujjwal_1', '14 days B2B', '9822008899', 'sales@ujjwal.in', 'active', 88, 100, 2, 3, 0.88],
      [ids.mNova, ids.orgNova, 'Nova Lumen India', 'Nova Lumen', '27AAACN3333C1Z3', 'Bhosari, Pune', '411039', 'tok_nova_1', '14 days B2B', '9822009900', 'sales@novalumen.in', 'active', 92, 150, 1, 3, 0.92]
    ];
    for (const m of merchants) {
      tx.prepare(`
        INSERT INTO merchant (id, organization_id, legal_name, trade_name, gstin, address, pin_code, bank_token, return_rule, support_phone, support_email, status, reliability_score, total_orders, cancelled_orders, late_orders, on_time_share, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(...m, nowStr, nowStr);
    }

    const rules: Array<[string, string, string, string, string, string, number, number, number, number]> = [
      ['rule_sahyadri', ids.orgSahyadri, ids.mSahyadri, 'Pune', '411001', '411062', 1, 1, 7900, 99900],
      ['rule_deccan', ids.orgDeccan, ids.mDeccan, 'Pune', '411001', '411062', 3, 3, 14900, 0],
      ['rule_mula', ids.orgMula, ids.mMula, 'Pune', '411001', '411062', 1, 2, 9900, 0]
    ];
    for (const r of rules) {
      tx.prepare(`
        INSERT INTO delivery_rule (id, organization_id, merchant_id, area_name, pin_start, pin_end, packing_days, travel_days, charge_paise, free_above_paise, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(...r, nowStr, nowStr);
    }

    const cats: Array<[string, string, string]> = [
      [ids.catMixer, 'mixer_grinder', 'Mixer grinders'],
      [ids.catKettle, 'kettle', 'Kettles'],
      [ids.catBatten, 'led_batten', 'LED Battens'],
      [ids.catTv, 'television', 'Televisions']
    ];
    for (const [id, slug, name] of cats) {
      tx.prepare(`INSERT INTO category (id, slug, name, created_at) VALUES (?, ?, ?, ?)`).run(id, slug, name, nowStr);
    }

    tx.prepare(`
      INSERT INTO product (id, organization_id, category_id, title, brand, model_number, cleaned_model, gtin, description, country_of_origin, data_quality, status, created_at, updated_at)
      VALUES (?, ?, ?, 'Vayu 750 W Mixer Grinder, red, 3 jars', 'Vayu', 'MG-750', 'MG750', '8900000012345', '3 stainless steel jars, 2 year warranty.', 'India', 95, 'active', ?, ?)
    `).run(ids.prodVayu, ids.orgSahyadri, ids.catMixer, nowStr, nowStr);

    tx.prepare(`
      INSERT INTO product (id, organization_id, category_id, title, brand, model_number, cleaned_model, description, country_of_origin, data_quality, status, created_at, updated_at)
      VALUES (?, ?, ?, 'Steel Kettle 1.5 L', 'AquaHeat', 'KET-15L', 'KET15L', '1.5 litre stainless steel electric kettle.', 'India', 88, 'active', ?, ?)
    `).run(ids.prodKettle, ids.orgSahyadri, ids.catKettle, nowStr, nowStr);

    tx.prepare(`
      INSERT INTO product (id, organization_id, category_id, title, brand, model_number, cleaned_model, description, country_of_origin, data_quality, status, created_at, updated_at)
      VALUES (?, ?, ?, 'Smart LED TV 43 inch 4K', 'VisionPlus', 'VP-43UHD', 'VP43UHD', '43 inch 4K television.', 'India', 90, 'active', ?, ?)
    `).run(ids.prodTv, ids.orgDeccan, ids.catTv, nowStr, nowStr);

    tx.prepare(`INSERT INTO product_attribute (id, organization_id, product_id, attr_name, attr_value, unit, source, status, created_at, updated_at) VALUES (?, ?, ?, 'power_w', '750', 'W', 'merchant', 'confirmed', ?, ?)`)
      .run(crypto.randomUUID(), ids.orgSahyadri, ids.prodVayu, nowStr, nowStr);
    tx.prepare(`INSERT INTO product_attribute (id, organization_id, product_id, attr_name, attr_value, unit, source, status, created_at, updated_at) VALUES (?, ?, ?, 'jars', '3', 'jars', 'merchant', 'confirmed', ?, ?)`)
      .run(crypto.randomUUID(), ids.orgSahyadri, ids.prodVayu, nowStr, nowStr);
    tx.prepare(`INSERT INTO product_attribute (id, organization_id, product_id, attr_name, attr_value, unit, source, status, created_at, updated_at) VALUES (?, ?, ?, 'color', 'red', '', 'merchant', 'confirmed', ?, ?)`)
      .run(crypto.randomUUID(), ids.orgSahyadri, ids.prodVayu, nowStr, nowStr);

    tx.prepare(`INSERT INTO variant (id, organization_id, product_id, label, color, created_at, updated_at) VALUES (?, ?, ?, 'Red 3 jar', 'red', ?, ?)`).run(ids.varVayuRed, ids.orgSahyadri, ids.prodVayu, nowStr, nowStr);
    tx.prepare(`INSERT INTO variant (id, organization_id, product_id, label, color, created_at, updated_at) VALUES (?, ?, ?, 'Black 3 jar', 'black', ?, ?)`).run(ids.varVayuBlack, ids.orgSahyadri, ids.prodVayu, nowStr, nowStr);
    tx.prepare(`INSERT INTO variant (id, organization_id, product_id, label, color, created_at, updated_at) VALUES (?, ?, ?, 'Steel', 'steel', ?, ?)`).run(ids.varKettle, ids.orgSahyadri, ids.prodKettle, nowStr, nowStr);
    tx.prepare(`INSERT INTO variant (id, organization_id, product_id, label, color, created_at, updated_at) VALUES (?, ?, ?, '43 inch', 'black', ?, ?)`).run(ids.varTv, ids.orgDeccan, ids.prodTv, nowStr, nowStr);

    const offers: Array<[string, string, string, string, string, number, number, number, string]> = [
      [ids.offA, ids.orgSahyadri, ids.mSahyadri, 'VAYU-750-R3', ids.varVayuRed, 349900, 429500, 12, min12Ago],
      [ids.offB, ids.orgDeccan, ids.mDeccan, 'DEC-VAYU-750', ids.varVayuRed, 329900, 429500, 8, hrs2Ago],
      [ids.offC, ids.orgMula, ids.mMula, 'MUL-VAYU-750', ids.varVayuRed, 339900, 429500, 5, days3Ago],
      [ids.offKettle, ids.orgSahyadri, ids.mSahyadri, 'KET-15L', ids.varKettle, 89900, 129900, 8, min12Ago],
      [ids.offTv, ids.orgDeccan, ids.mDeccan, 'TV-43-VP', ids.varTv, 2499900, 3299900, 4, min12Ago]
    ];
    for (const [id, orgId, merId, sku, varId, price, mrp, stock, asOf] of offers) {
      tx.prepare(`
        INSERT INTO offer (id, organization_id, merchant_id, sku, variant_id, price_paise, mrp_paise, stock, stock_as_of, moq, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'active', ?, ?)
      `).run(id, orgId, merId, sku, varId, price, mrp, stock, asOf, nowStr, nowStr);
    }

    tx.prepare(`
      INSERT INTO feed (id, organization_id, merchant_id, name, format, schedule_hours, status, last_row_count, created_at, updated_at)
      VALUES (?, ?, ?, 'Main stock feed', 'csv', 4, 'active', 0, ?, ?)
    `).run(ids.feedSahyadri, ids.orgSahyadri, ids.mSahyadri, nowStr, nowStr);

    tx.prepare(`
      INSERT INTO agent_app (id, name, developer_name, contact_email, privacy_url, redirect_uri, status, created_at)
      VALUES (?, 'Mitra', 'Example Assistant Co.', 'dev@mitra.example', 'https://mitra.example/privacy', 'https://mitra.example/cb', 'active', ?)
    `).run(ids.appMitra, nowStr);

    tx.prepare(`
      INSERT INTO agent_app (id, name, developer_name, contact_email, privacy_url, redirect_uri, status, created_at)
      VALUES (?, 'QuickBuy Bot', 'FastScripts', 'bot@quickbuy.example', 'https://quickbuy.example/privacy', 'https://quickbuy.example/cb', 'active', ?)
    `).run(ids.appQuickBuy, nowStr);

    tx.prepare(`
      INSERT INTO agent_profile (id, organization_id, user_id, agent_app_id, scopes, category_ids, per_order_paise, monthly_paise, approval_mode, expires_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 400000, 1000000, 'every', '2027-02-28T23:59:59Z', ?, ?)
    `).run(
      ids.profNehaMitra,
      ids.orgConsumer,
      ids.userNeha,
      ids.appMitra,
      JSON.stringify(['catalogue.read', 'quote.create', 'order.request', 'order.read_own']),
      JSON.stringify([ids.catMixer, ids.catKettle]),
      nowStr,
      nowStr
    );

    const demoToken = 'agt_mitra_neha_demo_token';
    tx.prepare(`
      INSERT INTO agent_token (id, agent_profile_id, token_hash, expires_at, created_at)
      VALUES (?, ?, ?, '2027-02-28T23:59:59Z', ?)
    `).run(crypto.randomUUID(), ids.profNehaMitra, hashToken(demoToken), nowStr);

    tx.prepare(`
      INSERT INTO rfq (id, organization_id, rfq_no, requester_id, title, category_id, specification_json, quantity, unit, required_by, answer_by, weights_json, invited_merchant_ids, status, created_at, updated_at)
      VALUES (?, ?, 'RFQ-2026-031', ?, '500 LED battens, 20 W, 4 ft', ?, ?, 500, 'pieces', '2026-12-28T17:00:00Z', '2026-12-16T17:00:00Z', ?, ?, 'open', ?, ?)
    `).run(
      ids.rfq031,
      ids.orgTrimurti,
      ids.userImtiaz,
      ids.catBatten,
      JSON.stringify({ power_w: 20, length_ft: 4, color_temp: '6500 K' }),
      JSON.stringify({ price: 50, speed: 25, reliability: 25 }),
      JSON.stringify([ids.mPrakash, ids.mUjjwal, ids.mNova]),
      nowStr,
      nowStr
    );

    tx.prepare(`INSERT INTO rfq_delivery (id, rfq_id, warehouse_name, pin_code, quantity) VALUES (?, ?, 'Warehouse A', '422001', 200)`).run(crypto.randomUUID(), ids.rfq031);
    tx.prepare(`INSERT INTO rfq_delivery (id, rfq_id, warehouse_name, pin_code, quantity) VALUES (?, ?, 'Warehouse B', '422002', 200)`).run(crypto.randomUUID(), ids.rfq031);
    tx.prepare(`INSERT INTO rfq_delivery (id, rfq_id, warehouse_name, pin_code, quantity) VALUES (?, ?, 'Warehouse C', '422003', 100)`).run(crypto.randomUUID(), ids.rfq031);

    const supQuotes: Array<[string, number, number, number, number, string, number]> = [
      [ids.mPrakash, 500, 21200, 600000, 7, '2 years', 200],
      [ids.mUjjwal, 500, 19800, 950000, 14, '1 year', 500],
      [ids.mNova, 500, 20500, 400000, 9, '2 years', 100]
    ];
    for (const [mId, qty, unitP, freight, days, war, moq] of supQuotes) {
      tx.prepare(`
        INSERT INTO supplier_quote (id, rfq_id, merchant_id, version_no, quoted_quantity, unit_price_paise, freight_paise, delivery_days, warranty, moq, valid_until, submitted_at, is_late)
        VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?, '2026-12-24', '2026-12-16T14:00:00Z', 0)
      `).run(crypto.randomUUID(), ids.rfq031, mId, qty, unitP, freight, days, war, moq);
    }
  });

  console.log('Seeded ShopSherpa database with Case Study 1 & Case Study 2 data.');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  seedDatabase(true);
}
