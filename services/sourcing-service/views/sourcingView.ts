import { toRupees } from '../../../shared/money.ts';

export function formatRfq(r: Record<string, any>) {
  return {
    id: r.id,
    rfq_no: r.rfq_no,
    title: r.title,
    specification: JSON.parse(r.specification_json),
    quantity: r.quantity,
    unit: r.unit,
    required_by: r.required_by,
    answer_by: r.answer_by,
    weights: JSON.parse(r.weights_json),
    status: r.status,
    created_at: r.created_at
  };
}

export function formatPo(po: Record<string, any>) {
  return {
    id: po.id,
    po_no: po.po_no,
    rfq_no: po.rfq_no,
    title: po.title,
    supplier_name: po.supplier_name,
    ordered_qty: po.ordered_qty,
    unit_price: toRupees(po.unit_price_paise),
    freight: toRupees(po.freight_paise),
    gst: toRupees(po.gst_paise),
    total: toRupees(po.total_paise),
    currency: 'INR',
    status: po.status,
    receipts: po.receipts || [],
    invoices: (po.invoices || []).map((inv: Record<string, any>) => ({
      ...inv,
      diff_amount: toRupees(inv.diff_paise),
      total: toRupees(inv.total_paise)
    }))
  };
}
