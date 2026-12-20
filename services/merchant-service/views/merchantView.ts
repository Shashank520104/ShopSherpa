import { toRupees } from '../../../shared/money.ts';
import { computeReliability, type MerchantRow } from '../models/merchantModel.ts';

export function formatMerchant(m: MerchantRow, rules: Record<string, any>[] = []) {
  const rel = computeReliability(m.total_orders, m.cancelled_orders, m.late_orders);
  return {
    id: m.id,
    organization_id: m.organization_id,
    legal_name: m.legal_name,
    trade_name: m.trade_name,
    gstin: m.gstin,
    address: m.address,
    pin_code: m.pin_code,
    return_rule: m.return_rule,
    support_phone: m.support_phone,
    support_email: m.support_email,
    status: m.status,
    review_note: m.review_note,
    reliability: rel,
    total_orders: m.total_orders,
    cancelled_orders: m.cancelled_orders,
    late_orders: m.late_orders,
    version: m.version,
    delivery_rules: rules.map((r) => ({
      id: r.id,
      area_name: r.area_name,
      pin_start: r.pin_start,
      pin_end: r.pin_end,
      packing_days: r.packing_days,
      travel_days: r.travel_days,
      charge: toRupees(r.charge_paise),
      free_above: toRupees(r.free_above_paise),
      currency: 'INR'
    }))
  };
}
