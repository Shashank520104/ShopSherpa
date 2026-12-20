import { toRupees } from '../../../shared/money.ts';

export function formatProductDetail(bundle: {
  product: Record<string, any>;
  attributes: Record<string, any>[];
  variants: Record<string, any>[];
  offers: Record<string, any>[];
}) {
  const { product, attributes, variants, offers } = bundle;
  return {
    product: {
      id: product.id,
      title: product.title,
      brand: product.brand,
      model_number: product.model_number,
      gtin: product.gtin,
      description: product.description,
      country_of_origin: product.country_of_origin,
      category_id: product.category_id,
      category_name: product.category_name,
      category_slug: product.category_slug,
      data_quality: product.data_quality,
      images: JSON.parse(product.images || '[]'),
      attributes: attributes.map((a) => ({
        id: a.id,
        name: a.attr_name,
        value: a.attr_value,
        unit: a.unit,
        source: a.source,
        is_safety: Boolean(a.is_safety),
        status: a.status
      })),
      variants: variants.map((v) => ({ id: v.id, label: v.label, color: v.color })),
      offers: offers.map((o) => ({
        offer_id: o.id,
        sku: o.sku,
        variant_id: o.variant_id,
        variant_label: o.variant_label,
        seller: o.seller_name,
        merchant_id: o.merchant_id,
        reliability_score: o.total_orders < 20 ? null : o.reliability_score,
        price: toRupees(o.price_paise),
        mrp: toRupees(o.mrp_paise),
        currency: 'INR',
        stock: o.stock,
        stock_as_of: o.stock_as_of,
        moq: o.moq,
        return_rule: o.return_rule || o.merchant_return_rule
      }))
    }
  };
}
