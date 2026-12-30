import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { cacheGet, cacheSet, onSynced, isNetErr, markOffline, isOnline } from './offline';
import { CUR, curSym } from './currencies';
import { toNum } from './text';

const Ctx = createContext(null);
export const useShop = () => useContext(Ctx);

export const SYM = Object.fromEntries(Object.values(CUR).map((c) => [c.code, c.sym]));

export function money(n, cur = 'ILS') {
  const v = Number(n || 0);
  const s = v.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  // السالب: الإشارة لازم تضل جنب الرقم حتى بالعربي
  const sym = curSym(cur);
  // فراغ ما بينكسر: الرقم ما بينفصل عن العملة
  return v < 0 ? `${sym}\u00A0\u2066${s}\u2069` : `${sym}\u00A0${s}`;
}
// خط الرقم بيصغر لو المبلغ طويل، عشان ما ينكسر على سطرين بالمربعات الصغيرة
export const fit = (v, base = 16, room = 7) => { const n = String(v).replace(/[\u2066\u2069]/g, '').length; return n <= room ? base : Math.max(10, Math.floor((base * room * 2) / n) / 2); };
// عدّ بالعربي: صنف واحد، صنفين، 3 أصناف، 11 صنف
export function count(n, one, two, few, many) {
  n = Number(n);
  if (n === 0) return `ولا ${many}`;
  if (n === 1) return one;
  if (n === 2) return two;
  if (n >= 3 && n <= 10) return `${n} ${few}`;
  return `${n} ${many}`;
}
// ── الوحدات: بالحبة، بالكرتونة، بالوزن، بالمقاس
export const isWeight = (p) => p && p.sell_by === 'weight';
const fmtN = (n, d = 3) => Number(Number(n || 0).toFixed(d)).toString();
export function kg(q) {
  const v = Number(q || 0);
  if (v > 0 && v < 1) return `${Math.round(v * 1000)} غرام`;
  return `${fmtN(v)} كغ`;
}
// "3 كراتين و5 حبات" أو "2.5 كغ" أو "14 حبة"
export function fmtQty(p, q) {
  const v = Number(q || 0);
  if (isWeight(p)) return kg(v);
  if (p && p.pack_size && v >= Number(p.pack_size)) {
    const ps = Number(p.pack_size); const c = Math.floor(v / ps); const r = fmtN(v - c * ps);
    const cs = count(c, 'كرتونة', 'كرتونتين', 'كراتين', 'كرتونة');
    return `${fmtN(v)} (${Number(r) ? `${cs} و${count(r, 'حبة', 'حبتين', 'حبات', 'حبة')}` : cs})`;
  }
  return fmtN(v);
}
export const packPrice = (p) => (p.pack_price != null ? Number(p.pack_price) : Number(p.pack_size || 0) * Number(p.sell_price));
// الكمية الأساسية (حبات أو كيلو) لسطر بيع
export const baseQty = (p, unit, n) => (unit === 'pack' ? Number(n) * Number(p.pack_size || 1) : Number(n));

// باركود الميزان: 2 + كود الصنف + الوزن بالغرام (أو السعر) + رقم تحقق
export function parseScale(code, shop) {
  if (!shop || !shop.scale_mode || !/^2\d{12}$/.test(code)) return null;
  const n = Number(shop.scale_code_len || 5);
  const plu = String(Number(code.slice(2, 2 + n)));
  const val = Number(code.slice(2 + n, 12));
  if (!(val > 0)) return null;
  return shop.scale_mode === 'price' ? { plu, price: val / 100 } : { plu, kg: val / 1000 };
}
export const sameScaleCode = (a, b) => a != null && b != null && String(Number(a)) === String(Number(b));

export const num = toNum;

export function ShopProvider({ shop: initialShop, member, children }) {
  const [shop, setShop] = useState(initialShop);
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [accounts, setAccounts] = useState([]);
  const [offers, setOffers] = useState([]);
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
        setOffers((x) => (x.length ? x : c.offers || []));
        setLoading(false);
      }
    })();
  }, [shop && shop.id]);

  const refresh = useCallback(async () => {
    if (!shop) return;
    let p, c, a, sh, vr, of;
    if (!isOnline()) { setLoading(false); return; }
    try {
      [p, c, a, sh, vr, of] = await Promise.all([
        supabase.from('products').select('*').eq('shop_id', shop.id).eq('active', true).order('name'),
        supabase.from('categories').select('*').eq('shop_id', shop.id).order('name'),
        supabase.from('payment_accounts').select('*').eq('shop_id', shop.id).order('created_at'),
        supabase.from('shops').select('*').eq('id', shop.id).single(),
        supabase.from('product_variants').select('*').eq('shop_id', shop.id).eq('active', true).order('sort').order('created_at'),
        supabase.from('offers').select('*').eq('shop_id', shop.id).eq('active', true),
      ]);
    } catch (e) { markOffline(); setLoading(false); return; }
    if ([p, c, a].some((r) => r.error && isNetErr(r.error))) { markOffline(); setLoading(false); return; }
    if (!sh.error && sh.data) { setShop(sh.data); cacheSet('shop', sh.data); }
    // كل موديل بيحمل مقاساته معه
    if (!p.error) {
      const vars = (vr && !vr.error && vr.data) || [];
      p = { ...p, data: (p.data || []).map((x) => ({ ...x, variants: x.has_variants ? vars.filter((v) => v.product_id === x.id) : [] })) };
      setProducts(p.data);
    }
    if (!c.error) setCategories(c.data || []);
    if (!a.error) setAccounts(a.data || []);
    const offs = (of && !of.error && of.data) || [];
    setOffers(offs);
    if (!p.error && !c.error && !a.error) cacheSet('data:' + shop.id, { products: p.data || [], categories: c.data || [], accounts: a.data || [], offers: offs });
    setLoading(false);
  }, [shop && shop.id]);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => onSynced(() => refresh()), [refresh]);

  // بيعة انحفظت بدون نت: بننقص الكمية عندنا لحد ما السيرفر يرد
  const takeStock = useCallback((items) => {
    setProducts((list) => {
      const next = list.map((p) => {
        const its = items.filter((i) => i.product_id === p.id);
        if (!its.length) return p;
        let qty = Number(p.qty); let variants = p.variants;
        its.forEach((it) => {
          const b = baseQty(p, it.unit, it.qty);
          qty -= b;
          if (it.variant_id && variants) variants = variants.map((v) => (v.id === it.variant_id ? { ...v, qty: Number(v.qty) - b } : v));
        });
        return { ...p, qty, variants };
      });
      cacheGet('data:' + shop.id).then((c) => cacheSet('data:' + shop.id, { ...(c || {}), products: next }));
      return next;
    });
  }, [shop && shop.id]);

  const value = { shop, member, isOwner, can, products, categories, accounts, offers, loading, refresh, takeStock, cur: (shop && shop.currency) || 'ILS' };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function stockState(p) {
  const q = Number(p.qty || 0);
  if (q <= 0) return 'out';
  if (q <= Number(p.alert_qty || 0)) return 'low';
  return 'ok';
}
export function expiringSoon(p, days) {
  if (days == null) days = p.expiry_alert_days != null ? Number(p.expiry_alert_days) : 7;
  if (!p.expiry_date || !(Number(p.qty) > 0)) return false; // خلص؟ ما في إشي يخرب
  const d = new Date(p.expiry_date + 'T00:00:00');
  return (d - new Date()) / 86400000 <= days;
}

// العروض: نفس حساب السيرفر بالزبط، أحسن عرض واحد لكل صنف
export function liveOffers(offers) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return (offers || []).filter((o) => o.active && (!o.ends_on || new Date(o.ends_on + 'T00:00:00') >= today));
}
export function offerSavings(lines, offers) {
  const live = liveOffers(offers);
  const by = {};
  for (const l of lines) {
    if (l.custom || !l.p || l.unit === 'pack') continue;
    const k = l.p.id;
    if (!by[k]) by[k] = { p: l.p, q: 0, amt: 0, price: Number(l.price), w: isWeight(l.p) };
    by[k].q += Number(l.n); by[k].amt += Number(l.n) * Number(l.price);
    by[k].price = Math.min(by[k].price, Number(l.price)); // مقاسات بأسعار مختلفة: الأرخص هو اللي عليه الخصم
  }
  let total = 0; const per = {};
  for (const k of Object.keys(by)) {
    const { p, q, amt, price, w } = by[k];
    let best = 0; let bo = null;
    for (const o of live) {
      if (!(o.product_id === p.id || (!o.product_id && o.category_id && o.category_id === p.category_id))) continue;
      let sv = 0;
      if (o.kind === 'bundle' && !w) sv = Math.floor(q / o.qty) * ((o.qty * amt) / q - Number(o.bundle_price));
      else if (o.kind === 'second' && !w) sv = Math.floor(q / 2) * price * Number(o.percent) / 100;
      else if (o.kind === 'percent') sv = amt * Number(o.percent) / 100;
      sv = Math.round(Math.max(sv, 0) * 100) / 100;
      if (sv > best) { best = sv; bo = o; }
    }
    if (best > 0) { total += best; per[k] = { saved: best, offer: bo }; }
  }
  return { total: Math.round(total * 100) / 100, per };
}
export function offerLabel(o, cur, products) {
  if (!o) return '';
  if (o.kind === 'bundle') return `${o.qty} بـ${Number(o.bundle_price)}`;
  if (o.kind === 'second') return Number(o.percent) === 50 ? 'التانية بنص السعر' : `التانية بخصم ${Number(o.percent)}%`;
  return `خصم ${Number(o.percent)}%`;
}

// كم بيرجع للزبون: حصة اللي رجع من المدفوع، ولو رجّع الفاتورة كلها بيطلع المدفوع بالضبط (نفس حساب السيرفر)
export function returnMoney(sale, items, returnedOf, before, ret) {
  if (!items.some((it) => ret[it.id] > 0)) return 0;
  const line = (it) => Math.round((it.unit_price != null && it.unit_qty != null ? Number(it.unit_qty) * Number(it.unit_price) : Number(it.qty) * Number(it.price)) * 100 + 1e-6) / 100;
  const part = items.reduce((a, it) => a + (line(it) * (returnedOf(it.id) + (ret[it.id] || 0))) / Number(it.qty), 0);
  const ratio = Number(sale.subtotal) > 0 ? Number(sale.total) / Number(sale.subtotal) : 1;
  return Math.max(0, Math.round((part * ratio - before) * 100 + 1e-6) / 100);
}
