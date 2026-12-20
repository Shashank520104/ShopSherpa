PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS organization (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  settings TEXT NOT NULL DEFAULT '{"session_hours":10,"daily_ai_limit_paise":50000,"ai_spent_today_paise":0}',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'closed')),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_user (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  email TEXT NOT NULL COLLATE NOCASE,
  full_name TEXT NOT NULL,
  phone TEXT,
  password_hash TEXT NOT NULL,
  roles TEXT NOT NULL,
  spend_limit_paise INTEGER NOT NULL DEFAULT 0,
  is_minor INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('invited', 'active', 'disabled')),
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by TEXT,
  updated_by TEXT,
  UNIQUE(organization_id, email)
);

CREATE TABLE IF NOT EXISTS user_session (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES app_user(id),
  organization_id TEXT NOT NULL REFERENCES organization(id),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_address (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  user_id TEXT NOT NULL REFERENCES app_user(id),
  label TEXT NOT NULL,
  line1 TEXT NOT NULL,
  city TEXT NOT NULL,
  pin_code TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by TEXT,
  updated_by TEXT
);

CREATE TABLE IF NOT EXISTS audit_event (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  occurred_at TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL,
  object_type TEXT NOT NULL,
  object_id TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT,
  request_id TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_org_time ON audit_event(organization_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS merchant (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  legal_name TEXT NOT NULL,
  trade_name TEXT NOT NULL,
  gstin TEXT,
  address TEXT NOT NULL,
  pin_code TEXT NOT NULL,
  bank_token TEXT,
  bank_verified_at TEXT,
  return_rule TEXT NOT NULL DEFAULT '7 days, unused',
  support_phone TEXT NOT NULL,
  support_email TEXT NOT NULL,
  api_key_hash TEXT,
  api_endpoint TEXT,
  status TEXT NOT NULL DEFAULT 'registered' CHECK (status IN ('registered', 'details_complete', 'under_review', 'active', 'paused', 'closed')),
  review_note TEXT,
  reliability_score REAL NOT NULL DEFAULT 100,
  total_orders INTEGER NOT NULL DEFAULT 0,
  cancelled_orders INTEGER NOT NULL DEFAULT 0,
  late_orders INTEGER NOT NULL DEFAULT 0,
  on_time_share REAL NOT NULL DEFAULT 0.95,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by TEXT,
  updated_by TEXT
);

CREATE TABLE IF NOT EXISTS merchant_bank_change (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  merchant_id TEXT NOT NULL REFERENCES merchant(id),
  old_bank_token TEXT,
  new_bank_token TEXT NOT NULL,
  confirmed_by TEXT,
  effective_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'applied', 'cancelled')),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS merchant_document (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  merchant_id TEXT NOT NULL REFERENCES merchant(id),
  doc_type TEXT NOT NULL,
  file_name TEXT NOT NULL,
  storage_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'uploaded' CHECK (status IN ('uploaded', 'verified', 'rejected')),
  note TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by TEXT,
  updated_by TEXT
);

CREATE TABLE IF NOT EXISTS delivery_rule (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  merchant_id TEXT NOT NULL REFERENCES merchant(id),
  area_name TEXT NOT NULL,
  pin_start TEXT NOT NULL,
  pin_end TEXT NOT NULL,
  packing_days INTEGER NOT NULL DEFAULT 1,
  travel_days INTEGER NOT NULL DEFAULT 1,
  charge_paise INTEGER NOT NULL DEFAULT 0,
  free_above_paise INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by TEXT,
  updated_by TEXT
);

CREATE TABLE IF NOT EXISTS merchant_score (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  merchant_id TEXT NOT NULL REFERENCES merchant(id),
  score_date TEXT NOT NULL,
  score REAL NOT NULL,
  cancellation_pct REAL NOT NULL,
  late_pct REAL NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(merchant_id, score_date)
);

CREATE TABLE IF NOT EXISTS category (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  parent_id TEXT REFERENCES category(id),
  attribute_schema TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS product (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  category_id TEXT NOT NULL REFERENCES category(id),
  title TEXT NOT NULL,
  brand TEXT NOT NULL,
  model_number TEXT NOT NULL,
  cleaned_model TEXT NOT NULL,
  gtin TEXT,
  description TEXT NOT NULL DEFAULT '',
  country_of_origin TEXT NOT NULL DEFAULT 'India',
  images TEXT NOT NULL DEFAULT '[]',
  data_quality INTEGER NOT NULL DEFAULT 80,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'pending_join', 'archived')),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by TEXT,
  updated_by TEXT
);

CREATE TABLE IF NOT EXISTS variant (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  product_id TEXT NOT NULL REFERENCES product(id),
  label TEXT NOT NULL,
  color TEXT,
  size_or_pack TEXT,
  attributes TEXT NOT NULL DEFAULT '{}',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by TEXT,
  updated_by TEXT
);

CREATE TABLE IF NOT EXISTS product_attribute (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  product_id TEXT NOT NULL REFERENCES product(id),
  attr_name TEXT NOT NULL,
  attr_value TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL CHECK (source IN ('feed', 'merchant', 'operator', 'suggestion')),
  is_safety INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('suggested', 'confirmed', 'rejected')),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by TEXT,
  updated_by TEXT
);

CREATE TABLE IF NOT EXISTS match_decision (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  incoming_title TEXT NOT NULL,
  incoming_brand TEXT NOT NULL,
  incoming_model TEXT NOT NULL,
  incoming_gtin TEXT,
  incoming_attrs TEXT NOT NULL DEFAULT '{}',
  candidate_product_id TEXT REFERENCES product(id),
  points INTEGER NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('auto_joined', 'pending_operator', 'new_product', 'approved_join', 'separated')),
  decided_by TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS offer (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  merchant_id TEXT NOT NULL REFERENCES merchant(id),
  sku TEXT NOT NULL,
  variant_id TEXT NOT NULL REFERENCES variant(id),
  price_paise INTEGER NOT NULL CHECK (price_paise > 0),
  mrp_paise INTEGER NOT NULL CHECK (price_paise <= mrp_paise),
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  stock_as_of TEXT NOT NULL,
  moq INTEGER NOT NULL DEFAULT 1 CHECK (moq >= 1),
  pin_codes TEXT,
  return_rule TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'hidden', 'paused')),
  missing_runs INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by TEXT,
  updated_by TEXT,
  UNIQUE(merchant_id, sku)
);

CREATE INDEX IF NOT EXISTS idx_offer_variant_price ON offer(variant_id, status, price_paise);
CREATE INDEX IF NOT EXISTS idx_offer_aging ON offer(stock_as_of);

CREATE TABLE IF NOT EXISTS price_step (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  offer_id TEXT NOT NULL REFERENCES offer(id),
  min_qty INTEGER NOT NULL CHECK (min_qty >= 1),
  unit_price_paise INTEGER NOT NULL CHECK (unit_price_paise > 0),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS feed (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  merchant_id TEXT NOT NULL REFERENCES merchant(id),
  name TEXT NOT NULL,
  format TEXT NOT NULL CHECK (format IN ('csv', 'excel', 'json', 'api')),
  source_url TEXT,
  schedule_hours INTEGER NOT NULL DEFAULT 4,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'paused')),
  last_fingerprint TEXT,
  last_row_count INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by TEXT,
  updated_by TEXT
);

CREATE TABLE IF NOT EXISTS feed_mapping (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  feed_id TEXT NOT NULL REFERENCES feed(id),
  mapping_json TEXT NOT NULL,
  version_no INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  created_by TEXT
);

CREATE TABLE IF NOT EXISTS feed_run (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  feed_id TEXT NOT NULL REFERENCES feed(id),
  file_sha256 TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('full', 'changes')),
  mode TEXT NOT NULL CHECK (mode IN ('test', 'live')),
  rows_total INTEGER NOT NULL DEFAULT 0,
  rows_accepted INTEGER NOT NULL DEFAULT 0,
  rows_changed INTEGER NOT NULL DEFAULT 0,
  rows_rejected INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('running', 'done', 'stopped', 'failed')),
  stop_reason TEXT,
  errors_file_path TEXT,
  created_at TEXT NOT NULL,
  finished_at TEXT
);

CREATE TABLE IF NOT EXISTS feed_row_error (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  feed_run_id TEXT NOT NULL REFERENCES feed_run(id),
  row_number INTEGER NOT NULL,
  sku TEXT,
  field_name TEXT,
  reason TEXT NOT NULL,
  raw_row_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS offer_change (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  feed_run_id TEXT NOT NULL REFERENCES feed_run(id),
  offer_id TEXT NOT NULL REFERENCES offer(id),
  field_name TEXT NOT NULL,
  old_value TEXT,
  new_value TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS quote (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  quote_no TEXT NOT NULL UNIQUE,
  buyer_id TEXT NOT NULL REFERENCES app_user(id),
  agent_profile_id TEXT,
  offer_id TEXT NOT NULL REFERENCES offer(id),
  quantity INTEGER NOT NULL CHECK (quantity >= 1),
  deliver_to TEXT NOT NULL,
  buyer_type TEXT NOT NULL DEFAULT 'consumer' CHECK (buyer_type IN ('consumer', 'business')),
  lines_json TEXT NOT NULL,
  total_paise INTEGER NOT NULL,
  arrives_date TEXT NOT NULL,
  stock_confirmed INTEGER NOT NULL DEFAULT 1,
  freshness_note TEXT,
  content_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  replaces_quote_id TEXT REFERENCES quote(id),
  status TEXT NOT NULL DEFAULT 'quoted' CHECK (status IN ('quoted', 'approved', 'ordered', 'expired', 'cancelled')),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by TEXT,
  updated_by TEXT
);

CREATE INDEX IF NOT EXISTS idx_quote_expires ON quote(expires_at);

CREATE TABLE IF NOT EXISTS stock_reservation (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  offer_id TEXT NOT NULL REFERENCES offer(id),
  quote_id TEXT NOT NULL REFERENCES quote(id),
  quantity INTEGER NOT NULL CHECK (quantity >= 1),
  expires_at TEXT NOT NULL,
  released_at TEXT,
  used_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_reservation_active ON stock_reservation(offer_id, expires_at);

CREATE TABLE IF NOT EXISTS agent_app (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  developer_name TEXT NOT NULL,
  contact_email TEXT NOT NULL,
  privacy_url TEXT NOT NULL,
  redirect_uri TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('pending', 'test', 'active', 'stopped')),
  stop_note TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS agent_profile (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  user_id TEXT NOT NULL REFERENCES app_user(id),
  agent_app_id TEXT NOT NULL REFERENCES agent_app(id),
  scopes TEXT NOT NULL,
  category_ids TEXT NOT NULL,
  per_order_paise INTEGER NOT NULL CHECK (per_order_paise >= 100 AND per_order_paise <= 20000000),
  monthly_paise INTEGER NOT NULL,
  approval_mode TEXT NOT NULL DEFAULT 'every' CHECK (approval_mode IN ('every', 'above_amount')),
  approval_threshold_paise INTEGER DEFAULT 0,
  dpdp_notice_version TEXT NOT NULL DEFAULT 'v1.0-2026',
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  revoke_reason TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by TEXT,
  updated_by TEXT
);

CREATE TABLE IF NOT EXISTS agent_profile_version (
  id TEXT PRIMARY KEY,
  agent_profile_id TEXT NOT NULL REFERENCES agent_profile(id),
  version_no INTEGER NOT NULL,
  settings_json TEXT NOT NULL,
  changed_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS agent_token (
  id TEXT PRIMARY KEY,
  agent_profile_id TEXT NOT NULL REFERENCES agent_profile(id),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS agent_call (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  agent_profile_id TEXT NOT NULL REFERENCES agent_profile(id),
  tool TEXT NOT NULL,
  request_id TEXT,
  purpose TEXT,
  arguments_json TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('allowed', 'refused')),
  reason TEXT,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_agent_call_profile_time ON agent_call(agent_profile_id, created_at DESC);

CREATE TABLE IF NOT EXISTS agent_spend (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  agent_profile_id TEXT NOT NULL REFERENCES agent_profile(id),
  quote_id TEXT NOT NULL REFERENCES quote(id),
  amount_paise INTEGER NOT NULL,
  spend_month TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('open', 'spent', 'released')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS approval (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  quote_id TEXT NOT NULL REFERENCES quote(id),
  buyer_id TEXT NOT NULL REFERENCES app_user(id),
  address_id TEXT NOT NULL REFERENCES user_address(id),
  approved_total_paise INTEGER NOT NULL,
  payment_method TEXT NOT NULL,
  shown_snapshot TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('approved', 'declined', 'paid', 'failed')),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payment_intent (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  approval_id TEXT NOT NULL REFERENCES approval(id),
  quote_id TEXT NOT NULL REFERENCES quote(id),
  amount_paise INTEGER NOT NULL,
  upi_fee_paise INTEGER NOT NULL DEFAULT 0,
  method TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'succeeded', 'failed', 'refunded')),
  redirect_url TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payment_event (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  provider_event_id TEXT NOT NULL UNIQUE,
  payment_intent_id TEXT NOT NULL REFERENCES payment_intent(id),
  status TEXT NOT NULL,
  amount_paise INTEGER NOT NULL,
  signature TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS customer_order (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  order_no TEXT NOT NULL UNIQUE,
  quote_id TEXT NOT NULL UNIQUE REFERENCES quote(id),
  buyer_id TEXT NOT NULL REFERENCES app_user(id),
  merchant_id TEXT NOT NULL REFERENCES merchant(id),
  agent_profile_id TEXT,
  address_snapshot TEXT NOT NULL,
  snapshot_json TEXT NOT NULL,
  total_paise INTEGER NOT NULL,
  upi_fee_paise INTEGER NOT NULL DEFAULT 0,
  promised_date TEXT NOT NULL,
  accept_by TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ordered' CHECK (status IN ('ordered', 'accepted', 'packed', 'on_the_way', 'out_for_delivery', 'delivered', 'cancelled', 'returned')),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS order_line (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES customer_order(id),
  offer_id TEXT NOT NULL REFERENCES offer(id),
  sku TEXT NOT NULL,
  title TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  unit_price_paise INTEGER NOT NULL,
  discount_paise INTEGER NOT NULL DEFAULT 0,
  total_paise INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS rfq (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  rfq_no TEXT NOT NULL UNIQUE,
  requester_id TEXT NOT NULL REFERENCES app_user(id),
  title TEXT NOT NULL,
  category_id TEXT REFERENCES category(id),
  specification_json TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit TEXT NOT NULL DEFAULT 'pieces',
  required_by TEXT NOT NULL,
  answer_by TEXT NOT NULL,
  weights_json TEXT NOT NULL,
  invited_merchant_ids TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'open', 'sealed_closed', 'recommended', 'approved', 'rejected', 'ordered')),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by TEXT,
  updated_by TEXT
);

CREATE TABLE IF NOT EXISTS rfq_line (
  id TEXT PRIMARY KEY,
  rfq_id TEXT NOT NULL REFERENCES rfq(id),
  item_name TEXT NOT NULL,
  attributes_json TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  unit TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rfq_delivery (
  id TEXT PRIMARY KEY,
  rfq_id TEXT NOT NULL REFERENCES rfq(id),
  warehouse_name TEXT NOT NULL,
  pin_code TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0)
);

CREATE TABLE IF NOT EXISTS rfq_question (
  id TEXT PRIMARY KEY,
  rfq_id TEXT NOT NULL REFERENCES rfq(id),
  question TEXT NOT NULL,
  answer TEXT,
  answered_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS supplier_quote (
  id TEXT PRIMARY KEY,
  rfq_id TEXT NOT NULL REFERENCES rfq(id),
  merchant_id TEXT NOT NULL REFERENCES merchant(id),
  version_no INTEGER NOT NULL DEFAULT 1,
  quoted_quantity INTEGER NOT NULL,
  unit_price_paise INTEGER NOT NULL CHECK (unit_price_paise >= 0),
  freight_paise INTEGER NOT NULL DEFAULT 0 CHECK (freight_paise >= 0),
  delivery_days INTEGER NOT NULL CHECK (delivery_days >= 0),
  warranty TEXT NOT NULL DEFAULT '1 year',
  moq INTEGER NOT NULL DEFAULT 1,
  valid_until TEXT NOT NULL,
  submitted_at TEXT NOT NULL,
  is_late INTEGER NOT NULL DEFAULT 0,
  late_approved INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  UNIQUE(rfq_id, merchant_id, version_no)
);

CREATE TABLE IF NOT EXISTS rfq_award (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  rfq_id TEXT NOT NULL UNIQUE REFERENCES rfq(id),
  merchant_id TEXT NOT NULL REFERENCES merchant(id),
  supplier_quote_id TEXT NOT NULL REFERENCES supplier_quote(id),
  landed_cost_paise INTEGER NOT NULL,
  gst_paise INTEGER NOT NULL,
  total_with_gst_paise INTEGER NOT NULL,
  reason TEXT NOT NULL,
  recommended_by TEXT NOT NULL REFERENCES app_user(id),
  approver_id TEXT REFERENCES app_user(id),
  approval_status TEXT NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending', 'approved', 'rejected')),
  approval_comment TEXT,
  decided_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS purchase_order (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  po_no TEXT NOT NULL UNIQUE,
  rfq_id TEXT NOT NULL UNIQUE REFERENCES rfq(id),
  merchant_id TEXT NOT NULL REFERENCES merchant(id),
  supplier_quote_id TEXT NOT NULL REFERENCES supplier_quote(id),
  ordered_qty INTEGER NOT NULL,
  unit_price_paise INTEGER NOT NULL,
  freight_paise INTEGER NOT NULL,
  gst_paise INTEGER NOT NULL,
  total_paise INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'partially_received', 'received', 'matched', 'disputed')),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS goods_receipt (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  purchase_order_id TEXT NOT NULL REFERENCES purchase_order(id),
  received_qty INTEGER NOT NULL,
  accepted_qty INTEGER NOT NULL,
  rejected_qty INTEGER NOT NULL,
  notes TEXT,
  received_by TEXT NOT NULL,
  received_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS supplier_invoice (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  purchase_order_id TEXT NOT NULL REFERENCES purchase_order(id),
  invoice_no TEXT NOT NULL,
  invoiced_qty INTEGER NOT NULL,
  unit_price_paise INTEGER NOT NULL,
  freight_paise INTEGER NOT NULL,
  gst_paise INTEGER NOT NULL,
  total_paise INTEGER NOT NULL,
  match_status TEXT NOT NULL,
  diff_qty INTEGER NOT NULL DEFAULT 0,
  diff_paise INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS shipment (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  order_id TEXT NOT NULL REFERENCES customer_order(id),
  partner_name TEXT NOT NULL,
  tracking_no TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'ordered' CHECK (state IN ('ordered', 'accepted', 'packed', 'handed_over', 'in_transit', 'out_for_delivery', 'delivered', 'exception')),
  last_event_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS shipment_event (
  id TEXT PRIMARY KEY,
  shipment_id TEXT NOT NULL REFERENCES shipment(id),
  state TEXT NOT NULL,
  description TEXT NOT NULL,
  location TEXT,
  event_time TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS return_request (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  order_id TEXT NOT NULL REFERENCES customer_order(id),
  buyer_id TEXT NOT NULL REFERENCES app_user(id),
  reason TEXT NOT NULL,
  fault_type TEXT NOT NULL CHECK (fault_type IN ('seller_fault', 'buyer_changed_mind')),
  solution TEXT NOT NULL CHECK (solution IN ('replace', 'refund', 'repair')),
  photos_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'approved', 'rejected', 'completed')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS return_line (
  id TEXT PRIMARY KEY,
  return_request_id TEXT NOT NULL REFERENCES return_request(id),
  order_line_id TEXT NOT NULL REFERENCES order_line(id),
  quantity INTEGER NOT NULL CHECK (quantity >= 1)
);

CREATE TABLE IF NOT EXISTS refund (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL REFERENCES organization(id),
  order_id TEXT NOT NULL REFERENCES customer_order(id),
  return_request_id TEXT REFERENCES return_request(id),
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'approved', 'sent_to_partner', 'completed', 'failed')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS search_session (
  id TEXT PRIMARY KEY,
  query_text TEXT,
  filters_json TEXT NOT NULL,
  ranking_version TEXT NOT NULL DEFAULT 'rank-5',
  mode TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS search_result (
  id TEXT PRIMARY KEY,
  search_session_id TEXT NOT NULL REFERENCES search_session(id),
  offer_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  score REAL NOT NULL,
  score_parts_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_call (
  id TEXT PRIMARY KEY,
  organization_id TEXT,
  task TEXT NOT NULL,
  model TEXT NOT NULL,
  prompt_version TEXT NOT NULL,
  prompt_tokens INTEGER NOT NULL DEFAULT 0,
  completion_tokens INTEGER NOT NULL DEFAULT 0,
  cost_paise INTEGER NOT NULL DEFAULT 0,
  latency_ms INTEGER NOT NULL DEFAULT 0,
  validation_result TEXT NOT NULL,
  reviewer_decision TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS idempotency_key (
  organization_id TEXT NOT NULL,
  key TEXT NOT NULL,
  request_hash TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  response_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (organization_id, key)
);

CREATE TABLE IF NOT EXISTS background_job (
  id TEXT PRIMARY KEY,
  organization_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'done', 'failed')),
  payload_json TEXT NOT NULL,
  result_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
