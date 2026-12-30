import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Pressable, ScrollView, useWindowDimensions } from 'react-native';
import { Overlay, C, F, T, Button, Field, Notice, Svg, Path, useWide } from '../ui';
import { useShop, money, num, count, isWeight, kg, fmtQty, packPrice, baseQty, parseScale, sameScaleCode, expiringSoon, offerSavings, offerLabel } from '../store';
import { cacheGet, cacheSet, uuid } from '../offline';
import { BarcodeScanner } from '../Scanner';
import { PickSheet, Payment, Done } from './Cashier';
import { anim, play, fly } from '../fx';
import { Stage } from '../stage';
import { TextInput } from '../Input';
import { has, latin, best, initial } from '../text';
import { useKept } from '../kept';

const I = ({ d, size = 20, color = C.ink, w = 2 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round"><Path d={d} /></Svg>
);
const ICON = {
  pause: 'M9 6v12M15 6v12',
  tag: 'M3 12V4h8l10 10-8 8zM7.5 8.5h.01',
  scan: 'M4 7V5a1 1 0 011-1h2M17 4h2a1 1 0 011 1v2M20 17v2a1 1 0 01-1 1h-2M7 20H5a1 1 0 01-1-1v-2M7 9v6M10 9v6M13 9v6M17 9v6',
  cam: 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.5 3.5 0 100-7 3.5 3.5 0 000 7z',
  check: 'M5 12l5 5 9-10',
  plus: 'M12 5v14M5 12h14',
  close: 'M6 6l12 12M18 6L6 18',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
};
const TINTS = [['#FDF3E3', '#B45309'], ['#ECFDF3', '#15803D'], ['#ECECF8', '#33337F'], ['#FEF2F2', '#B42318'], ['#F5F3FF', '#7C3AED'], ['#E6F4FB', '#0369A1'], ['#FDF2F8', '#BE185D'], ['#FFF8DB', '#A16207']];
const tint = (name) => TINTS[[...String(name)].reduce((a, c) => a + c.charCodeAt(0), 0) % TINTS.length];

// كاشير السوبرماركت: الباركود أول
const EMPTY = {}; const NONE = [];
export function MarketCashier({ goInventory }) {
  const { shop, member, products, offers, cur, refresh, can } = useShop();
  const canFree = can('discount');
  const keep = `${shop.id}:${member ? member.id : ''}`;
  const [cart, setCart] = useKept(`cart:${keep}`, EMPTY); // key -> { pid, vid, unit, n } أو { custom, name, price, n }
  const [order, setOrder] = useKept(`order:${keep}`, NONE); // ترتيب السطور (الجديد تحت)
  const wide = useWide();
  const small = useWindowDimensions().height < 640; // تلفون صغير: أزرار مضغوطة عشان الفاتورة تضل باينة
  const [q, setQ] = useState('');
  const [last, setLast] = useState(null); // { key, text, ok }
  const [scan, setScan] = useState(false);
  const [pick, setPick] = useState(null);
  const [sheet, setSheet] = useState(null); // price | free | held | qty
  const [held, setHeld] = useState([]);
  const [paying, setPaying] = useState(false);
  const [done, setDone] = useState(null);
  const input = useRef(null);
  const heldKey = `held:${shop.id}`;

  useEffect(() => { cacheGet(heldKey, []).then((h) => setHeld(h || [])); }, [heldKey]);
  const saveHeld = (h) => { setHeld(h); cacheSet(heldKey, h); };

  const byId = useMemo(() => Object.fromEntries(products.map((p) => [p.id, p])), [products]);
  const lines = order.map((key) => {
    const l = cart[key];
    if (!l) return null;
    if (l.custom) return { key, ...l, total: Math.round(l.n * l.price * 100) / 100 };
    const p = byId[l.pid];
    if (!p) return null;
    const v = l.vid ? (p.variants || []).find((x) => x.id === l.vid) : null;
    const price = l.unit === 'pack' ? packPrice(p) : Number(p.sell_price);
    const name = p.name + (v ? ` - ${v.name}` : '') + (l.unit === 'pack' ? ` (كرتونة ${Number(p.pack_size)})` : '');
    const stock = v ? Number(v.qty) : Number(p.qty);
    return { key, ...l, p, v, price, name, stock, total: Math.round(l.n * price * 100) / 100 };
  }).filter(Boolean);
  const gross = Math.round(lines.reduce((a, l) => a + l.total, 0) * 100) / 100;
  const off = offerSavings(lines, offers);
  const subtotal = Math.round((gross - off.total) * 100) / 100;

  const put = (key, val) => {
    setCart((c) => { const n = { ...c }; if (!val || val.n <= 0) delete n[key]; else n[key] = val; return n; });
    setOrder((o) => (!val || val.n <= 0 ? o.filter((k) => k !== key) : o.includes(key) ? o : [...o, key]));
  };
  const addLine = (pid, vid, unit, d) => {
    const key = `${pid}|${vid || ''}|${unit}`;
    const cur0 = cart[key] ? cart[key].n : 0;
    const n = Math.max(0, Math.round((cur0 + d) * 1e6) / 1e6);
    put(key, { pid, vid: vid || null, unit, n });
    return key;
  };
  const flash = (key, text, ok = true) => { play(ok ? 'add' : 'error', lines.length + (key && cart[key] ? 0 : 1)); if (ok) fly('+1'); setLast({ key, text, ok, t: Date.now() }); };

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
  // كبسة على صنف (من البحث أو الأزرار السريعة)
  function tap(p) {
    setQ('');
    if (p.has_variants) return setPick({ p, mode: 'variant' });
    if (isWeight(p)) return setPick({ p, mode: 'weight' });
    const key = addLine(p.id, null, 'piece', 1);
    flash(key, `${p.name} · ${money(p.sell_price, cur)}`);
  }
  function addByCode(code) {
    const hit = findCode(code);
    if (!hit) { flash(null, `ما في صنف بهاد الباركود (${code})`, false); return false; }
    if (hit.p.has_variants && !hit.v) { setPick({ p: hit.p, mode: 'variant' }); return true; }
    if (hit.w) { const key = addLine(hit.p.id, null, 'weight', hit.w); flash(key, `${hit.p.name} · ${kg(hit.w)}`); return true; }
    if (isWeight(hit.p) && hit.unit !== 'pack') { setPick({ p: hit.p, mode: 'weight' }); return true; }
    const key = addLine(hit.p.id, hit.v ? hit.v.id : null, hit.unit, 1);
    const price = hit.unit === 'pack' ? packPrice(hit.p) : hit.p.sell_price;
    flash(key, `${hit.p.name}${hit.v ? ' - ' + hit.v.name : ''}${hit.unit === 'pack' ? ' (كرتونة)' : ''} · ${money(price, cur)}`);
    return true;
  }
  function onType(v) {
    const code = latin(v).trim();
    if (code.length >= 6 && /^[0-9]+$/.test(code) && findCode(code)) { addByCode(code); setQ(''); return; }
    setQ(v);
  }
  function onSubmit() {
    const s = latin(q).trim();
    if (!s) return;
    if (/^[0-9A-Za-z-]+$/.test(s) && findCode(s)) { addByCode(s); setQ(''); return; }
    if (matches.length === 1) return tap(matches[0]);
    if (/^[0-9]{6,}$/.test(s)) { flash(null, `ما في صنف بهاد الباركود (${s})`, false); setQ(''); }
  }
  const matches = useMemo(() => {
    const s = latin(q).trim();
    if (!s || /^[0-9]{6,}$/.test(s)) return [];
    return best(products.filter((p) => has(p.name, s) || (p.barcode || '').startsWith(s)), s).slice(0, 6);
  }, [q, products]);

  const quick = useMemo(() => {
    const qk = products.filter((p) => p.quick);
    return (qk.length ? qk : products.filter((p) => isWeight(p))).slice(0, 7);
  }, [products]);

  function reset() { setCart({}); setOrder([]); setLast(null); setPaying(false); setDone(null); setQ(''); }
  function hold() {
    if (!lines.length) return;
    const h = [{ id: uuid(), at: Date.now(), by: member ? member.name : '', cart, order, n: lines.length, total: subtotal }, ...held].slice(0, 20);
    saveHeld(h); reset();
  }
  function resume(h) {
    let rest = held.filter((x) => x.id !== h.id);
    if (lines.length) rest = [{ id: uuid(), at: Date.now(), by: member ? member.name : '', cart, order, n: lines.length, total: subtotal }, ...rest];
    saveHeld(rest); setCart(h.cart); setOrder(h.order); setLast(null); setSheet(null);
  }

  const show = (k, el) => <Stage k={k} depth={k === 'sell' ? 0 : k === 'pay' ? 1 : 2}>{el}</Stage>;
  if (done) return show('done', <Done sale={done} onNew={reset} />);
  if (paying) {
    return show('pay', <Payment withDiscount subtotal={subtotal} offerSaved={off.total} lines={lines} close={() => setPaying(false)}
      onPaid={async (sale) => { setCart({}); setOrder([]); if (!sale.offline) refresh(); setDone(sale); }} />);
  }

  const lastLine = last && last.key ? lines.find((l) => l.key === last.key) : null;

  const bill = (
    <>
        {lines.length ? (
          <View style={{ backgroundColor: '#fff', borderRadius: 20, borderWidth: wide ? 0 : 1, borderColor: C.lineSoft, paddingHorizontal: wide ? 4 : 14 }}>
            {lines.map((l, i) => {
              const w = !l.custom && isWeight(l.p) && l.unit !== 'pack';
              const over = !l.custom && baseQty(l.p, l.unit, l.n) > l.stock;
              return (
                <View key={l.key} style={[{ paddingVertical: 11, borderTopWidth: i ? 1 : 0, borderTopColor: '#EEF1F6', gap: 4 }, anim.line]}>
                  <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}>
                    <T weight="medium" style={{ flex: 1, minWidth: 0, fontSize: 15 }}>{l.name}</T>
                    {!l.custom && off.per[l.p.id] && l.unit !== 'pack' && lines.filter((x) => x.p && x.p.id === l.p.id && x.unit !== 'pack').length === 1 ? <T style={{ fontSize: 13, color: C.muted, textDecorationLine: 'line-through' }}>{money(l.total, cur)}</T> : null}
                    <T weight="semibold" style={{ fontSize: 15 }}>{money(!l.custom && off.per[l.p.id] && lines.filter((x) => x.p && x.p.id === l.p.id && x.unit !== 'pack').length === 1 && l.unit !== 'pack' ? l.total - off.per[l.p.id].saved : l.total, cur)}</T>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <T style={{ fontSize: 12, color: C.muted }}>{w ? `${kg(l.n)} · ${money(l.price, cur)} للكيلو` : `${l.n} × ${money(l.price, cur)}`}{!l.custom && off.per[l.p.id] ? <T style={{ fontSize: 12, color: C.green }}>{` · عرض ${offerLabel(off.per[l.p.id].offer)}، وفّر ${money(off.per[l.p.id].saved, cur)}`}</T> : null}</T>
                    </View>
                    {w ? (
                      <Pressable onPress={() => setPick({ p: l.p, mode: 'weight', edit: l.key })} accessibilityRole="button" accessibilityLabel={`غيّر وزن ${l.name}`}
                        style={{ height: 38, paddingHorizontal: 10, borderRadius: 11, borderWidth: 1, borderColor: C.lineSoft, justifyContent: 'center' }}>
                        <T style={{ fontSize: 13, color: C.accent }}>الوزن</T>
                      </Pressable>
                    ) : (
                      <View style={{ flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: C.lineSoft, borderRadius: 11, height: 44 }}>
                        <Pressable onPress={() => { play('add', lines.length); put(l.key, { ...cart[l.key], n: l.n + 1 }); }} accessibilityLabel={`زيد ${l.name}`} style={{ width: 40, height: 42, alignItems: 'center', justifyContent: 'center' }}><T weight="semibold" style={{ fontSize: 19, color: C.accent }}>+</T></Pressable>
                        <T weight="semibold" style={{ minWidth: 22, textAlign: 'center' }}>{l.n}</T>
                        <Pressable onPress={() => { play('remove'); put(l.key, { ...cart[l.key], n: l.n - 1 }); }} accessibilityLabel={`نقّص ${l.name}`} style={{ width: 40, height: 42, alignItems: 'center', justifyContent: 'center' }}><T weight="semibold" style={{ fontSize: 19, color: C.accent }}>−</T></Pressable>
                      </View>
                    )}
                  </View>
                  {over ? <T style={{ fontSize: 11, color: '#B45309' }}>{l.stock > 0 ? `الموجود ${fmtQty(l.p, l.stock)} بس، تأكد من البضاعة` : 'مسجّل إنه خالص، تأكد من البضاعة'}</T> : null}
                </View>
              );
            })}
          </View>
        ) : products.length === 0 ? (
          <View style={{ backgroundColor: '#fff', borderRadius: 20, padding: 18, gap: 10 }}>
            <T style={{ textAlign: 'center', color: C.muted, lineHeight: 24 }}>لسا ما في بضاعة. ضيف أصنافك أول من «البضاعة».</T>
            <Button title="روح للبضاعة" kind="secondary" onPress={goInventory} />
          </View>
        ) : (
          <View style={{ backgroundColor: '#fff', borderRadius: 20, padding: 18, alignItems: 'center', gap: 6 }}>
            <View style={{ alignItems: 'center', justifyContent: 'center' }}>
              <I d={ICON.scan} size={40} color={C.accent} />
              <View style={[{ position: 'absolute', width: 46, height: 2, borderRadius: 2, backgroundColor: '#EF4444' }, anim.beam]} />
            </View>
            <T style={{ fontSize: 14, color: C.muted, textAlign: 'center' }}>مرّر الباركود أو اكتب اسم أول صنف</T>
          </View>
        )}
    </>
  );
  const bar = (
      <View style={{ width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: 16, paddingTop: small ? 6 : 10, paddingBottom: small ? 8 : 12, gap: small ? 4 : 10, backgroundColor: wide ? '#fff' : C.page, borderTopWidth: 1, borderTopColor: C.lineSoft }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: 4 }}>
          <T style={{ fontSize: 14, color: C.muted, flex: 1 }}>{lines.length ? count(lines.length, 'صنف واحد', 'صنفين', 'أصناف', 'صنف') : 'الفاتورة فاضية'}{off.total > 0 ? <T style={{ fontSize: 14, color: C.green }}>{` · وفّر ${money(off.total, cur)} من العروض`}</T> : null}</T>
          <View testID="bill-total"><T weight="bold" style={{ fontSize: small ? 24 : 30 }}>{money(subtotal, cur)}</T></View>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable onPress={hold} disabled={!lines.length} accessibilityRole="button" accessibilityLabel="علّق الفاتورة"
            style={{ width: 96, height: small ? 50 : 60, borderRadius: 18, backgroundColor: '#FFF4E5', alignItems: 'center', justifyContent: 'center', opacity: lines.length ? 1 : 0.5 }}>
            <T weight="semibold" style={{ fontSize: 15, color: '#B45309' }}>علّق</T>
          </Pressable>
          <Pressable onPress={() => lines.length && setPaying(true)} disabled={!lines.length} accessibilityRole="button"
            style={{ flex: 1, height: small ? 50 : 60, borderRadius: 18, backgroundColor: C.gold, alignItems: 'center', justifyContent: 'center', opacity: lines.length ? 1 : 0.5 }}>
            <T weight="bold" style={{ fontSize: 19, color: C.brand }}>ادفع</T>
          </Pressable>
        </View>
      </View>
  );

  // على التابلت: البحث والأصناف جنب الفاتورة، والفاتورة دايماً باينة
  return show('sell', (
    <View style={{ flex: 1, backgroundColor: C.page }}>
      <View style={wide ? { flex: 1, flexDirection: 'row', width: '100%', maxWidth: 1080, alignSelf: 'center' } : { flex: 1 }}>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ width: '100%', maxWidth: 560, alignSelf: 'center', padding: 16, paddingTop: small ? 10 : 20, gap: small ? 8 : 12 }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <T weight="bold" style={{ fontSize: 22 }} accessibilityRole="header">البيع</T>
            {small ? null : <T numberOfLines={1} style={{ fontSize: 12, color: C.muted }}>فاتورة {shop.next_invoice}{member ? ` · ${member.name}` : ''}</T>}
          </View>
          <Pressable onPress={() => setSheet('held')} accessibilityRole="button" accessibilityLabel={`الفواتير المعلّقة ${held.length}`}
            style={{ height: 44, paddingHorizontal: 12, borderRadius: 14, backgroundColor: '#FFF4E5', flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <I d={ICON.pause} size={18} color="#B45309" w={2.4} /><T weight="semibold" style={{ fontSize: 14, color: '#B45309' }}>معلّقة {held.length}</T>
          </Pressable>
          <Pressable onPress={() => setSheet('price')} accessibilityRole="button"
            style={{ height: 44, paddingHorizontal: 12, borderRadius: 14, backgroundColor: '#fff', borderWidth: 1, borderColor: C.lineSoft, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <I d={ICON.tag} size={18} /><T weight="medium" style={{ fontSize: 14 }}>فحص سعر</T>
          </Pressable>
        </View>

        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View testID="bill-scan" style={{ flex: 1, height: small ? 50 : 58, backgroundColor: '#fff', borderWidth: 2, borderColor: C.accent, borderRadius: 18, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14 }}>
            <I d={ICON.scan} size={24} color={C.accent} />
            <TextInput ref={input} value={q} onChangeText={onType} onSubmitEditing={onSubmit} autoFocus placeholder="باركود أو اسم الصنف" placeholderTextColor="#94A3B8"
              accessibilityLabel="امسح الباركود أو اكتب اسم الصنف" blurOnSubmit={false}
              style={{ flex: 1, minWidth: 0, height: '100%', fontFamily: F.regular, fontSize: 15, color: C.ink, textAlign: 'right', outlineStyle: 'none' }} />
          </View>
          <Pressable onPress={() => setScan(true)} accessibilityRole="button" accessibilityLabel="امسح بالكاميرا"
            style={{ width: small ? 50 : 58, height: small ? 50 : 58, borderRadius: 18, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center' }}>
            <I d={ICON.cam} size={24} color="#fff" />
          </Pressable>
        </View>

        {matches.length ? (
          <View style={{ backgroundColor: '#fff', borderRadius: 18, borderWidth: 1, borderColor: C.lineSoft, paddingHorizontal: 14 }}>
            {matches.map((p, i) => (
              <Pressable key={p.id} onPress={() => tap(p)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: '#EEF1F6' }}>
                <T style={{ flex: 1, fontSize: 15 }}>{p.name}</T>
                <T style={{ fontSize: 12, color: Number(p.qty) <= 0 ? C.red : C.muted }}>{Number(p.qty) <= 0 ? 'خلص' : `ضايل ${fmtQty(p, p.qty)}`}</T>
                <T weight="semibold" style={{ fontSize: 15 }}>{money(p.sell_price, cur)}{isWeight(p) ? '/كغ' : ''}</T>
              </Pressable>
            ))}
          </View>
        ) : q.trim() && !/^[0-9]{6,}$/.test(q.trim()) ? <T style={{ fontSize: 13, color: C.muted, paddingHorizontal: 4 }}>ما في صنف بهالاسم</T> : null}

        {/* فوق الفاتورة: عشان الأزرار ما تتحرك من تحت الإصبع مع كل صنف */}
        {quick.length || canFree ? <View style={{ gap: 8 }}>
          {small ? null : <T style={{ fontSize: 13, color: C.muted }}>بدون باركود</T>}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {quick.map((p) => {
              const [bg, fg] = tint(p.name);
              return (
                <Pressable key={p.id} onPress={() => tap(p)} accessibilityRole="button" accessibilityLabel={`${p.name} ${money(p.sell_price, cur)}`}
                  style={{ flexBasis: '21%', flexGrow: 1, maxWidth: '24%', minHeight: 44, justifyContent: 'center', backgroundColor: '#fff', borderWidth: 1, borderColor: C.lineSoft, borderRadius: 16, padding: 6, paddingBottom: 8, alignItems: 'center', gap: 5 }}>
                  {small ? null : <View style={{ alignSelf: 'stretch', height: 42, borderRadius: 11, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
                    <T weight="bold" style={{ fontSize: 20, color: fg }}>{initial(p.name)}</T>
                  </View>}
                  <T weight="medium" style={{ fontSize: 12, textAlign: 'center' }} numberOfLines={small ? 2 : 1}>{p.name}</T>
                </Pressable>
              );
            })}
{canFree ? (
            <Pressable onPress={() => setSheet('free')} accessibilityRole="button" accessibilityLabel="صنف بسعر حر"
              style={{ flexBasis: '21%', flexGrow: 1, maxWidth: '24%', minHeight: 44, justifyContent: 'center', backgroundColor: '#fff', borderWidth: 1, borderStyle: 'dashed', borderColor: '#B8C4DA', borderRadius: 16, padding: 6, paddingBottom: 8, alignItems: 'center', gap: 5 }}>
              {small ? null : <View style={{ alignSelf: 'stretch', height: 42, borderRadius: 11, backgroundColor: C.page, alignItems: 'center', justifyContent: 'center' }}><I d={ICON.plus} size={24} color={C.accent} w={2.2} /></View>}
              <T weight="medium" style={{ fontSize: 12, color: C.accent, textAlign: 'center' }}>سعر حر</T>
            </Pressable>
            ) : null}
          </View>
          {!lines.length && !products.some((p) => p.quick) && can('stock') ? <T style={{ fontSize: 11, color: C.muted }}>بتقدر تحط أي صنف هون: افتحه من البضاعة وشغّل «زر سريع بشاشة البيع».</T> : null}
        </View> : null}

        {last ? (
          <View key={last.t} style={[{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: last.ok ? C.greenSoft : C.redSoft, borderRadius: 14, padding: 10, paddingHorizontal: 12 }, last.ok ? anim.bump : anim.shake]}>
            <View style={{ width: 26, height: 26, borderRadius: 99, backgroundColor: last.ok ? C.green : C.red, alignItems: 'center', justifyContent: 'center' }}>
              <I d={last.ok ? ICON.check : ICON.close} size={14} color="#fff" w={3} />
            </View>
            <T style={{ flex: 1, fontSize: 14, color: last.ok ? '#166534' : C.red }}>{last.ok ? 'انضاف: ' : ''}{last.text}</T>
            {lastLine && !lastLine.custom && !(isWeight(lastLine.p) && lastLine.unit !== 'pack') ? (
              <Pressable onPress={() => setSheet('qty')} accessibilityRole="button" style={{ height: 34, paddingHorizontal: 10, borderRadius: 10, backgroundColor: '#fff', justifyContent: 'center' }}>
                <T weight="semibold" style={{ fontSize: 13, color: '#166534' }}>غيّر الكمية</T>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {wide ? null : bill}
      </ScrollView>
      {wide ? (
        <View style={{ width: '46%', maxWidth: 440, marginVertical: 16, marginLeft: 16, backgroundColor: '#fff', borderRadius: 22, borderWidth: 1, borderColor: C.lineSoft, overflow: 'hidden' }}>
          <T weight="semibold" style={{ fontSize: 16, padding: 16, paddingBottom: 6 }}>الفاتورة</T>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 12, paddingTop: 0 }}>{bill}</ScrollView>
          {bar}
        </View>
      ) : bar}
      </View>
      {scan ? <BarcodeScanner continuous title="امسح الأصناف" onCode={(c) => { const ok = addByCode(c); return { ok, text: ok ? 'انضاف' : `ما في صنف بهاد الباركود (${c})` }; }} onClose={() => setScan(false)} /> : null}
      {pick ? <PickSheet pick={pick} cur={cur} close={() => setPick(null)} onAdd={(vid, unit, n) => {
        const p = pick.p;
        if (pick.edit) { put(pick.edit, { ...cart[pick.edit], n }); flash(pick.edit, `${p.name} · ${kg(n)}`); }
        else { const key = addLine(p.id, vid, unit, n); flash(key, `${p.name}${unit === 'weight' ? ' · ' + kg(n) : ''}`); }
        setPick(null);
      }} /> : null}
      {sheet === 'price' ? <PriceCheck close={() => setSheet(null)} find={(c) => findCode(c)} products={products} cur={cur} /> : null}
      {sheet === 'free' ? <FreePrice cur={cur} close={() => setSheet(null)} onAdd={(name, price, n) => {
        const key = `c:${uuid()}`; put(key, { custom: true, name: name || 'صنف بسعر حر', price, n }); flash(key, `${name || 'صنف بسعر حر'} · ${money(price, cur)}`); setSheet(null);
      }} /> : null}
      {sheet === 'held' ? <Held list={held} cur={cur} close={() => setSheet(null)} resume={resume} drop={(h) => saveHeld(held.filter((x) => x.id !== h.id))} /> : null}
      {sheet === 'qty' && lastLine ? <QtySheet line={lastLine} close={() => setSheet(null)} set={(n) => { put(lastLine.key, { ...cart[lastLine.key], n }); flash(lastLine.key, `${lastLine.name} × ${n}`); setSheet(null); }} /> : null}
    </View>
  ));
}

// ورقة من تحت
function Sheet({ title, sub, close, children }) {
  return (
    <Overlay onBack={close}>
      <Pressable onPress={close} style={{ flex: 1 }} accessibilityLabel="سكّر" />
      <View style={[{ backgroundColor: '#fff', borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 20, paddingBottom: 26, gap: 14, maxWidth: 560, width: '100%', alignSelf: 'center', maxHeight: '85%' }, anim.slideUp]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <T weight="bold" style={{ fontSize: 18 }}>{title}</T>
            {sub ? <T style={{ fontSize: 13, color: C.muted }}>{sub}</T> : null}
          </View>
          <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="سكّر" style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.page, alignItems: 'center', justifyContent: 'center' }}>
            <I d={ICON.close} size={18} />
          </Pressable>
        </View>
        <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 12 }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
      </View>
    </Overlay>
  );
}

function PriceCheck({ close, find, products, cur }) {
  const [q, setQ] = useState('');
  const [scan, setScan] = useState(false);
  const [hit, setHit] = useState(null);
  const look = (s) => {
    const t = latin(s).trim();
    if (!t) return setHit(null);
    const h = find(t);
    if (h) return setHit(h.p);
    const byName = best(products.filter((p) => has(p.name, t)), t);
    setHit(byName.length === 1 ? byName[0] : byName.length ? { many: byName.slice(0, 5) } : { none: t });
  };
  const show = (p) => {
    const exp = p.expiry_date ? new Date(p.expiry_date) : null;
    return (
      <View key={p.id} style={{ flexDirection: 'row', gap: 12, alignItems: 'center', backgroundColor: C.page, borderRadius: 16, padding: 12 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <T weight="semibold" style={{ fontSize: 16 }}>{p.name}</T>
          <T style={{ fontSize: 13, color: Number(p.qty) <= 0 ? C.red : C.muted }}>{Number(p.qty) <= 0 ? 'خلص' : `ضايل ${fmtQty(p, p.qty)}`}{exp ? ` · بينتهي ${exp.getMonth() + 1}/${exp.getFullYear()}` : ''}</T>
          {exp && expiringSoon(p) ? <T style={{ fontSize: 12, color: C.red }}>قرّب ينتهي</T> : null}
        </View>
        <T weight="bold" style={{ fontSize: 24 }}>{money(p.sell_price, cur)}{isWeight(p) ? <T style={{ fontSize: 12, color: C.muted }}> /كغ</T> : null}</T>
      </View>
    );
  };
  return (
    <Sheet title="فحص سعر" sub="بيطلع السعر وكم ضايل، وما بينضاف عالفاتورة" close={close}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput value={q} onChangeText={(v) => { setQ(v); const t = latin(v).trim(); if (/^[0-9]{6,}$/.test(t) && find(t)) look(t); }} onSubmitEditing={() => look(q)} autoFocus placeholder="امسح أو اكتب الاسم" placeholderTextColor="#94A3B8" accessibilityLabel="الصنف اللي بدك تفحص سعره"
          style={{ flex: 1, minWidth: 0, height: 52, borderRadius: 14, borderWidth: 1.5, borderColor: C.accent, paddingHorizontal: 14, fontFamily: F.regular, fontSize: 15, color: C.ink, textAlign: 'right', outlineStyle: 'none' }} />
        <Pressable onPress={() => look(q)} accessibilityRole="button" style={{ height: 52, paddingHorizontal: 16, borderRadius: 14, backgroundColor: C.brand, justifyContent: 'center' }}><T weight="semibold" style={{ color: '#fff' }}>افحص</T></Pressable>
        <Pressable onPress={() => setScan(true)} accessibilityRole="button" accessibilityLabel="امسح بالكاميرا" style={{ width: 52, height: 52, borderRadius: 14, backgroundColor: C.accentSoft, alignItems: 'center', justifyContent: 'center' }}><I d={ICON.cam} color={C.accent} /></Pressable>
      </View>
      {hit && hit.id ? show(hit) : null}
      {hit && hit.many ? hit.many.map(show) : null}
      {hit && hit.none ? <Notice text={`ما لقينا «${hit.none}»`} /> : null}
      {scan ? <BarcodeScanner title="امسح الصنف" onCode={(c) => { setScan(false); setQ(c); look(c); }} onClose={() => setScan(false)} /> : null}
    </Sheet>
  );
}

function FreePrice({ cur, close, onAdd }) {
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [n, setN] = useState('1');
  const ok = num(price) > 0 && num(n) > 0;
  return (
    <Sheet title="صنف بسعر حر" sub="لصنف مش مسجّل أو ما عليه باركود" close={close}>
      <Field label="شو هو؟ (اختياري)" value={name} onChangeText={setName} placeholder="مثلاً: مسّاحة مطبخ" />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 2 }}><Field label="السعر" value={price} onChangeText={setPrice} amount={cur} placeholder="0" ltr keyboardType="decimal-pad" /></View>
        <View style={{ flex: 1 }}><Field label="الكمية" value={n} onChangeText={setN} ltr keyboardType="decimal-pad" /></View>
      </View>
      {ok ? <T style={{ fontSize: 14, color: C.muted }}>المجموع {money(Math.round(num(price) * num(n) * 100) / 100, cur)}</T> : null}
      <Button title="ضيفه عالفاتورة" onPress={() => ok && onAdd(name.trim(), num(price), num(n))} disabled={!ok} />
    </Sheet>
  );
}

function Held({ list, cur, close, resume, drop }) {
  const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'هلأ' : m < 60 ? `قبل ${m} دقيقة` : `قبل ${Math.round(m / 60)} ساعة`; };
  return (
    <Sheet title="الفواتير المعلّقة" sub="الزبون راح يجيب إشي؟ كمّل فاتورته لما يرجع" close={close}>
      {list.length === 0 ? <T style={{ fontSize: 14, color: C.muted, textAlign: 'center', paddingVertical: 10 }}>ما في فواتير معلّقة</T> : null}
      {list.map((h) => (
        <View key={h.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.page, borderRadius: 14, padding: 12 }}>
          <View style={{ flex: 1 }}>
            <T weight="medium" style={{ fontSize: 14 }}>{count(h.n, 'صنف واحد', 'صنفين', 'أصناف', 'صنف')}</T>
            <T style={{ fontSize: 12, color: C.muted }}>{h.by ? `علّقها ${h.by} · ` : ''}{ago(h.at)}</T>
          </View>
          <T weight="bold" style={{ fontSize: 15 }}>{money(h.total, cur)}</T>
          <Pressable onPress={() => drop(h)} accessibilityRole="button" accessibilityLabel="امسح الفاتورة المعلّقة" style={{ width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' }}><I d={ICON.trash} size={18} color={C.red} /></Pressable>
          <Pressable onPress={() => resume(h)} accessibilityRole="button" style={{ height: 40, paddingHorizontal: 14, borderRadius: 12, backgroundColor: C.brand, justifyContent: 'center' }}><T weight="semibold" style={{ color: '#fff', fontSize: 14 }}>كمّل</T></Pressable>
        </View>
      ))}
    </Sheet>
  );
}

function QtySheet({ line, close, set }) {
  const [n, setN] = useState('');
  return (
    <Sheet title={line.name} sub="كم حبة أخد الزبون؟" close={close}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {[2, 3, 6, 12].map((v) => (
          <Pressable key={v} onPress={() => set(v)} accessibilityRole="button" style={{ flex: 1, height: 56, borderRadius: 14, borderWidth: 1, borderColor: C.lineSoft, backgroundColor: C.page, alignItems: 'center', justifyContent: 'center' }}>
            <T weight="bold" style={{ fontSize: 20 }}>{v}</T>
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}><Field label="أو اكتب العدد" value={n} onChangeText={setN} ltr keyboardType="number-pad" /></View>
        <View style={{ width: 110 }}><Button title="تمام" onPress={() => num(n) > 0 && set(num(n))} disabled={!(num(n) > 0)} /></View>
      </View>
    </Sheet>
  );
}
