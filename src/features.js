// كل نوع محل بيشوف بس الأدوات اللي بتلزمه
export function feat(shop) {
  const t = (shop && shop.shop_type) || 'other';
  const market = t === 'market';
  return {
    type: t,
    market,
    sizes: !market,                                  // موديل بمقاسات
    weight: t !== 'clothes',                         // بيع بالوزن
    packSell: !market || !!(shop && shop.sell_pack), // بيع الكرتونة كاملة
    expiry: t !== 'clothes',
  };
}
