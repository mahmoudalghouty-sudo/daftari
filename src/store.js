import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { cacheGet, cacheSet, onSynced, isNetErr, markOffline, isOnline } from './offline';

const Ctx = createContext(null);
export const useShop = () => useContext(Ctx);

export const SYM = { ILS: '₪', USD: '$', JOD: 'د.أ' };

export function money(n, cur = 'ILS') {
  const v = Number(n || 0);
  const s = v.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  // السالب: الإشارة لازم تضل جنب الرقم حتى بالعربي
  return v < 0 ? `${SYM[cur] || '₪'} \u2066${s}\u2069` : `${SYM[cur] || '₪'} ${s}`;
}
// عدّ بالعربي: صنف واحد، صنفين، 3 أصناف، 11 صنف
export function count(n, one, two, few, many) {
  n = Number(n);
  if (n === 1) return one;
  if (n === 2) return two;
  if (n >= 3 && n <= 10) return `${n} ${few}`;
  return `${n} ${many}`;
}
export function num(s) {
  const v = parseFloat(String(s ?? '').replace(/[^\d.\-]/g, ''));
  return Number.isFinite(v) ? v : 0;
}

export function ShopProvider({ shop: initialShop, member, children }) {
  const [shop, setShop] = useState(initialShop);
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);

  const isOwner = member && member.role === 'owner';
  const can = useCallback((p) => !!member && (member.role === 'owner' || !!member['can_' + p]), [member]);

  // أول إشي من الجهاز (عشان يفتح بدون نت)، بعدين من السيرفر
  useEffect(() => {
    if (!shop) return;
    (async () => {
      const c = await cacheGet('data:' + shop.id);
      if (c) {
        setProducts((x) => (x.length ? x : c.products || []));
        setCategories((x) => (x.length ? x : c.categories || []));
        setAccounts((x) => (x.length ? x : c.accounts || []));
        setLoading(false);
      }
    })();
  }, [shop && shop.id]);

  const refresh = useCallback(async () => {
    if (!shop) return;
    let p, c, a, sh;
    if (!isOnline()) { setLoading(false); return; }
    try {
      [p, c, a, sh] = await Promise.all([
        supabase.from('products').select('*').eq('shop_id', shop.id).eq('active', true).order('name'),
        supabase.from('categories').select('*').eq('shop_id', shop.id).order('name'),
        supabase.from('payment_accounts').select('*').eq('shop_id', shop.id).order('created_at'),
        supabase.from('shops').select('*').eq('id', shop.id).single(),
      ]);
    } catch (e) { markOffline(); setLoading(false); return; }
    if ([p, c, a].some((r) => r.error && isNetErr(r.error))) { markOffline(); setLoading(false); return; }
    if (!sh.error && sh.data) { setShop(sh.data); cacheSet('shop', sh.data); }
    if (!p.error) setProducts(p.data || []);
    if (!c.error) setCategories(c.data || []);
    if (!a.error) setAccounts(a.data || []);
    if (!p.error && !c.error && !a.error) cacheSet('data:' + shop.id, { products: p.data || [], categories: c.data || [], accounts: a.data || [] });
    setLoading(false);
  }, [shop && shop.id]);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => onSynced(() => refresh()), [refresh]);

  // بيعة انحفظت بدون نت: بننقص الكمية عندنا لحد ما السيرفر يرد
  const takeStock = useCallback((items) => {
    setProducts((list) => {
      const next = list.map((p) => {
        const it = items.find((i) => i.product_id === p.id);
        return it ? { ...p, qty: Number(p.qty) - Number(it.qty) } : p;
      });
      cacheGet('data:' + shop.id).then((c) => cacheSet('data:' + shop.id, { ...(c || {}), products: next }));
      return next;
    });
  }, [shop && shop.id]);

  const value = { shop, member, isOwner, can, products, categories, accounts, loading, refresh, takeStock, cur: (shop && shop.currency) || 'ILS' };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function stockState(p) {
  const q = Number(p.qty || 0);
  if (q <= 0) return 'out';
  if (q <= Number(p.alert_qty || 0)) return 'low';
  return 'ok';
}
export function expiringSoon(p, days = 7) {
  if (!p.expiry_date) return false;
  const d = new Date(p.expiry_date + 'T00:00:00');
  return (d - new Date()) / 86400000 <= days;
}
