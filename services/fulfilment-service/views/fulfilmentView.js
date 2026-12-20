const { toRupees } = require('../../../shared/money');

function formatOrderSummary(o) {
  const snap = JSON.parse(o.snapshot_json || '{}');
  return {
    id: o.id,
    order_no: o.order_no,
    title: snap.title || 'Order',
    total: toRupees(o.total_paise),
    upi_fee: toRupees(o.upi_fee_paise || 0),
    currency: 'INR',
    merchant_name: o.merchant_name,
    buyer_name: o.buyer_name,
    prepared_by_agent: Boolean(o.agent_profile_id),
    promised_date: o.promised_date,
    status: o.status,
    shipment_state: o.shipment_state,
    tracking_no: o.tracking_no,
    created_at: o.created_at
  };
}

module.exports = { formatOrderSummary };
