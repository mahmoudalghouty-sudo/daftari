import React, { useEffect, useMemo, useRef, useState } from 'react';
import { anim, play, fly } from '../fx';
import { Stage } from '../stage';
import { PrintedReceipt, Opening } from '../Paper';
import { View, Pressable, Platform } from 'react-native';
import { Overlay, C, F, T, Screen, Button, Notice, Field, Svg, Path, useClear, Reveal } from '../ui';
import { supabase, niceError } from '../supabase';
import { feat } from '../features';
import { useShop, money, num, count, isWeight, kg, fmtQty, packPrice, baseQty, parseScale, sameScaleCode } from '../store';
import { SearchBox, Chips, Card, Toggle } from './Inventory';
import { CustomerPicker, bumpCustomer } from './Debts';
import { sendSale, isOnline } from '../offline';
import { shareReceipt, printReceipt } from '../receipt';
import { BarcodeScanner, ScanButton } from '../Scanner';
import { TextInput } from '../Input';
import { has, latin, best, initial } from '../text';
import { useBack } from '../back';
import { useKept } from '../kept';
import { useSplit, SplitToggle, SplitBox, isSplit, partOf, payLabel } from '../SplitPay';

const EMPTY = {};
export function Cashier({ goInventory }) {
  const { shop, member, products, categories, accounts, can, cur, refresh } = useShop();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');
  const [cart, setCart] = useKept(`cart:${shop.id}:${member ? member.id : ''}`, EMPTY); // key -> { pid, vid, unit, n }
  const [discount, setDiscount] = useState('');
  const [showDiscount, setShowDiscount] = useState(false);
  const [paying, setPaying] = useState(false);
  const [done, setDone] = useState(null);
  const [scan, setScan] = useState(false);
  const [pick, setPick] = useState(null); // صنف بدّه اختيار مقاس أو وزن
  const [notFound, setNotFound] = useState('');

  const byId = useMemo(() => Object.fromEntries(products.map((p) => [p.id, p])), [products]);
  const shown = useMemo(() => {
    const s = q.trim();
    return best(products.filter((p) => (cat === 'all' || p.category_id === cat) && (!s || has(p.name, s) || (p.barcode || '') === s || (p.pack_barcode || '') === s)), s);
  }, [products, q, cat]);

  const lines = Object.entries(cart).map(([key, l]) => {
    const p = byId[l.pid];
    if (!p) return null;
    const v = l.vid ? (p.variants || []).find((x) => x.id === l.vid) : null;
    const price = l.unit === 'pack' ? packPrice(p) : Number(p.sell_price);
    const name = p.name + (v ? ` - ${v.name}` : '') + (l.unit === 'pack' ? ` (كرتونة ${Number(p.pack_size)})` : '');
    const stock = v ? Number(v.qty) : Number(p.qty);
    return { key, ...l, p, v, price, name, stock, total: Math.round(l.n * price * 100) / 100 };
  }).filter(Boolean);
  const subtotal = lines.reduce((a, l) => a + l.total, 0);
  const disc = Math.min(num(discount), subtotal);
  const total = subtotal - disc;
  const pieces = lines.reduce((a, l) => a + (isWeight(l.p) ? 1 : l.n), 0);
  const inCart = (pid) => lines.filter((l) => l.pid === pid).reduce((a, l) => a + (isWeight(l.p) ? 1 : l.n), 0);

  // سطر بالفاتورة لكل (صنف + مقاس + وحدة)
  const addLine = (pid, vid, unit, d) => { play(d > 0 ? 'add' : 'remove', lines.length + 1); if (d > 0) fly('+1'); setCart((c) => {
    const key = `${pid}|${vid || ''}|${unit}`;
    const v = Math.max(0, Math.round(((c[key] ? c[key].n : 0) + d) * 1e6) / 1e6);
    const n = { ...c };
    if (v === 0) delete n[key]; else n[key] = { pid, vid: vid || null, unit, n: v };
    return n;
  }); };
  const setLineN = (l, v) => setCart((c) => ({ ...c, [l.key]: { ...c[l.key], n: Math.max(0, v) } }));
  const switchUnit = (l) => setCart((c) => {
    const unit = l.unit === 'pack' ? 'piece' : 'pack';
    const key = `${l.pid}|${l.vid || ''}|${unit}`;
    const n = { ...c }; delete n[l.key];
    n[key] = { pid: l.pid, vid: l.vid, unit, n: (n[key] ? n[key].n : 0) + l.n };
    return n;
  });

  // كبسة على الصنف
  function tap(p) {
    if (p.has_variants) return setPick({ p, mode: 'variant' });
    if (isWeight(p)) return setPick({ p, mode: 'weight' });
    addLine(p.id, null, 'piece', 1);
  }

  // باركود: الحبة، الكرتونة، أو مقاس معيّن
  function findCode(code) {
    const sc = parseScale(code, shop);
    if (sc) {
      const p = products.find((x) => isWeight(x) && sameScaleCode(x.scale_code, sc.plu));
      if (p) {
        const w = sc.kg != null ? sc.kg : Number(p.sell_price) > 0 ? Math.round((sc.price / Number(p.sell_price)) * 1e6) / 1e6 : 0;
        if (w > 0) return { p, unit: 'weight', w };
      }
    }
    for (const p of products) {
      if (p.barcode && p.barcode === code) return { p, unit: 'piece' };
      if (p.pack_barcode && p.pack_barcode === code) return { p, unit: 'pack' };
      const v = (p.variants || []).find((x) => x.barcode && x.barcode === code);
      if (v) return { p, v, unit: 'piece' };
    }
    return null;
  }
  function addByCode(code) {
    const hit = findCode(code);
    if (!hit) return null;
    if (hit.p.has_variants && !hit.v) { setPick({ p: hit.p, mode: 'variant' }); return hit; }
    if (hit.w) { addLine(hit.p.id, null, 'weight', hit.w); return hit; }
    if (isWeight(hit.p) && hit.unit !== 'pack') { setPick({ p: hit.p, mode: 'weight' }); return hit; }
    addLine(hit.p.id, hit.v ? hit.v.id : null, hit.unit, 1);
    return hit;
  }
  function onSearch(v) {
    setNotFound('');
    const code = latin(v).trim();
    if (code.length >= 6 && /^[0-9A-Za-z-]+$/.test(code) && addByCode(code)) { setQ(''); return; }
    setQ(v);
  }
  function onScan(code) {
    const hit = findCode(code);
    if (!hit) return { ok: false, text: parseScale(code, shop) ? `ملصق ميزان، بس ما في صنف رقمه ${parseScale(code, shop).plu}` : `ما في صنف بهاد الباركود (${code})` };
    if (hit.w) { addLine(hit.p.id, null, 'weight', hit.w); return { ok: true, text: `✓ ${hit.p.name} · ${kg(hit.w)} · ${money(Math.round(hit.w * Number(hit.p.sell_price) * 100) / 100, cur)}` }; }
    if ((hit.p.has_variants && !hit.v) || (isWeight(hit.p) && hit.unit !== 'pack')) {
      setScan(false); setPick({ p: hit.p, mode: hit.p.has_variants ? 'variant' : 'weight' });
      return { ok: true, text: hit.p.name };
    }
    addLine(hit.p.id, hit.v ? hit.v.id : null, hit.unit, 1);
    const price = hit.unit === 'pack' ? packPrice(hit.p) : hit.p.sell_price;
    return { ok: true, text: `✓ ${hit.p.name}${hit.v ? ' - ' + hit.v.name : ''}${hit.unit === 'pack' ? ' (كرتونة)' : ''} · ${money(price, cur)}` };
  }

  function reset() { setCart({}); setDiscount(''); setShowDiscount(false); setPaying(false); setDone(null); }

  const show = (k, el) => <Stage k={k} depth={k === 'sell' ? 0 : k === 'pay' ? 1 : 2}>{el}</Stage>;
  if (done) return show('done', <Done sale={done} onNew={reset} />);
  if (paying) {
    return show('pay', <Payment total={total} lines={lines} disc={disc} close={() => setPaying(false)}
      onPaid={async (sale) => { setCart({}); if (!sale.offline) refresh(); setDone(sale); }} />);
  }

  return show('sell', (
    <Screen bg={C.page}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ gap: 2 }}>
          <T weight="semibold" style={{ fontSize: 22 }} accessibilityRole="header">الكاشير</T>
          <T style={{ fontSize: 13, color: C.muted }}>فاتورة جديدة · رقم {shop.next_invoice}</T>
        </View>
        {pieces ? (
          <Pressable onPress={reset} accessibilityRole="button" style={{ height: 44, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: C.lineSoft, backgroundColor: '#fff', justifyContent: 'center' }}>
            <T style={{ fontSize: 13 }}>من جديد</T>
          </Pressable>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <View style={{ flex: 1 }}><SearchBox value={q} onChangeText={onSearch} placeholder="دوّر على صنف أو امسح الباركود…" /></View>
        <ScanButton onPress={() => setScan(true)} label="امسح الباركود بالكاميرا" />
      </View>
      {scan ? <BarcodeScanner continuous title="امسح الأصناف" onCode={onScan} onClose={() => setScan(false)} /> : null}
      {pick ? <PickSheet pick={pick} cur={cur} close={() => setPick(null)} onAdd={(vid, unit, n) => { addLine(pick.p.id, vid, unit, n); setPick(null); }} /> : null}
      {categories.length ? <Chips value={cat} onChange={setCat} items={[['all', 'الكل'], ...categories.map((c) => [c.id, c.name])]} /> : null}

      {products.length === 0 ? (
        <Card>
          <T style={{ textAlign: 'center', color: C.muted, lineHeight: 24 }}>لسا ما في بضاعة. ضيف أصنافك أول من «البضاعة».</T>
          <Button title="روح للبضاعة" kind="ghost" onPress={goInventory} />
        </Card>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {shown.map((p) => {
            const n = inCart(p.id);
            const out = Number(p.qty) <= 0;
            const tag = p.has_variants ? `${(p.variants || []).length} مقاسات` : isWeight(p) ? 'للكيلو' : '';
            return (
              <Pressable key={p.id} onPress={() => tap(p)} accessibilityRole="button" accessibilityLabel={`${p.name} ${money(p.sell_price, cur)}${tag ? ' ' + tag : ''}`}
                style={{ width: '31%', flexGrow: 1, maxWidth: '33%', backgroundColor: '#fff', borderRadius: 16, padding: 10, gap: 6, borderWidth: n ? 2 : 1, borderColor: n ? C.accent : C.lineSoft, opacity: out ? 0.55 : 1 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: C.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
                    <T weight="semibold" style={{ color: C.accent }}>{initial(p.name)}</T>
                  </View>
                  {n ? <View style={{ minWidth: 24, height: 24, borderRadius: 12, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}><T weight="semibold" style={{ color: '#fff', fontSize: 12 }}>{n}</T></View> : null}
                </View>
                <T weight="medium" style={{ fontSize: 13 }} numberOfLines={2}>{p.name}</T>
                <T weight="semibold" style={{ fontSize: 14, color: C.accent }}>{money(p.sell_price, cur)}{isWeight(p) ? <T style={{ fontSize: 11, color: C.muted }}> /كغ</T> : null}</T>
                {tag && !isWeight(p) ? <T style={{ fontSize: 11, color: C.muted }}>{tag}</T> : null}
                {out ? <T style={{ fontSize: 11, color: C.red }}>خلص</T> : null}
              </Pressable>
            );
          })}
        </View>
      )}

      {lines.length ? (
        <View style={{ backgroundColor: '#fff', borderRadius: 24, padding: 18, gap: 12 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <T weight="semibold" style={{ fontSize: 16 }}>الفاتورة</T>
            <T style={{ fontSize: 13, color: C.muted }}>{count(lines.length, 'سطر واحد', 'سطرين', 'سطور', 'سطر')}</T>
          </View>
          {lines.map((l) => {
            const w = isWeight(l.p) && l.unit !== 'pack';
            const need = baseQty(l.p, l.unit, l.n);
            return (
              <View key={l.key} style={{ gap: 6 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <T weight="medium" style={{ fontSize: 14 }}>{l.name}</T>
                    <T style={{ fontSize: 12, color: C.muted }}>{money(l.price, cur)} {w ? 'للكيلو' : l.unit === 'pack' ? 'للكرتونة' : l.v ? 'للقطعة' : 'للحبة'}{w ? ` · ${kg(l.n)}` : ''}</T>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: C.page, borderRadius: 12, padding: 3 }}>
                    <Pressable onPress={() => addLine(l.pid, l.vid, l.unit, w ? 0.25 : 1)} accessibilityLabel={`زيد ${l.name}`} style={qb}><T weight="semibold" style={{ fontSize: 18, color: C.accent }}>+</T></Pressable>
                    <TextInput value={String(l.n)} keyboardType="decimal-pad" selectTextOnFocus accessibilityLabel={`كمية ${l.name}`} onChangeText={(t) => setLineN(l, num(t))}
                      style={{ width: 52, height: 32, textAlign: 'center', fontFamily: F.semibold, fontSize: 15, color: C.ink, outlineStyle: 'none' }} />
                    <Pressable onPress={() => addLine(l.pid, l.vid, l.unit, w ? -0.25 : -1)} accessibilityLabel={`نقّص ${l.name}`} style={qb}><T weight="semibold" style={{ fontSize: 18, color: C.muted }}>−</T></Pressable>
                  </View>
                  <T weight="semibold" style={{ width: 70, textAlign: 'left' }}>{money(l.total, cur)}</T>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  {l.p.pack_size && !l.v && feat(shop).packSell ? (
                    <Pressable onPress={() => switchUnit(l)} accessibilityRole="button" accessibilityLabel={l.unit === 'pack' ? 'خليها بالحبة' : 'خليها بالكرتونة'}
                      style={{ flexDirection: 'row', borderRadius: 10, borderWidth: 1, borderColor: C.lineSoft, overflow: 'hidden' }}>
                      <T weight="medium" style={{ fontSize: 12, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: l.unit !== 'pack' ? C.brand : '#fff', color: l.unit !== 'pack' ? '#fff' : C.muted }}>حبة</T>
                      <T weight="medium" style={{ fontSize: 12, paddingHorizontal: 10, paddingVertical: 5, backgroundColor: l.unit === 'pack' ? C.brand : '#fff', color: l.unit === 'pack' ? '#fff' : C.muted }}>كرتونة {Number(l.p.pack_size)}</T>
                    </Pressable>
                  ) : null}
                  {need > l.stock ? <T style={{ fontSize: 11, color: '#B45309' }}>{l.stock > 0 ? `الموجود ${fmtQty(l.p, l.stock)} بس، تأكد من البضاعة` : 'مسجّل إنه خالص، تأكد من البضاعة'}</T> : null}
                </View>
              </View>
            );
          })}
          <View style={{ borderTopWidth: 1, borderStyle: 'dashed', borderTopColor: C.line, paddingTop: 10, gap: 6 }}>
            <Row label="المجموع" value={money(subtotal, cur)} />
            {can('discount') ? (
              showDiscount ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <T style={{ fontSize: 13, color: C.muted }}>خصم</T>
                  <TextInput value={discount} onChangeText={setDiscount} keyboardType="decimal-pad" placeholder="0" autoFocus accessibilityLabel="الخصم"
                    style={{ width: 90, height: 36, borderRadius: 10, borderWidth: 1, borderColor: C.line, textAlign: 'center', fontFamily: F.medium, color: C.ink, outlineStyle: 'none' }} />
                </View>
              ) : (
                <Pressable onPress={() => setShowDiscount(true)}><T weight="medium" style={{ fontSize: 13, color: C.accent, textAlign: 'left' }}>+ أضف خصم</T></Pressable>
              )
            ) : null}
          </View>
          <Pressable onPress={() => pieces > 0 && total >= 0 && setPaying(true)} accessibilityRole="button"
            style={{ height: 56, borderRadius: 18, backgroundColor: C.gold, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, marginTop: 4 }}>
            <T weight="semibold" style={{ fontSize: 17, color: C.brand }}>ادفع</T>
            <View testID="bill-total"><T weight="bold" style={{ fontSize: 19, color: C.brand }}>{money(total, cur)}</T></View>
          </Pressable>
        </View>
      ) : null}
    </Screen>
  ));
}

// اختيار المقاس أو الوزن
export function PickSheet({ pick, cur, close, onAdd }) {
  const { p, mode } = pick;
  const [w, setW] = useState('');
  const [amt, setAmt] = useState('');
  const price = Number(p.sell_price);
  const kgFromAmt = num(amt) > 0 && price > 0 ? Math.round((num(amt) / price) * 1e6) / 1e6 : 0;
  const weight = num(w) > 0 ? num(w) : kgFromAmt;
  return (
    <Overlay onBack={close}>
      <Pressable onPress={close} style={{ flex: 1 }} accessibilityLabel="سكّر" />
      <View style={[{ backgroundColor: '#fff', borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 20, paddingBottom: 26, gap: 14, maxWidth: 520, width: '100%', alignSelf: 'center' }, anim.slideUp]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <T weight="semibold" style={{ fontSize: 18 }}>{p.name}</T>
            <T style={{ fontSize: 13, color: C.muted }}>{mode === 'weight' ? `${money(price, cur)} للكيلو` : `${money(price, cur)} · اختار المقاس`}</T>
          </View>
          <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="سكّر" style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.page, alignItems: 'center', justifyContent: 'center' }}>
            <T style={{ fontSize: 18 }}>×</T>
          </Pressable>
        </View>
        {mode === 'variant' ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {(p.variants || []).map((v) => {
              const out = Number(v.qty) <= 0;
              return (
                <Pressable key={v.id} onPress={() => onAdd(v.id, 'piece', 1)} accessibilityRole="button" accessibilityLabel={`مقاس ${v.name}، باقي ${Number(v.qty)}`}
                  style={{ minWidth: 76, flexGrow: 1, paddingVertical: 14, borderRadius: 16, borderWidth: 1.5, borderColor: out ? C.lineSoft : C.accent, backgroundColor: out ? C.page : C.accentTint, alignItems: 'center', gap: 2, opacity: out ? 0.6 : 1 }}>
                  <T weight="bold" style={{ fontSize: 18, color: out ? C.muted : C.accent }}>{v.name}</T>
                  <T style={{ fontSize: 11, color: out ? C.red : C.muted }}>{out ? 'خلص' : `باقي ${Number(v.qty)}`}</T>
                </Pressable>
              );
            })}
            {(p.variants || []).length === 0 ? <T style={{ color: C.muted }}>ما في مقاسات مسجلة لهاد الموديل. ضيفها من «البضاعة».</T> : null}
          </View>
        ) : (
          <>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {[[0.25, 'ربع كيلو'], [0.5, 'نص كيلو'], [1, 'كيلو']].map(([v, label]) => (
                <Pressable key={v} onPress={() => onAdd(null, 'weight', v)} accessibilityRole="button"
                  style={{ flex: 1, paddingVertical: 14, borderRadius: 14, backgroundColor: C.accentTint, borderWidth: 1.5, borderColor: C.accent, alignItems: 'center', gap: 2 }}>
                  <T weight="semibold" style={{ fontSize: 15, color: C.accent }}>{label}</T>
                  <T style={{ fontSize: 12, color: C.muted }}>{money(v * price, cur)}</T>
                </Pressable>
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}><Field label="الوزن (كيلو)" value={w} onChangeText={(t) => { setW(t); setAmt(''); }} placeholder="مثلاً 0.3" ltr keyboardType="decimal-pad" /></View>
              <View style={{ flex: 1 }}><Field label={`أو بالمبلغ (${cur === 'ILS' ? '₪' : cur})`} value={amt} onChangeText={(t) => { setAmt(t); setW(''); }} placeholder="مثلاً 10" amount={cur} ltr keyboardType="decimal-pad" /></View>
            </View>
            {weight > 0 ? (
              <View style={{ backgroundColor: C.page, borderRadius: 14, padding: 12, flexDirection: 'row', justifyContent: 'space-between' }}>
                <T weight="semibold" style={{ fontSize: 15 }}>{kg(weight)}</T>
                <T weight="semibold" style={{ fontSize: 15, color: C.accent }}>{money(Math.round(weight * price * 100) / 100, cur)}</T>
              </View>
            ) : null}
            {kgFromAmt > 0 ? <T style={{ fontSize: 12, color: C.muted, marginTop: -6 }}>وزّن للزبون {kg(kgFromAmt)}</T> : null}
            <Button title="ضيف للفاتورة" onPress={() => weight > 0 && onAdd(null, 'weight', weight)} disabled={!(weight > 0)} />
          </>
        )}
      </View>
    </Overlay>
  );
}

const qb = { width: 32, height: 32, borderRadius: 10, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' };
const Row = ({ label, value }) => (
  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
    <T style={{ fontSize: 13, color: C.muted }}>{label}</T><T style={{ fontSize: 13, color: C.muted }}>{value}</T>
  </View>
);

// نقاط الزبون وقت الدفع: كم معه، وكم بتنزّل من الفاتورة
export function usePoints(cust, left) {
  const { shop, can } = useShop();
  const [have, setHave] = useState(0);
  const [on, setOn] = useState(false);
  const id = cust ? cust.customer_id : null; const each = Number(shop.loyalty_value || 0);
  const ok = !!id && shop.loyalty_on && each > 0 && can('discount') && isOnline();
  useEffect(() => {
    let live = true; setHave(0); setOn(false);
    if (ok) supabase.from('customers').select('points').eq('id', id).maybeSingle().then(({ data }) => { if (live && data) setHave(Math.floor(Number(data.points) || 0)); }, () => {});
    return () => { live = false; };
  }, [id, ok]);
  const most = ok && left > 0 ? Math.min(have, Math.floor(Math.round((left / each) * 1e6) / 1e6)) : 0;
  const points = on ? most : 0;
  return { have, most, on: on && most > 0, setOn, points, off: Math.round(points * each * 100) / 100, worth: Math.round(most * each * 100) / 100 };
}
export function PointsUse({ pt, cur }) {
  if (!(pt.have > 0)) return null;
  const n = (x) => count(x, 'نقطة وحدة', 'نقطتين', 'نقاط', 'نقطة');
  if (!(pt.most > 0)) return <T style={{ fontSize: 13, color: C.muted }}>معه {n(pt.have)}، بس الفاتورة أقل من قيمة نقطة</T>;
  return (
    <Pressable onPress={() => pt.setOn(!pt.on)} accessibilityRole="checkbox" accessibilityLabel="استعمل نقاط الزبون" accessibilityState={{ checked: pt.on }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 14, padding: 12, borderWidth: pt.on ? 2 : 1, borderColor: pt.on ? C.gold : C.lineSoft, backgroundColor: C.goldSoft }}>
      <View style={{ width: 24, height: 24, borderRadius: 7, backgroundColor: pt.on ? C.brand : '#fff', borderWidth: pt.on ? 0 : 1.5, borderColor: C.line, alignItems: 'center', justifyContent: 'center' }}>
        {pt.on ? <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round"><Path d="M5 12l5 5 9-10" /></Svg> : null}
      </View>
      <View style={{ flex: 1 }}>
        <T weight="semibold" style={{ fontSize: 14, color: '#6B4A00' }}>معه {n(pt.have)}</T>
        <T style={{ fontSize: 12, color: '#6B4A00' }}>{pt.on ? `نزّلنا ${money(pt.off, cur)} · بيضل معه ${n(pt.have - pt.points)}` : `استعملهم وبينزل ${money(pt.worth, cur)} من الفاتورة`}</T>
      </View>
    </Pressable>
  );
}

export function Payment({ total: total0, lines, disc: disc0, close, onPaid, subtotal, withDiscount, offerSaved = 0 }) {
  const { shop, accounts, cur, can, takeStock, isOwner } = useShop();
  const [discTxt, setDiscTxt] = useState('');
  const [showDisc, setShowDisc] = useState(false);
  const disc = withDiscount ? Math.min(num(discTxt), subtotal) : disc0;
  const before = withDiscount ? Math.round((subtotal - disc) * 100) / 100 : total0;
  const [method, setMethod] = useState('transfer');
  const [cust, setCust] = useState(null);
  const [pointsOn, setPointsOn] = useState(false);
  const [needCust, setNeedCust] = useState(false); // في جزء دين
  const pt = usePoints(needCust || pointsOn ? cust : null, before);
  const total = Math.round((before - pt.off) * 100) / 100;
  const sp = useSplit(total, can('debt'));
  const debt = sp.on ? sp.uses('debt') : method === 'debt';
  const wire = sp.on ? sp.uses('transfer') : method === 'transfer';
  useEffect(() => { setNeedCust(debt); }, [debt]);
  const [account, setAccount] = useState(accounts[0] ? accounts[0].id : null);
  const [arrived, setArrived] = useState(true);
  const [given, setGiven] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const change = num(given) - total;
  const leave = busy ? () => {} : close;
  useBack(leave);
  useClear(setErr, [method, cust, given, discTxt, pointsOn, sp.on, sp.amt, sp.first, sp.second]);

  async function confirm() {
    setErr('');
    if (withDiscount && num(discTxt) > subtotal) return setErr(`الخصم أكبر من الفاتورة (${money(subtotal, cur)})`);
    if (sp.problem()) return setErr(sp.problem());
    const cashOnly = !sp.on && method === 'cash';
    if (cashOnly && given && change < 0) return setErr('المبلغ اللي دفعه الزبون أقل من المطلوب');
    if (debt && !cust) return setErr('اختار الزبون اللي رح ينسجل عليه الدين، ولو جديد اكبس «ضيفه» تحت اسمه');
    if (!debt && shop.loyalty_on && pointsOn && !cust) return setErr('اختار الزبون اللي بدك تسجّله النقاط، ولو جديد اكبس «ضيفه» تحت اسمه');
    if (!lines.length) return setErr('الفاتورة فاضية');
    setBusy(true);
    const items = lines.filter((l) => l.n > 0).map((l) => (l.custom ? { product_id: null, name: l.name, price: l.price, qty: l.n } : { product_id: l.p.id, qty: l.n, ...(l.vid ? { variant_id: l.vid } : {}), ...(l.unit === 'pack' ? { unit: 'pack' } : {}) }));
    const res = await sendSale({
      p_shop: shop.id,
      p_items: items,
      p_method: method,
      ...sp.args(),
      p_discount: disc,
      ...(pt.points > 0 ? { p_points: pt.points } : {}),
      p_account: wire ? account : null,
      p_transfer_status: arrived ? 'confirmed' : 'pending',
      p_receipt_url: null,
      p_cash_given: cashOnly && given ? num(given) : null,
      p_customer: debt ? cust.customer_id : (shop.loyalty_on && pointsOn && cust ? cust.customer_id : null),
    }, { total, label: `بيعة ${money(total, cur)}` });
    setBusy(false);
    if (res.error) return setErr(niceError(res.error));
    const extra = { change: cashOnly && given ? change : null, customerName: debt ? cust.name : null, customerPhone: debt ? cust.phone : null,
      items: lines.filter((l) => l.n > 0).map((l) => ({ name: l.name, qty: l.n, price: l.price, weight: !l.custom && isWeight(l.p) && l.unit !== 'pack' })), discount: Math.round((disc + offerSaved + pt.off) * 100) / 100, pointsOff: pt.off };
    if (res.offline) {
      takeStock(items);
      if (debt) await bumpCustomer(shop.id, cust, sp.on ? sp.part('debt') : total, false);
      return onPaid({ offline: true, total, method, ...sp.sale(), transfer_status: arrived ? 'confirmed' : 'pending', ...extra });
    }
    let sale = null;
    try { ({ data: sale } = await supabase.from('sales').select('*').eq('id', res.id).single()); } catch (e) {}
    onPaid({ ...(sale || { total, method, ...sp.sale() }), ...extra });
  }

  const tab = (id, label) => {
    const on = id === method;
    return (
      <Pressable key={id} onPress={() => setMethod(id)} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: on }}
        style={{ flex: 1, height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? '#fff' : 'transparent' }}>
        <T weight={on ? 'semibold' : 'regular'} style={{ fontSize: 14, color: on ? C.accent : C.muted }}>{label}</T>
      </Pressable>
    );
  };

  return (
    <Screen footer={<><Notice text={err} /><Button title="تأكيد البيع" kind="gold" onPress={confirm} loading={busy} /></>}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <T weight="semibold" style={{ fontSize: 20 }} accessibilityRole="header">الدفع</T>
        <Pressable onPress={leave} accessibilityLabel="سكّر" style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: C.page, alignItems: 'center', justifyContent: 'center' }}>
          <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={C.ink} strokeWidth={2} strokeLinecap="round"><Path d="M6 6l12 12M18 6L6 18" /></Svg>
        </Pressable>
      </View>
      <View style={{ backgroundColor: C.page, borderRadius: 18, padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <T style={{ fontSize: 14, color: C.muted }}>{isOnline() ? `المطلوب · فاتورة ${shop.next_invoice}` : 'المطلوب · بدون نت'}</T>
        <View testID="pay-total"><T weight="bold" style={{ fontSize: 28 }}>{money(total, cur)}</T></View>
      </View>
      {withDiscount && can('discount') ? (
        showDisc ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: -8 }}>
            <T style={{ flex: 1, fontSize: 14, color: C.muted }}>خصم على الفاتورة</T>
            <TextInput value={discTxt} onChangeText={setDiscTxt} amount={cur} keyboardType="decimal-pad" placeholder="0" autoFocus accessibilityLabel="الخصم"
              style={{ width: 110, height: 44, borderRadius: 12, borderWidth: 1.5, borderColor: C.accent, textAlign: 'center', fontFamily: F.semibold, fontSize: 16, color: C.ink, outlineStyle: 'none' }} />
          </View>
        ) : (
          <Pressable onPress={() => setShowDisc(true)} accessibilityRole="button" style={{ marginTop: -14, minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', paddingEnd: 20 }}><T weight="medium" style={{ fontSize: 14, color: C.accent }}>+ خصم على الفاتورة</T></Pressable>
        )
      ) : null}
      {withDiscount && (disc > 0 || offerSaved > 0) ? <T style={{ fontSize: 13, color: C.green, marginTop: -8 }}>{offerSaved > 0 ? `وفّر ${money(offerSaved, cur)} من العروض` : ''}{offerSaved > 0 && disc > 0 ? ' · ' : ''}{disc > 0 ? `خصم ${money(disc, cur)}` : ''}</T> : null}
      {total > 0 ? <View style={{ marginVertical: -8 }}><SplitToggle sp={sp} canDebt={can('debt')} /></View> : null}
      {sp.on ? <SplitBox sp={sp} cur={cur} /> : (
        <View style={{ flexDirection: 'row', gap: 4, backgroundColor: C.page, borderRadius: 16, padding: 4 }}>
          {tab('transfer', 'تحويل')}{tab('cash', 'كاش')}{can('debt') ? tab('debt', 'دين') : null}
        </View>
      )}

      {wire ? (
        <View style={{ gap: 12 }}>
          {accounts.length ? (
            <>
              <T weight="semibold" style={{ fontSize: 14 }}>وصل على أي حساب؟</T>
              {accounts.map((a) => (
                <Pressable key={a.id} onPress={() => setAccount(a.id)}
                  style={{ borderRadius: 16, padding: 14, borderWidth: account === a.id ? 2 : 1, borderColor: account === a.id ? C.accent : C.lineSoft, backgroundColor: account === a.id ? C.accentTint : '#fff' }}>
                  <T weight="medium" style={{ fontSize: 14 }}>{a.label}</T>
                  {a.number ? <T style={{ fontSize: 12, color: C.muted }}>{a.number}</T> : null}
                </Pressable>
              ))}
            </>
          ) : <Notice kind="info" text={isOwner ? "ما ضفت حسابات بنك أو محفظة لسا. بتقدر تضيفهم بعدين من الإعدادات." : "صاحب المحل ما ضاف حسابات بنك لسا. تأكد إنه المبلغ وصل."} />}
          <T weight="semibold" style={{ fontSize: 14 }}>المبلغ وصل؟</T>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Choice on={arrived} onPress={() => setArrived(true)} label="آه، وصل" color={C.green} soft={C.greenSoft} />
            <Choice on={!arrived} onPress={() => setArrived(false)} label="بانتظار التأكيد" color="#B45309" soft="#FFF7ED" />
          </View>
        </View>
      ) : null}
      {debt ? (
        <View style={{ gap: 10 }}>
          <T weight="semibold" style={{ fontSize: 14 }}>على حساب مين؟</T>
          <Reveal on={err}><CustomerPicker value={cust} onChange={setCust} /></Reveal>
          <PointsUse pt={pt} cur={cur} />
        </View>
      ) : null}
      {!sp.on && method === 'cash' ? (
        <View style={{ gap: 12 }}>
          <T weight="semibold" style={{ fontSize: 14 }}>الزبون دفع قديش؟</T>
          <TextInput value={given} onChangeText={setGiven} amount={cur} keyboardType="decimal-pad" placeholder={String(total)} placeholderTextColor="#B4BFD0" accessibilityLabel="المبلغ اللي دفعه الزبون"
            style={{ height: 56, borderRadius: 16, borderWidth: 2, borderColor: C.accent, paddingHorizontal: 16, fontFamily: F.semibold, fontSize: 22, color: C.ink, textAlign: 'center', outlineStyle: 'none' }} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {cashChips(total).map(([l, v]) => (
              <Pressable key={l} onPress={() => setGiven(String(v))} style={{ flex: 1, height: 44, borderRadius: 12, borderWidth: 1, borderColor: C.lineSoft, alignItems: 'center', justifyContent: 'center' }}>
                <T style={{ fontSize: 14 }}>{l}</T>
              </Pressable>
            ))}
          </View>
          {given ? (
            <Reveal><View style={{ backgroundColor: change >= 0 ? C.greenSoft : C.redSoft, borderRadius: 16, padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <T style={{ fontSize: 14, color: change >= 0 ? '#166534' : C.red }}>{change >= 0 ? 'الباقي للزبون' : 'ناقص'}</T>
              <T weight="bold" style={{ fontSize: 24, color: change >= 0 ? C.green : C.red }}>{money(Math.abs(change), cur)}</T>
            </View></Reveal>
          ) : null}
        </View>
      ) : null}
      {shop.loyalty_on && !debt ? (
        <View style={{ gap: 10 }}>
          <Pressable onPress={() => setPointsOn(!pointsOn)} accessibilityRole="checkbox" accessibilityState={{ checked: pointsOn }} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ width: 24, height: 24, borderRadius: 7, backgroundColor: pointsOn ? C.brand : '#fff', borderWidth: pointsOn ? 0 : 1.5, borderColor: C.line, alignItems: 'center', justifyContent: 'center' }}>
              {pointsOn ? <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round"><Path d="M5 12l5 5 9-10" /></Svg> : null}
            </View>
            <T style={{ fontSize: 14 }}>نقاط الزبون{Math.floor(total / Number(shop.loyalty_every || 10)) > 0 ? ` · بياخد ${count(Math.floor(total / Number(shop.loyalty_every || 10)), 'نقطة وحدة', 'نقطتين', 'نقاط', 'نقطة')}` : ''}</T>
          </Pressable>
          {pointsOn ? <Reveal on={err}><CustomerPicker value={cust} onChange={setCust} /></Reveal> : null}
          {pointsOn && pt.have > 0 ? <Reveal key={cust && cust.customer_id}><PointsUse pt={pt} cur={cur} /></Reveal> : null}
        </View>
      ) : null}
    </Screen>
  );
}

// أزرار الكاش: المبلغ مزبوط، وأقرب أوراق فوقه
export function cashChips(total) {
  const out = [['مزبوط', total]];
  for (const step of [10, 20, 50, 100, 200]) {
    const v = Math.ceil(total / step) * step;
    if (v > total && !out.some((x) => x[1] === v)) out.push([String(v), v]);
    if (out.length >= 4) break;
  }
  return out;
}

function Choice({ on, onPress, label, color, soft }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: on }} style={{ flex: 1, height: 46, borderRadius: 14, borderWidth: on ? 2 : 1, borderColor: on ? color : C.lineSoft, backgroundColor: on ? soft : '#fff', alignItems: 'center', justifyContent: 'center' }}>
      <T weight="medium" style={{ fontSize: 14, color }}>{label}</T>
    </Pressable>
  );
}

export function Done({ sale, onNew: next }) {
  const { cur, shop } = useShop();
  // كبستين ورا بعض على «تأكيد البيع»: التانية ما لازم تسكّر شاشة الباقي قبل ما الكاشير يشوفها
  const born = useRef(Date.now());
  const onNew = () => { if (Date.now() - born.current > 900) next(); };
  useBack(next);
  const items = sale.items || [];
  const rs = { ...sale, discount: sale.discount != null ? sale.discount : 0, cash_given: sale.change != null ? Number(sale.total) + Number(sale.change) : sale.cash_given };
  return (
    <Screen bg={C.page} footer={<>
      {sale.change != null ? <T weight="bold" style={{ fontSize: 20, color: C.green, textAlign: 'center' }}>الباقي للزبون: {money(sale.change, cur)}</T> : null}
      <Button title="بيع جديد" onPress={onNew} />
    </>}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 }}>
        <PrintedReceipt sale={sale} shopName={shop.name} cur={cur} />
        <T weight="bold" style={[{ fontSize: 24, textAlign: 'center' }, anim.enter, anim.delay(250)]}>انباعت!</T>
        <Opening shopId={shop.id} sale={sale} />
        <T style={{ fontSize: 15, color: C.muted, textAlign: 'center' }}>{sale.offline ? money(sale.total, cur) : `فاتورة رقم ${sale.invoice_no || ''} · ${money(sale.total, cur)}`}</T>
        {sale.offline ? <T style={{ fontSize: 13, color: '#B45309', backgroundColor: '#FFF7ED', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12, overflow: 'hidden', textAlign: 'center' }}>انحفظت على الجهاز (ما في نت). رح تنبعت لحالها لما يرجع النت وتاخد رقم فاتورة.</T> : null}
 {Number(sale.credit_used) > 0 ? <T style={{ fontSize: 14, color: C.green, textAlign: 'center' }}>من رصيد الزبون {money(sale.credit_used, cur)} · دفع {money(Number(sale.total) - Number(sale.credit_used), cur)}</T> : null}
        {sale.customerName ? <T style={{ fontSize: 14, color: C.red, textAlign: 'center' }}>انسجل {isSplit(sale) ? `${money(partOf(sale, 'debt'), cur)} ` : ''}دين على {sale.customerName}</T> : null}
        {isSplit(sale) ? <T style={{ fontSize: 14, color: C.muted, textAlign: 'center' }}>{payLabel(sale, cur)}</T> : null}
        {(sale.method === 'transfer' || sale.split_method === 'transfer') && sale.transfer_status === 'pending' ? <T style={{ fontSize: 13, color: '#B45309', textAlign: 'center' }}>التحويل بانتظار التأكيد</T> : null}
      </View>
      {items.length ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}><Button title="ابعتها واتساب" kind="secondary" onPress={() => shareReceipt(shop, rs, items, sale.customerPhone)} /></View>
          {Platform.OS === 'web' ? <View style={{ flex: 1 }}><Button title="اطبع" kind="secondary" onPress={() => printReceipt(shop, rs, items)} /></View> : null}
        </View>
      ) : null}
    </Screen>
  );
}
