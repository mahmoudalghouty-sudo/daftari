import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase } from './supabase';

const Ctx = createContext(null);
export const useShop = () => useContext(Ctx);

export const SYM = { ILS: '₪', USD: '$', JOD: 'د.أ' };

export function money(n, cur = 'ILS') {
  const v = Number(n || 0);
  const s = v.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return `${SYM[cur] || '₪'} ${s}`;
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

  const refresh = useCallback(async () => {
    if (!shop) return;
    const [p, c, a, sh] = await Promise.all([
      supabase.from('products').select('*').eq('shop_id', shop.id).eq('active', true).order('name'),
      supabase.from('categories').select('*').eq('shop_id', shop.id).order('name'),
      supabase.from('payment_accounts').select('*').eq('shop_id', shop.id).order('created_at'),
      supabase.from('shops').select('*').eq('id', shop.id).single(),
    ]);
    if (!sh.error && sh.data) setShop(sh.data);
    if (!p.error) setProducts(p.data || []);
    if (!c.error) setCategories(c.data || []);
    if (!a.error) setAccounts(a.data || []);
    setLoading(false);
  }, [shop && shop.id]);

  useEffect(() => { refresh(); }, [refresh]);

  const value = { shop, member, isOwner, can, products, categories, accounts, loading, refresh, cur: (shop && shop.currency) || 'ILS' };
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
