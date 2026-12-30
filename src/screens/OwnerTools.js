import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Pressable, ActivityIndicator, Linking, Platform, Image } from 'react-native';
import { C, F, T, Screen, BackButton, Button, Notice, Field, Svg, Path, useClear } from '../ui';
import { Empty } from '../Empty';
import { supabase, niceError } from '../supabase';
import { useShop, money, num, count, isWeight, fmtQty } from '../store';
import { BarcodeScanner } from '../Scanner';
import { waNumber } from './Debts';
import { code128Svg } from '../barcode';
import { TextInput } from '../Input';
import { has, latin, best } from '../text';
import { useKept } from '../kept';

const I = ({ d, size = 20, color = C.ink, w = 2 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round"><Path d={d} /></Svg>
);
export const ICONS = {
  count: 'M9 4h6v3H9zM6 6h12v15H6zM9 12l2 2 4-4',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  truck: 'M3 6h11v10H3zM14 10h4l3 3v3h-7M7 19a2 2 0 100-4 2 2 0 000 4zM17 19a2 2 0 100-4 2 2 0 000 4z',
  back: 'M9 14l-5-5 5-5M4 9h11a5 5 0 010 10h-3',
  tag: 'M3 12V4h8l10 10-8 8zM7.5 8.5h.01',
  pct: 'M19 5L5 19M7 9a2 2 0 100-4 2 2 0 000 4zM17 19a2 2 0 100-4 2 2 0 000 4z',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  pie: 'M12 3v9h9A9 9 0 1112 3zM15 3.5A9 9 0 0120.5 9H15z',
  slow: 'M12 7v5l3 2M12 21a9 9 0 100-18 9 9 0 000 18z',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.5 2.9 1-6.1-4.4-4.3 6.1-.9z',
  money: 'M12 3v18M17 7H9.5a3 3 0 000 6h5a3 3 0 010 6H6',
  users: 'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21a7 7 0 0114 0M17 11a3 3 0 100-6M22 21a6 6 0 00-5-6',
  log: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  down: 'M12 4v12M7 11l5 5 5-5M4 20h16',
  gear: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19 12a7 7 0 00-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 00-2-1.2L14 3h-4l-.5 2.6a7 7 0 00-2 1.2l-2.4-1-2 3.4 2 1.6a7 7 0 000 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 002 1.2L10 21h4l.5-2.6a7 7 0 002-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z',
  scan: 'M4 7V5a1 1 0 011-1h2M17 4h2a1 1 0 011 1v2M20 17v2a1 1 0 01-1 1h-2M7 20H5a1 1 0 01-1-1v-2M7 12h10',
  receive: 'M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8',
};
const Box = ({ children, style }) => <View style={[{ backgroundColor: '#fff', borderRadius: 22, borderWidth: 1, borderColor: C.lineSoft, padding: 16, gap: 12 }, style]}>{children}</View>;
const H = ({ children }) => <T weight="semibold" style={{ fontSize: 16 }}>{children}</T>;
const Muted = ({ children, style }) => <T style={[{ fontSize: 12, color: C.muted }, style]}>{children}</T>;
export function Head({ title, sub, close, right }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <BackButton onPress={close} />
      <View style={{ flex: 1 }}>
        <T weight="bold" style={{ fontSize: 21 }} accessibilityRole="header">{title}</T>
        {sub ? <T style={{ fontSize: 13, color: C.muted }}>{sub}</T> : null}
      </View>
      {right || null}
    </View>
  );
}
export function Seg({ items, value, onChange }) {
  return (
    <View style={{ flexDirection: 'row', backgroundColor: '#E7EBF3', borderRadius: 16, padding: 4 }}>
      {items.map(([id, label]) => {
        const on = id === value;
        return (
          <Pressable key={id} onPress={() => onChange(id)} accessibilityRole="tab" accessibilityState={{ selected: on }}
            style={{ flex: 1, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? '#fff' : 'transparent' }}>
            <T weight={on ? 'semibold' : 'regular'} style={{ fontSize: 14, color: on ? C.ink : C.muted, textAlign: 'center' }}>{label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}
function Pills({ items, value, onChange }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {items.map(([id, label]) => {
        const on = id === value;
        return (
          <Pressable key={id} onPress={() => onChange(id)} accessibilityRole="radio" accessibilityState={{ checked: on }}
            style={{ height: 42, paddingHorizontal: 14, borderRadius: 13, borderWidth: 1, borderColor: on ? C.brand : C.lineSoft, backgroundColor: on ? C.brand : '#fff', justifyContent: 'center' }}>
            <T weight="medium" style={{ fontSize: 14, color: on ? '#fff' : C.ink }}>{label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

// بحث عن صنف بالاسم أو الباركود (مع كاميرا)
// كل مقاس ولون سطر لحاله، والأصناف العادية زي ما هي
export function flatStock(products) {
  return products.flatMap((p) => (p.has_variants
    ? (p.variants || []).map((v) => ({ id: v.id, name: `${p.name} - ${v.name}`, barcode: v.barcode, qty: v.qty, buy_price: p.buy_price, sell_price: v.price != null ? v.price : p.sell_price, category_id: p.category_id, sell_by: 'piece', model_no: p.model_no }))
    : [p]));
}
function ProductFind({ onPick, placeholder = 'امسح أو اكتب اسم الصنف', filter }) {
  const { products, cur } = useShop();
  const [q, setQ] = useState('');
  const [scan, setScan] = useState(false);
  const flat = useMemo(() => flatStock(products), [products]);
  const all = filter ? flat.filter(filter) : flat;
  const s = latin(q).trim();
  const hits = s ? best(all.filter((p) => s.split(/\s+/).every((w) => has(p.name, w)) || (p.barcode || '') === s || (p.pack_barcode || '') === s || (p.model_no || '') === s), s).slice(0, 24) : [];
  const pick = (p) => { setQ(''); onPick(p); };
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput value={q} onChangeText={(t) => { const h = all.find((p) => t.trim().length >= 6 && ((p.barcode || '') === t.trim() || (p.pack_barcode || '') === t.trim())); if (h) pick(h); else setQ(t); }}
          placeholder={placeholder} placeholderTextColor="#94A3B8" accessibilityLabel={placeholder}
          style={{ flex: 1, height: 50, borderRadius: 14, borderWidth: 1, borderColor: C.line, paddingHorizontal: 14, fontFamily: F.regular, fontSize: 15, color: C.ink, textAlign: 'right', outlineStyle: 'none' }} />
        <Pressable onPress={() => setScan(true)} accessibilityRole="button" accessibilityLabel="امسح بالكاميرا" style={{ width: 50, height: 50, borderRadius: 14, backgroundColor: C.accentSoft, alignItems: 'center', justifyContent: 'center' }}><I d={ICONS.scan} color={C.accent} /></Pressable>
      </View>
      {hits.map((p) => (
        <Pressable key={p.id} onPress={() => pick(p)} accessibilityRole="button" style={{ flexDirection: 'row', gap: 10, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: '#EEF1F6' }}>
          <T style={{ flex: 1, fontSize: 14 }}>{p.name}</T>
          <T style={{ fontSize: 13, color: C.muted }}>بالتطبيق {fmtQty(p, p.qty)}</T>
        </Pressable>
      ))}
      {s && !hits.length ? <Muted>ما في صنف بهالاسم</Muted> : null}
      {scan ? <BarcodeScanner title="امسح الصنف" onCode={(c) => { setScan(false); const h = all.find((p) => p.barcode === c || p.pack_barcode === c); if (h) pick(h); else setQ(c); }} onClose={() => setScan(false)} /> : null}
    </View>
  );
}

// ───────────────────────── قائمة المزيد
export function More({ open, clothes }) {
  const { can, isOwner } = useShop();
  const SOON = [];
  const tile = (key, label, d, fg, bg, show = true) => (show && !SOON.includes(key) ? (
    <Pressable key={key} onPress={() => open(key)} accessibilityRole="button"
      style={{ flexBasis: '29%', flexGrow: 1, maxWidth: '32.2%', backgroundColor: '#fff', borderWidth: 1, borderColor: C.lineSoft, borderRadius: 18, paddingVertical: 14, paddingHorizontal: 6, alignItems: 'center', gap: 8 }}>
      <View style={{ width: 42, height: 42, borderRadius: 13, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}><I d={d} color={fg} /></View>
      <T weight="medium" style={{ fontSize: 13, textAlign: 'center' }}>{label}</T>
    </Pressable>
  ) : null);
  const sec = (t) => <T weight="semibold" style={{ fontSize: 14, marginTop: 4 }}>{t}</T>;
  const grid = (...k) => { const x = k.filter(Boolean); return x.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{x}</View> : null; };
  const stock = can('stock'); const rep = can('reports');
  const g0 = clothes ? grid(tile('exchange', 'تبديل ومرتجع', 'M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7', C.accent, C.accentSoft), tile('reserve', 'الحجوزات', 'M6 3h12v18l-6-4-6 4z', '#B45309', '#FFF4E5'),
    tile('markdown', 'تنزيلات الموسم', ICONS.pct, C.red, C.redSoft, stock), tile('tags', 'التيكيتات', ICONS.tag, '#7C3AED', '#F5F3FF', stock), tile('clnumbers', 'أرقام الملابس', ICONS.chart, C.accent, C.accentSoft, rep),
    tile('arrivals', 'وصل جديد', ICONS.star, C.green, C.greenSoft, isOwner || stock)) : null;
  const g1 = grid(tile('stocktake', 'الجرد', ICONS.count, C.accent, C.accentSoft, stock), tile('damage', 'التالف', ICONS.trash, C.red, C.redSoft, stock), tile('reorder', 'طلبية للمورد', ICONS.truck, '#B45309', '#FFF4E5', stock),
    tile('sreturn', 'ترجيع للمورد', ICONS.back, '#475569', '#EEF1F6', stock), tile('prices', 'الأسعار والملصقات', ICONS.tag, '#7C3AED', '#F5F3FF', isOwner && !clothes), tile('offers', 'العروض', ICONS.pct, C.green, C.greenSoft, stock || isOwner));
  const g2 = grid(tile('closeday', 'تسكير اليوم', 'M3 7h18v12H3zM3 11h18M8 15h3', C.accent, C.accentSoft), tile('reports', 'التقارير', ICONS.chart, C.accent, C.accentSoft, rep), tile('catprofit', 'ربح الأقسام', ICONS.pie, C.green, C.greenSoft, rep), tile('slow', 'الأصناف الراكدة', ICONS.slow, '#B45309', '#FFF4E5', rep));
  const g3 = grid(tile('loyalty', 'نقاط الزباين', ICONS.star, '#A16207', '#FFF8DB', isOwner), tile('expenses', 'المصاريف', ICONS.money, '#B45309', '#FFF4E5', can('expense') || rep),
    tile('activity', 'سجل العمليات', ICONS.log, '#475569', '#EEF1F6', isOwner), tile('export', 'تصدير ونسخة', ICONS.down, C.green, C.greenSoft, isOwner), tile('settings', 'الإعدادات', ICONS.gear, '#475569', '#EEF1F6'));
  return (
    <Screen bg={C.page}>
      <T weight="bold" style={{ fontSize: 22 }} accessibilityRole="header">المزيد</T>
      {g0 ? <>{sec('الملابس')}{g0}</> : null}
      {g1 ? <>{sec('البضاعة')}{g1}</> : null}
      {g2 ? <>{sec('الأرقام')}{g2}</> : null}
      {sec('الزباين والمحل')}{g3}
    </Screen>
  );
}

// ───────────────────────── الجرد
const NO_COUNTS = {};
export function Stocktake({ close }) {
  const { shop, products: rawProducts, categories, cur, refresh } = useShop();
  const products = useMemo(() => flatStock(rawProducts), [rawProducts]);
  const [scope, setScope] = useState(categories.length ? 'cat' : 'all');
  useEffect(() => { refresh(); }, []);
  const [cat, setCat] = useState(categories[0] ? categories[0].id : null);
  const [counts, setCounts] = useKept(`count:${shop.id}`, NO_COUNTS, 3 * 86400000); // id -> { n: العدد, base: كم كان بالتطبيق وقت العدّ }
  const [cur1, setCur1] = useState(null);
  const [val, setVal] = useState('');
  const [wipe, setWipe] = useState(false);
  const [sure, setSure] = useState(false);
  useEffect(() => { setSure(false); }, [counts]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(null);
  const pool = products.filter((p) => (scope === 'all' || !cat || p.category_id === cat));
  const byId = Object.fromEntries(products.map((p) => [p.id, p]));
  const rows = Object.keys(counts).filter((id) => byId[id]).map((id) => {
    const p = byId[id]; const c = counts[id]; const real = num(c.n);
    // الفرق بينحسب على كمية وقت العدّ، فاللي بينباع بعدها ما بيخرّب الجرد
    const d = Math.round((real - Number(c.base)) * 1000) / 1000;
    return { p, real, base: c.base, now: Math.max(0, Math.round((Number(p.qty) + d) * 1000) / 1000), d, v: Math.round(d * Number(p.buy_price) * 100) / 100 };
  });
  const minus = rows.filter((r) => r.v < 0).reduce((a, r) => a - r.v, 0);
  const plus = rows.filter((r) => r.v > 0).reduce((a, r) => a + r.v, 0);
  const add = () => { if (cur1 && val.trim() !== '') { setCounts((c) => ({ ...c, [cur1.id]: { n: val, base: Number(cur1.qty) } })); setCur1(null); setVal(''); } };
  async function apply() {
    setErr('');
    if (!rows.length) return setErr('عدّ صنف واحد على الأقل');
    if (!sure) return setSure(true);
    setBusy(true);
    const { data, error } = await supabase.rpc('apply_stocktake', { p_shop: shop.id, p_items: rows.map((r) => ({ product_id: r.p.id, counted: r.now })) });
    setBusy(false);
    if (error) return setErr(niceError(error));
    setCounts({}); setDone(data); refresh();
  }
  if (done) {
    return (
      <Screen bg={C.page}>
        <Head title="الجرد" close={close} />
        <Box style={{ alignItems: 'center' }}>
          <T weight="bold" style={{ fontSize: 22 }}>اعتمدت الجرد ✓</T>
          <T style={{ fontSize: 14, color: C.muted }}>{count(done.counted, 'صنف واحد', 'صنفين', 'أصناف', 'صنف')} · الكميات تصلّحت حسب عدّك</T>
          <View style={{ flexDirection: 'row', gap: 20 }}>
            <T weight="semibold" style={{ color: C.red }}>ناقص {money(done.minus, cur)}</T>
            <T weight="semibold" style={{ color: C.green }}>زايد {money(done.plus, cur)}</T>
          </View>
        </Box>
        <Button title="تمام" onPress={close} />
      </Screen>
    );
  }
  const counted = pool.filter((p) => counts[p.id] != null).length;
  return (
    <Screen bg={C.page}>
      <Head title="الجرد" sub={new Date().toLocaleDateString('ar-JO-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' })} close={close} />
      <Box>
        <Pills items={[['cat', 'قسم واحد'], ['all', 'كل المحل']]} value={scope} onChange={setScope} />
        {scope === 'cat' && categories.length ? <Pills items={categories.map((c) => [c.id, c.name])} value={cat} onChange={setCat} /> : null}
        <Muted>عدّيت {counted} صنف من {pool.length}{scope === 'cat' ? ' بهالقسم' : ''}</Muted>
        <View style={{ height: 8, borderRadius: 99, backgroundColor: '#E7EBF3', overflow: 'hidden' }}>
          <View style={{ width: `${pool.length ? Math.round((counted / pool.length) * 100) : 0}%`, height: '100%', backgroundColor: C.brand }} />
        </View>
      </Box>
      <Box>
        <H>امسح الصنف واكتب كم فعلاً على الرف</H>
        {cur1 ? (
          <View style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <View style={{ flex: 1, backgroundColor: C.page, borderRadius: 14, padding: 12 }}>
                <T weight="semibold" style={{ fontSize: 15 }}>{cur1.name}</T>
                <Muted>بالتطبيق: {fmtQty(cur1, cur1.qty)}{isWeight(cur1) ? '' : (shop.shop_type === 'clothes' ? '' : ' · عدّ بالحبة')}</Muted>
              </View>
              <TextInput value={val} onChangeText={setVal} onSubmitEditing={add} autoFocus keyboardType="decimal-pad" accessibilityLabel="العدد الفعلي"
                style={{ width: 96, height: 62, borderRadius: 14, borderWidth: 2, borderColor: C.accent, textAlign: 'center', fontFamily: F.bold, fontSize: 22, color: C.ink, outlineStyle: 'none' }} />
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}><Button title="سجّل وكمّل" onPress={add} disabled={val.trim() === ''} /></View>
              <View style={{ width: 100 }}><Button title="إلغي" kind="secondary" onPress={() => { setCur1(null); setVal(''); }} /></View>
            </View>
          </View>
        ) : <ProductFind onPick={(p) => { setCur1(p); setVal(counts[p.id] ? counts[p.id].n : ''); }} filter={(p) => (scope === 'all' || !cat || p.category_id === cat)} />}
      </Box>
      {rows.length ? (
        <Box style={{ gap: 0 }}>
          <H>الفروقات لهلأ</H>
          {rows.map((r) => (
            <Pressable key={r.p.id} onPress={() => { setCur1(r.p); setVal(counts[r.p.id].n); }} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: '#EEF1F6' }}>
              <View style={{ flex: 1 }}>
                <T weight="medium" style={{ fontSize: 14 }}>{r.p.name}</T>
                <Muted>بالتطبيق {fmtQty(r.p, r.base)} · عدّيت {r.real}</Muted>
                {Number(r.p.qty) !== Number(r.base) ? <Muted style={{ color: '#B45309' }}>{Number(r.p.qty) < Number(r.base) ? 'انباع منه بعد ما عدّيت' : 'انضاف عليه بعد ما عدّيت'}، فبتصير الكمية {fmtQty(r.p, r.now)}</Muted> : null}
              </View>
              <T weight="semibold" style={{ fontSize: 13, color: r.d === 0 ? C.green : r.d < 0 ? C.red : C.green }}>{r.d === 0 ? 'مزبوط' : `${r.d > 0 ? '+' : '−'} ${Math.abs(r.d)} · ${money(Math.abs(r.v), cur)}`}</T>
            </Pressable>
          ))}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingTop: 12 }}>
            <T weight="bold" style={{ color: C.red }}>ناقص {money(minus, cur)}</T>
            <T weight="bold" style={{ color: C.green }}>زايد {money(plus, cur)}</T>
          </View>
        </Box>
      ) : null}
      <Notice text={err} />
      <Button title={sure ? 'متأكد؟ اكبس كمان مرة وبتتصلّح الكميات' : 'اعتمد الجرد وصحّح الكميات'} onPress={apply} loading={busy} disabled={!rows.length} />
      <Muted style={{ textAlign: 'center' }}>الأرقام بالتطبيق بتصير زي اللي عدّيته، والفرق بينحفظ</Muted>
      {rows.length ? <Pressable onPress={() => (wipe ? (setCounts({}), setWipe(false)) : setWipe(true))} accessibilityRole="button" style={{ padding: 10 }}><T style={{ textAlign: 'center', color: C.red, fontSize: 13 }}>{wipe ? 'متأكد؟ اكبس كمان مرة لتمسح العدّ' : 'ابدأ العدّ من جديد'}</T></Pressable> : null}
    </Screen>
  );
}

// ───────────────────────── التالف
export function Damaged({ close }) {
  const { shop, cur, refresh, products } = useShop();
  const clothes = shop.shop_type === 'clothes';
  const [p, setP] = useState(null);
  const [q, setQ] = useState('1');
  const [why, setWhy] = useState(clothes ? 'فيها عيب' : 'انتهت صلاحيته');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [list, setList] = useState(null);
  const load = useCallback(async () => {
    const { data } = await supabase.from('stock_moves').select('*, shop_members(name)').eq('shop_id', shop.id).eq('kind', 'damage').order('created_at', { ascending: false }).limit(30);
    setList(data || []);
  }, [shop.id]);
  useEffect(() => { load(); }, [load]);
  // كمية أكبر من الموجود: غالباً غلطة كتابة، فبنسأل قبل
  const over = !!p && num(q) > Number(p.qty);
  const [sure, setSure] = useState(false);
  useEffect(() => { setSure(false); setErr(''); }, [p, q]);
  const month = (list || []).filter((x) => new Date(x.created_at).getMonth() === new Date().getMonth());
  const monthLoss = month.reduce((a, x) => a - Number(x.value), 0);
  async function save() {
    setErr('');
    if (!p) return setErr('اختار الصنف');
    if (!(num(q) > 0)) return setErr('اكتب الكمية');
    if (over && !sure) return setSure(true);
    setBusy(true);
    const { error } = await supabase.rpc('record_damage', { p_shop: shop.id, p_product: p.id, p_qty: num(q), p_reason: why });
    setBusy(false);
    if (error) return setErr(niceError(error));
    setP(null); setQ('1'); load(); refresh();
  }
  return (
    <Screen bg={C.page}>
      <Head title="التالف" close={close} />
      <Box>
        <H>سجّل صنف تالف</H>
        {p ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: C.page, borderRadius: 14, padding: 12, gap: 10 }}>
            <View style={{ flex: 1 }}><T weight="semibold">{p.name}</T><Muted>ضايل {fmtQty(p, p.qty)}</Muted></View>
            <Pressable onPress={() => setP(null)} accessibilityRole="button" style={{ minHeight: 44, paddingHorizontal: 10, marginVertical: -10, justifyContent: 'center' }}><T style={{ color: C.accent, fontSize: 13 }}>غيّر</T></Pressable>
          </View>
        ) : <ProductFind onPick={setP} />}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}><Field label={p && isWeight(p) ? 'كم كيلو؟' : clothes ? 'كم قطعة؟' : 'كم حبة؟'} value={q} onChangeText={setQ} ltr keyboardType="decimal-pad" /></View>
          <View style={{ flex: 1, gap: 6 }}>
            <T weight="medium" style={{ fontSize: 13 }}>خسارتك</T>
            <View style={{ height: 52, borderRadius: 14, backgroundColor: C.page, justifyContent: 'center', paddingHorizontal: 14 }}><T weight="semibold">{money(p ? num(q) * Number(p.buy_price) : 0, cur)}</T></View>
          </View>
        </View>
        <T weight="medium" style={{ fontSize: 13 }}>ليش؟</T>
        <Pills items={clothes ? ['فيها عيب', 'انشقت أو انجرحت', 'توسخت', 'ضايعة'].map((x) => [x, x]) : [['انتهت صلاحيته', 'انتهت صلاحيته'], ['انكسر أو انفتح', 'انكسر أو انفتح'], ['خرب', 'خرب'], ['ضايع', 'ضايع']]} value={why} onChange={setWhy} />
        {over ? <T style={{ fontSize: 13, color: '#B45309', lineHeight: 20 }}>الموجود عندك {Number(p.qty) > 0 ? fmtQty(p, p.qty) : 'صفر'} بس، وإنت كاتب {fmtQty(p, num(q))}. تأكد من العدد.</T> : null}
        <Notice text={err} />
        <Pressable onPress={save} disabled={busy} accessibilityRole="button" style={{ height: 56, borderRadius: 18, backgroundColor: C.red, alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.6 : 1 }}>
          {busy ? <ActivityIndicator color="#fff" /> : <T weight="bold" style={{ color: '#fff', fontSize: 16 }}>{sure ? 'متأكد؟ اكبس كمان مرة' : 'شيله من البضاعة'}</T>}
        </Pressable>
      </Box>
      <Box style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <View><Muted>خسارة التالف هالشهر</Muted><T weight="bold" style={{ fontSize: 22, color: C.red }}>{money(monthLoss, cur)}</T></View>
      </Box>
      <Box style={{ gap: 0 }}>
        <H>آخر التالف</H>
        {!list ? <ActivityIndicator color={C.accent} /> : list.length === 0 ? <Empty art="box" text="ما في إشي تالف، بضاعتك سليمة" /> : list.map((x) => (
          <View key={x.id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#EEF1F6' }}>
            <View style={{ flex: 1 }}>
              <T weight="medium" style={{ fontSize: 14 }}>{x.name} × {Math.abs(Number(x.qty_change))}{(products.find((p) => p.id === x.product_id) || {}).sell_by === 'weight' ? ' كغ' : ''}</T>
              <Muted>{x.reason || ''} · {new Date(x.created_at).toLocaleDateString('ar-JO-u-nu-latn', { day: 'numeric', month: 'short' })}{x.shop_members ? ` · ${x.shop_members.name}` : ''}</Muted>
            </View>
            <T weight="bold" style={{ color: C.red }}>{money(-Number(x.value), cur)}</T>
          </View>
        ))}
      </Box>
    </Screen>
  );
}

// ───────────────────────── طلبية للمورد
export function Reorder({ close }) {
  const { shop, cur } = useShop();
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  const [sup, setSup] = useState(null);
  const [pick, setPick] = useState({}); // product_id -> { on, packs }
  useEffect(() => {
    (async () => {
      const { data, error } = await supabase.rpc('reorder_suggest', { p_shop: shop.id, p_days: 14 });
      if (error) return setErr(niceError(error));
      const need = (data || []).map((r) => {
        const perWeek = Number(r.sold) / 2;
        const low = Number(r.qty) <= Number(r.alert_qty);
        const target = low ? Math.max(perWeek * 2, Number(r.alert_qty) * 2) : perWeek * 2; // عنده فوق الحد: بس اللي بيكفي أسبوعين بيع
        const want = Math.max(0, target - Number(r.qty));
        const pack = Number(r.pack_size) > 1 ? Number(r.pack_size) : 0;
        const units = pack ? Math.ceil(want / pack) : Math.ceil(want);
        return { ...r, perWeek, units, pack };
      }).filter((r) => r.units > 0);
      setRows(need);
      const sups = [...new Set(need.map((r) => r.supplier_id || ''))];
      setSup(sups[0] != null ? sups[0] : '');
      setPick(Object.fromEntries(need.map((r) => [r.product_id, { on: true, n: String(r.units) }])));
    })();
  }, [shop.id]);
  const groups = useMemo(() => {
    const g = {};
    for (const r of rows || []) { const k = r.supplier_id || ''; (g[k] = g[k] || { id: k, name: r.supplier_name || 'بدون مورد', phone: r.supplier_phone, items: [] }).items.push(r); }
    return Object.values(g);
  }, [rows]);
  const g = groups.find((x) => x.id === sup) || groups[0];
  const chosen = g ? g.items.filter((r) => pick[r.product_id] && pick[r.product_id].on && num(pick[r.product_id].n) > 0) : [];
  const cost = (r) => num(pick[r.product_id].n) * (r.pack ? r.pack : 1) * Number(r.buy_price);
  const total = chosen.reduce((a, r) => a + cost(r), 0);
  // بدون الرقم: الرقم مكتوب قبلها
  const word = (n, one, few) => (n >= 2 && n <= 10 ? few : one);
  const unit = (r, n) => (r.pack ? word(n, 'كرتونة', 'كراتين') : isWeight(r) ? 'كيلو' : shop.shop_type === 'clothes' ? word(n, 'قطعة', 'قطع') : word(n, 'حبة', 'حبات'));
  const send = () => {
    const txt = `مرحبا${g && g.id ? ' ' + g.name : ''}، بدنا طلبية لـ ${shop.name}:\n` + chosen.map((r) => `- ${r.name}: ${num(pick[r.product_id].n)} ${unit(r, num(pick[r.product_id].n))}`).join('\n') + '\nيعطيك العافية';
    const ph = g && g.phone ? waNumber(g.phone) : '';
    Linking.openURL(`https://wa.me/${ph}?text=${encodeURIComponent(txt)}`);
  };
  return (
    <Screen bg={C.page}>
      <Head title="طلبية للمورد" close={close} />
      {err ? <Notice text={err} /> : !rows ? <ActivityIndicator color={C.accent} /> : rows.length === 0 ? (
        <Box><T style={{ textAlign: 'center', color: C.muted }}>ما في إشي لازمك هلأ. البضاعة بتكفيك أسبوعين حسب بيعك.</T></Box>
      ) : (
        <>
          <Box>
            {groups.length > 1 ? <Pills items={groups.map((x) => [x.id, x.name])} value={g.id} onChange={setSup} /> : <T weight="semibold" style={{ fontSize: 15 }}>{g.name}</T>}
            <Muted style={{ fontSize: 13 }}>اقترحنالك الكميات حسب بيعك بأسبوعين وحد التنبيه لكل صنف. بتقدر تغيّرها.</Muted>
          </Box>
          <Box style={{ gap: 0 }}>
            <H>{g.id ? 'لازمك منه' : 'لازمك'}</H>
            {g.items.map((r) => {
              const st = pick[r.product_id] || { on: false, n: '0' };
              return (
                <View key={r.product_id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: '#EEF1F6' }}>
                  <Pressable onPress={() => setPick((x) => ({ ...x, [r.product_id]: { ...st, on: !st.on } }))} accessibilityRole="checkbox" accessibilityState={{ checked: st.on }} accessibilityLabel={r.name}
                    style={{ width: 26, height: 26, borderRadius: 8, borderWidth: st.on ? 0 : 1.5, borderColor: C.line, backgroundColor: st.on ? C.brand : '#fff', alignItems: 'center', justifyContent: 'center' }}>
                    {st.on ? <I d="M5 12l5 5 9-10" size={14} color="#fff" w={3} /> : null}
                  </Pressable>
                  <View style={{ flex: 1 }}>
                    <T weight="medium" style={{ fontSize: 14 }}>{r.name}</T>
                    <Muted>ضايل {fmtQty(r, r.qty)}{r.perWeek > 0 ? ` · بينباع ${Math.round(r.perWeek * 10) / 10} بالأسبوع` : Number(r.qty) <= 0 ? ' · خلص' : ' · قرّب يخلص'}</Muted>
                  </View>
                  <TextInput value={st.n} onChangeText={(t) => setPick((x) => ({ ...x, [r.product_id]: { ...st, n: t } }))} keyboardType="decimal-pad" accessibilityLabel={`كمية ${r.name}`}
                    style={{ width: 54, height: 40, borderRadius: 11, borderWidth: 1, borderColor: C.line, textAlign: 'center', fontFamily: F.semibold, fontSize: 15, color: C.ink, outlineStyle: 'none' }} />
                  <T style={{ fontSize: 12, color: C.muted, width: 52 }}>{unit(r, num(st.n))}</T>
                </View>
              );
            })}
          </Box>
          <Box style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <H>المجموع التقريبي</H><T weight="bold" style={{ fontSize: 22 }}>{money(total, cur)}</T>
          </Box>
          <Pressable onPress={send} disabled={!chosen.length} accessibilityRole="button" style={{ height: 58, borderRadius: 18, backgroundColor: C.green, alignItems: 'center', justifyContent: 'center', opacity: chosen.length ? 1 : 0.5 }}>
            <T weight="bold" style={{ color: '#fff', fontSize: 16 }}>ابعت الطلبية للمورد واتساب</T>
          </Pressable>
          <Muted style={{ textAlign: 'center' }}>لما توصلك البضاعة سجّلها من «استلام بضاعة»</Muted>
        </>
      )}
    </Screen>
  );
}

// ───────────────────────── ترجيع للمورد
export function SupplierReturn({ close }) {
  const { shop, cur, refresh } = useShop();
  const [sups, setSups] = useState(null);
  const [sup, setSup] = useState(null);
  const [items, setItems] = useState([]); // { p, q, cost }
  const clothes = shop.shop_type === 'clothes';
  const [why, setWhy] = useState(clothes ? 'فيها عيب' : 'قرّب ينتهي');
  const [refund, setRefund] = useState('debt');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [done, setDone] = useState(null);
  useEffect(() => { supabase.from('supplier_balances').select('*').eq('shop_id', shop.id).eq('active', true).order('name').then(({ data }) => setSups(data || [])); }, [shop.id]);
  const s = (sups || []).find((x) => x.supplier_id === sup);
  const total = items.reduce((a, it) => a + num(it.q) * num(it.cost), 0);
  const [sure, setSure] = useState(false);
  useEffect(() => { setSure(false); setErr(''); }, [items, sup]);
  async function save() {
    setErr('');
    if (!sup) return setErr('اختار المورد');
    if (!items.length) return setErr('اختار شو بدك ترجّع');
    if (items.some((it) => !(num(it.q) > 0))) return setErr('اكتب كمية كل صنف');
    if (items.some((it) => num(it.q) > Number(it.p.qty)) && !sure) return setSure(true);
    setBusy(true);
    const { data, error } = await supabase.rpc('return_to_supplier', { p_shop: shop.id, p_supplier: sup, p_items: items.map((it) => ({ product_id: it.p.id, qty: num(it.q), cost: num(it.cost) })), p_reason: why, p_refund: refund });
    setBusy(false);
    if (error) return setErr(niceError(error));
    setDone(data); refresh();
  }
  if (done != null) {
    return (
      <Screen bg={C.page}>
        <Head title="ترجيع للمورد" close={close} />
        <Box style={{ alignItems: 'center' }}>
          <T weight="bold" style={{ fontSize: 22 }}>رجّعت البضاعة ✓</T>
          <T style={{ color: C.muted }}>{money(done, cur)} {refund === 'debt' ? `انخصمت من دينك لـ${s ? s.name : 'المورد'}` : refund === 'cash' ? 'رجعولك كاش، وانضافوا على الدرج' : 'رجعولك تحويل'}</T>
        </Box>
        <Button title="تمام" onPress={close} />
      </Screen>
    );
  }
  return (
    <Screen bg={C.page}>
      <Head title="ترجيع للمورد" close={close} />
      <Box>
        <T weight="medium" style={{ fontSize: 13 }}>لمين بترجّع؟</T>
        {!sups ? <ActivityIndicator color={C.accent} /> : sups.length === 0 ? <Muted>ما في موردين. ضيفهم من الديون ← الموردين.</Muted> : <Pills items={sups.map((x) => [x.supplier_id, x.name])} value={sup} onChange={setSup} />}
        {s ? <T style={{ fontSize: 13, color: Number(s.balance) > 0 ? C.red : C.muted }}>عليك إله هلأ {money(s.balance, cur)}</T> : null}
      </Box>
      <Box>
        <H>شو بترجّع؟</H>
        {items.map((it, i) => (
          <View key={it.p.id} style={{ backgroundColor: C.page, borderRadius: 16, padding: 12, gap: 8 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <View style={{ flex: 1 }}>
                <T weight="semibold">{it.p.name}</T>
                <Muted style={num(it.q) > Number(it.p.qty) ? { color: '#B45309' } : null}>الموجود عندك {Number(it.p.qty) > 0 ? fmtQty(it.p, it.p.qty) : 'صفر'}{num(it.q) > Number(it.p.qty) ? ' بس، تأكد من العدد' : ''}</Muted>
              </View>
              <T weight="bold">{money(num(it.q) * num(it.cost), cur)}</T>
              <Pressable onPress={() => setItems((l) => l.filter((_, j) => j !== i))} accessibilityRole="button" accessibilityLabel={`شيل ${it.p.name}`} style={{ width: 44, height: 44, marginVertical: -8, alignItems: 'center', justifyContent: 'center' }}><T style={{ color: C.red, fontSize: 18 }}>×</T></Pressable>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}><Field label="كم؟" value={it.q} onChangeText={(t) => setItems((l) => l.map((x, j) => (j === i ? { ...x, q: t } : x)))} ltr keyboardType="decimal-pad" /></View>
              <View style={{ flex: 1 }}><Field label={clothes ? 'القطعة كانت عليك' : 'الحبة كانت عليك'} value={it.cost} onChangeText={(t) => setItems((l) => l.map((x, j) => (j === i ? { ...x, cost: t } : x)))} ltr keyboardType="decimal-pad" /></View>
            </View>
          </View>
        ))}
        <ProductFind onPick={(p) => setItems((l) => (l.some((x) => x.p.id === p.id) ? l : [...l, { p, q: '1', cost: String(Number(p.buy_price)) }]))} placeholder="امسح أو اكتب اسم الصنف" />
        <T weight="medium" style={{ fontSize: 13 }}>السبب</T>
        <Pills items={clothes ? ['فيها عيب', 'ما انباعت', 'غلط بالطلبية'].map((x) => [x, x]) : [['قرّب ينتهي', 'قرّب ينتهي'], ['تالف من عنده', 'تالف من عنده'], ['غلط بالطلبية', 'غلط بالطلبية']]} value={why} onChange={setWhy} />
      </Box>
      <Box>
        <H>كيف بيرجعلك حقها؟</H>
        <Pills items={[['debt', 'من الدين اللي عليك'], ['cash', 'كاش للدرج'], ['transfer', 'تحويل']]} value={refund} onChange={setRefund} />
        {refund === 'debt' && s ? <View style={{ flexDirection: 'row', justifyContent: 'space-between', backgroundColor: C.greenSoft, borderRadius: 12, padding: 12 }}><T style={{ color: '#166534' }}>دينك عنده بيصير</T><T weight="bold" style={{ color: C.green }}>{money(Number(s.balance) - total, cur)}</T></View> : null}
      </Box>
      <Notice text={err} />
      <Button title={sure ? 'متأكد من الكمية؟ اكبس كمان مرة' : 'رجّع البضاعة'} onPress={save} loading={busy} />
    </Screen>
  );
}

// ───────────────────────── الأسعار والملصقات
export function Prices({ close }) {
  const { shop, products, categories, cur, refresh } = useShop();
  const [tab, setTab] = useState('change');
  const [cat, setCat] = useState(categories[0] ? categories[0].id : '');
  const [up, setUp] = useState(true);
  const [v, setV] = useState('10');
  const [pct, setPct] = useState(true);
  const [rnd, setRnd] = useState(true);
  const [allRows, setAllRows] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  const [labels, setLabels] = useState([]); // products to print
  const [done, setDone] = useState(null); // أسعار الأصناف بعد التطبيق
  const key = `${cat}|${up}|${v}|${pct}|${rnd}`;
  const applied = done && done.key === key;
  const [sure, setSure] = useState('');
  const calc = (p) => {
    const x = pct ? Number(p.sell_price) * (1 + (up ? 1 : -1) * num(v) / 100) : Number(p.sell_price) + (up ? 1 : -1) * num(v);
    const y = Math.round(x * 10000) / 10000;
    return Math.max(0.5, !rnd ? Math.round(y * 100) / 100 : up ? Math.ceil(y * 2) / 2 : Math.floor(y * 2) / 2);
  };
  const affected = products.filter((p) => p.active !== false && (!cat || p.category_id === cat));
  async function apply() {
    setErr(''); setOk('');
    if (!(num(v) > 0)) return setErr('اكتب قديش');
    if (sure !== key) return setSure(key);
    setSure(''); setBusy(true);
    const { data, error } = await supabase.rpc('bulk_price', { p_shop: shop.id, p_category: cat || null, p_up: up, p_value: num(v), p_percent: pct, p_round: rnd });
    setBusy(false);
    if (error) return setErr(niceError(error));
    setOk(`تغيّر سعر ${count(data, 'صنف واحد', 'صنفين', 'أصناف', 'صنف')} ✓`);
    setDone({ key, rows: affected.map((p) => ({ id: p.id, name: p.name, old: Number(p.sell_price), now: calc(p) })) });
    setLabels(affected); await refresh();
  }
  function print(list) {
    const fresh = list.map((p) => products.find((x) => x.id === p.id) || p);
    const html = `<html dir="rtl"><head><meta charset="utf-8"><title>ملصقات</title><style>body{font-family:sans-serif;margin:8px}.g{display:flex;flex-wrap:wrap;gap:6px}.l{width:58mm;border:1px dashed #999;border-radius:6px;padding:6px;text-align:center;page-break-inside:avoid}.n{font-size:13px;font-weight:600}.p{font-size:28px;font-weight:800;margin:2px 0}.c{font-size:10px;color:#555;direction:ltr}svg{max-width:100%;height:34px}</style></head><body><div class="g">${fresh.map((p) => `<div class="l"><div class="n">${p.name.replace(/</g, '')}</div><div class="p">${money(p.sell_price, cur)}${isWeight(p) ? ' /كغ' : ''}</div>${p.barcode ? code128Svg(p.barcode, { height: 34, module: 1 }) + `<div class="c">${p.barcode}</div>` : ''}</div>`).join('')}</div><script>setTimeout(()=>print(),300)</script></body></html>`;
    if (Platform.OS === 'web') { const w = window.open('', '_blank'); if (w) { w.document.open(); w.document.write(html); w.document.close(); } }
  }
  return (
    <Screen bg={C.page}>
      <Head title="الأسعار والملصقات" close={close} />
      <Seg items={[['change', 'غيّر الأسعار'], ['labels', 'اطبع ملصقات']]} value={tab} onChange={setTab} />
      {tab === 'change' ? (
        <Box>
          <H>غيّر سعر قسم كامل مرة وحدة</H>
          <Pills items={[['', 'كل الأصناف'], ...categories.map((c) => [c.id, c.name])]} value={cat} onChange={setCat} />
          <Pills items={[['up', 'زيد'], ['down', 'نزّل']]} value={up ? 'up' : 'down'} onChange={(x) => setUp(x === 'up')} />
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-end' }}>
            <View style={{ flex: 1, minWidth: 80 }}><Field label="بكم؟" value={v} onChangeText={setV} ltr keyboardType="decimal-pad" /></View>
            <View style={{ flexShrink: 0 }}><Pills items={[['pct', 'نسبة %'], ['abs', 'مبلغ']]} value={pct ? 'pct' : 'abs'} onChange={(x) => setPct(x === 'pct')} /></View>
          </View>
          <View style={{ backgroundColor: C.page, borderRadius: 14, paddingHorizontal: 12 }}>
            {(applied ? done.rows : affected.map((p) => ({ id: p.id, name: p.name, old: Number(p.sell_price), now: calc(p) }))).slice(0, allRows ? 999 : 4).map((p) => (
              <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: '#EEF1F6' }}>
                <T style={{ flex: 1, fontSize: 14 }}>{p.name}</T>
                <T style={{ fontSize: 12, color: C.muted, textDecorationLine: 'line-through' }}>{money(p.old, cur)}</T>
                <T weight="bold" style={applied ? { color: C.green } : null}>{money(p.now, cur)}</T>
              </View>
            ))}
            {affected.length > 4 ? <Pressable onPress={() => setAllRows(!allRows)} accessibilityRole="button" style={{ paddingVertical: 12 }}><T weight="medium" style={{ fontSize: 13, color: C.accent }}>{allRows ? 'خبّي' : `شوف الـ${affected.length - 4} الباقيين`}</T></Pressable> : null}
          </View>
          <Pressable onPress={() => setRnd(!rnd)} accessibilityRole="checkbox" accessibilityState={{ checked: rnd }} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ width: 24, height: 24, borderRadius: 7, backgroundColor: rnd ? C.brand : '#fff', borderWidth: rnd ? 0 : 1.5, borderColor: C.line, alignItems: 'center', justifyContent: 'center' }}>{rnd ? <I d="M5 12l5 5 9-10" size={14} color="#fff" w={3} /> : null}</View>
            <T style={{ fontSize: 14 }}>دوّر السعر {up ? 'لفوق' : 'لتحت'} لأقرب نص ({up ? 'زي 8 بدل 7.7' : 'زي 7.5 بدل 7.7'}). بالأصناف الرخيصة الفرق ببين أكتر.</T>
          </Pressable>
          <Notice text={err} /><Notice kind="ok" text={ok} />
          <Button title={applied ? 'تطبّق ✓' : sure === key ? `متأكد؟ اكبس كمان مرة وبتتغيّر الأسعار` : `طبّق على ${count(affected.length, 'صنف واحد', 'صنفين', 'أصناف', 'صنف')}`} onPress={apply} loading={busy} disabled={!affected.length || applied} />
          {labels.length ? <Button title={`اطبع ملصقاتهم الجديدة (${labels.length})`} kind="secondary" onPress={() => print(labels)} /> : null}
        </Box>
      ) : (
        <Box>
          <H>اختار الأصناف واطبعلها ملصق رف</H>
          {labels.map((p) => (
            <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}>
              <T style={{ flex: 1 }}>{p.name}</T><T weight="semibold">{money(p.sell_price, cur)}</T>
              <Pressable onPress={() => setLabels((l) => l.filter((x) => x.id !== p.id))} accessibilityRole="button" accessibilityLabel={`شيل ${p.name}`}><T style={{ color: C.red, paddingHorizontal: 6 }}>×</T></Pressable>
            </View>
          ))}
          <ProductFind onPick={(p) => setLabels((l) => (l.some((x) => x.id === p.id) ? l : [...l, p]))} placeholder="ضيف صنف للطباعة" />
          {labels[0] ? (
            <View style={{ alignSelf: 'center', width: 230, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#B8C4DA', borderRadius: 12, padding: 12, alignItems: 'center', gap: 4 }}>
              <T weight="semibold">{labels[0].name}</T>
              <T weight="bold" style={{ fontSize: 28 }}>{money(labels[0].sell_price, cur)}</T>
              {labels[0].barcode ? <Image accessibilityLabel="باركود" source={{ uri: 'data:image/svg+xml;utf8,' + encodeURIComponent(code128Svg(labels[0].barcode, { height: 34, module: 1 })) }} style={{ width: 200, height: 34 }} resizeMode="contain" /> : null}
              {labels[0].barcode ? <Muted>{labels[0].barcode}</Muted> : null}
            </View>
          ) : null}
          <Button title={`اطبع (${labels.length})`} onPress={() => print(labels)} disabled={!labels.length} />
        </Box>
      )}
    </Screen>
  );
}
