import { effPrice } from './ClothesSell';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Pressable, ActivityIndicator } from 'react-native';
import { C, F, T, Screen, BackButton, Button, Notice, Field } from '../ui';
import { supabase, niceError } from '../supabase';
import { useShop, money, num, isWeight, offerLabel } from '../store';
import { TextInput } from '../Input';
import { has, best, parseDate, showDate, longDate, DATE_HINT } from '../text';

const Box = ({ children, style }) => <View style={[{ backgroundColor: '#fff', borderRadius: 22, borderWidth: 1, borderColor: C.lineSoft, padding: 16, gap: 12 }, style]}>{children}</View>;
const TYPES = [['bundle', 'كمية بسعر', '3 بـ10'], ['second', 'التانية أرخص', 'بنص السعر'], ['percent', 'خصم %', 'صنف أو قسم']];

export function Offers({ close }) {
  const { shop, products, categories, cur, isOwner, refresh } = useShop();
  const [list, setList] = useState(null);
  const [stats, setStats] = useState({});
  const [err, setErr] = useState('');
  const W = (t) => (shop.shop_type === 'clothes' ? t.replace('الحبتين', 'القطعتين').replace('حبات', 'قطع').replace(/حبة/g, 'قطعة') : t);
  const [kind, setKind] = useState('bundle');
  const [target, setTarget] = useState(null); // { type: 'product'|'category', id, name }
  const [q, setQ] = useState('');
  const [qty, setQty] = useState('3');
  const [price, setPrice] = useState('');
  const [pct, setPct] = useState('50');
  const [ends, setEnds] = useState('');
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState('');

  const load = useCallback(async () => {
    const [o, s] = await Promise.all([
      supabase.from('offers').select('*').eq('shop_id', shop.id).eq('active', true).order('created_at', { ascending: false }),
      supabase.from('offer_stats').select('*').eq('shop_id', shop.id),
    ]);
    setList(o.data || []);
    setStats(Object.fromEntries((s.data || []).map((x) => [x.offer_id, x])));
  }, [shop.id]);
  useEffect(() => { load(); }, [load]);

  const byId = useMemo(() => Object.fromEntries(products.map((p) => [p.id, p])), [products]);
  const catName = (id) => (categories.find((c) => c.id === id) || {}).name || 'قسم';
  const prod = target && target.type === 'product' ? byId[target.id] : null;
  const matches = q.trim() ? best(products.filter((p) => has(p.name, q.trim())), q).slice(0, 6) : [];

  // حساب سريع: قديش بيوفّر الزبون وقديش بتربح
  const sp = prod ? (prod.has_variants ? effPrice(prod, null) : Number(prod.sell_price)) : 0;
  let hint = null;
  if (prod && kind === 'bundle' && num(qty) >= 2 && num(price) > 0) {
    const save = num(qty) * sp - num(price);
    const profit = num(price) - num(qty) * Number(prod.buy_price);
    hint = save <= 0 ? ['bad', 'هيك العرض أغلى من السعر العادي'] : [profit < 0 ? 'bad' : 'ok', `الزبون بيوفّر ${money(save, cur)} · ${profit < 0 ? `وإنت بتخسر ${money(-profit, cur)}` : `وإنت لسا بتربح ${money(profit, cur)}`} بالـ${num(qty)} حبات`];
  } else if (prod && kind === 'second' && num(pct) > 0 && num(pct) <= 100) {
    const two = 2 * sp - sp * num(pct) / 100;
    const profit = two - 2 * Number(prod.buy_price);
    hint = [profit < 0 ? 'bad' : 'ok', `الحبتين بـ${money(two, cur)} · ${profit < 0 ? `بتخسر ${money(-profit, cur)}` : `بتربح ${money(profit, cur)}`}`];
  } else if (prod && kind === 'percent' && num(pct) > 0 && num(pct) <= 100) {
    const after = sp * (1 - num(pct) / 100);
    const profit = after - Number(prod.buy_price);
    hint = [profit < 0 ? 'bad' : 'ok', `بيصير بـ${money(after, cur)} · ${profit < 0 ? `بتخسر ${money(-profit, cur)} بالحبة` : `بتربح ${money(profit, cur)} بالحبة`}`];
  }

  async function save() {
    setErr(''); setOk('');
    if (!target) return setErr(kind === 'percent' ? 'اختار الصنف أو القسم' : 'اختار الصنف');
    if (kind !== 'percent' && target.type !== 'product') return setErr('هاد النوع على صنف واحد بس');
    if ((kind === 'bundle' || kind === 'second') && prod && isWeight(prod)) return setErr('هاد العرض للأصناف اللي بتنباع بالحبة');
    if (kind === 'bundle' && (num(qty) < 2 || !(num(price) > 0))) return setErr(W('اكتب كم حبة وبكم مع بعض'));
    if (kind === 'bundle' && prod && num(price) >= num(qty) * sp) return setErr('هيك العرض مش أرخص من السعر العادي، نزّل السعر');
    if (kind !== 'bundle' && !(num(pct) > 0 && num(pct) <= 100)) return setErr(num(pct) > 100 ? 'نسبة الخصم ما بتزيد عن 100' : 'اكتب نسبة الخصم');
    if (ends.trim() && !parseDate(ends)) return setErr(DATE_HINT);
    if (ends.trim() && new Date(parseDate(ends) + 'T23:59:59') < new Date()) return setErr('هاد التاريخ راح، اختار يوم جاي');
    setBusy(true);
    const row = {
      shop_id: shop.id, kind,
      product_id: target.type === 'product' ? target.id : null, category_id: target.type === 'category' ? target.id : null,
      qty: kind === 'bundle' ? Math.round(num(qty)) : null, bundle_price: kind === 'bundle' ? num(price) : null,
      percent: kind !== 'bundle' ? num(pct) : null, ends_on: parseDate(ends),
    };
    const { error } = await supabase.from('offers').insert(row);
    setBusy(false);
    if (error) return setErr(niceError(error));
    setOk('العرض اشتغل ✓'); setTarget(null); setQ(''); setPrice(''); setEnds('');
    load(); refresh();
  }
  useEffect(() => { setErr(''); if (target || q || price) setOk(''); }, [kind, target, q, price, pct, qty, ends]);
  const [stopping, setStopping] = useState(null);
  useEffect(() => { if (!stopping) return undefined; const t = setTimeout(() => setStopping(null), 5000); return () => clearTimeout(t); }, [stopping]);
  async function stop(o) {
    if (stopping !== o.id) return setStopping(o.id);
    await supabase.from('offers').update({ active: false }).eq('id', o.id);
    load(); refresh();
  }

  const title = (o) => {
    const n = o.product_id ? (byId[o.product_id] || {}).name || 'صنف' : `قسم ${catName(o.category_id)}`;
    if (o.kind === 'bundle') return `${n}: ${o.qty} بـ ${money(o.bundle_price, cur)}`;
    if (o.kind === 'second') return `${n}: ${offerLabel(o)}`;
    return `${offerLabel(o)} على ${n}`;
  };
  const badge = (o) => (o.kind === 'bundle' ? `${o.qty}=${Number(o.bundle_price)}` : o.kind === 'second' ? '½' : `${Number(o.percent)}%`);

  return (
    <Screen bg={C.page}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <BackButton onPress={close} />
        <T weight="bold" style={{ fontSize: 21, flex: 1 }} accessibilityRole="header">العروض</T>
      </View>

      <Box>
        <T weight="semibold" style={{ fontSize: 16 }}>شغّالة هلأ</T>
        {!list ? <ActivityIndicator color={C.accent} /> : list.length === 0 ? <T style={{ fontSize: 13, color: C.muted }}>ما في عروض شغّالة.</T> : list.map((o) => {
          const st = stats[o.id];
          const old = o.ends_on && new Date(o.ends_on + 'T23:59:59') < new Date();
          return (
            <View key={o.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.page, borderRadius: 16, padding: 12, opacity: old ? 0.6 : 1 }}>
              <View style={{ minWidth: 46, height: 46, paddingHorizontal: 4, borderRadius: 13, backgroundColor: C.greenSoft, alignItems: 'center', justifyContent: 'center' }}>
                <T weight="bold" style={{ fontSize: 12, color: C.green, writingDirection: 'ltr' }}>{badge(o)}</T>
              </View>
              <View style={{ flex: 1 }}>
                <T weight="semibold" style={{ fontSize: 14 }}>{title(o)}</T>
                <T style={{ fontSize: 12, color: C.muted }}>{old ? 'خلصت مدته' : o.ends_on ? `لـ ${longDate(o.ends_on)}` : 'بدون آخر تاريخ'}{st ? ` · انطبق ${st.uses} مرة · وفّر ${money(st.saved, cur)}` : ''}</T>
              </View>
              {isOwner ? <Pressable onPress={() => stop(o)} accessibilityRole="button" accessibilityLabel={`وقّف العرض ${title(o)}`} style={{ height: 38, paddingHorizontal: 12, borderRadius: 11, borderWidth: 1, borderColor: C.lineSoft, backgroundColor: '#fff', justifyContent: 'center' }}><T style={{ fontSize: 13, color: C.red }}>{stopping === o.id ? 'متأكد؟' : 'وقّف'}</T></Pressable> : null}
            </View>
          );
        })}
      </Box>

      {isOwner ? (
        <Box>
          <T weight="semibold" style={{ fontSize: 16 }}>عرض جديد</T>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {TYPES.map(([id, label, sub]) => {
              const on = kind === id;
              return (
                <Pressable key={id} onPress={() => { setKind(id); setOk(''); if (id !== 'percent' && target && target.type === 'category') setTarget(null); if (id === 'second') setPct('50'); if (id === 'percent') setPct('10'); }} accessibilityRole="radio" accessibilityState={{ checked: on }}
                  style={{ flex: 1, minHeight: 72, borderRadius: 16, borderWidth: 1.5, borderColor: on ? C.accent : C.lineSoft, backgroundColor: on ? C.accentSoft : '#fff', alignItems: 'center', justifyContent: 'center', gap: 2, padding: 6 }}>
                  <T weight="semibold" style={{ fontSize: 14, color: on ? C.accent : C.ink, textAlign: 'center' }}>{label}</T>
                  <T style={{ fontSize: 11, color: on ? C.accent : C.muted, textAlign: 'center' }}>{sub}</T>
                </Pressable>
              );
            })}
          </View>

          <T weight="medium" style={{ fontSize: 13 }}>{kind === 'percent' ? 'على أي صنف أو قسم؟' : 'على أي صنف؟'}</T>
          {target ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.accentSoft, borderRadius: 14, padding: 12 }}>
              <T weight="semibold" style={{ flex: 1, fontSize: 15, color: C.accent }}>{target.type === 'category' ? `قسم ${target.name}` : target.name}{prod ? ` · ${money(sp, cur)}` : ''}</T>
              <Pressable onPress={() => setTarget(null)} accessibilityRole="button" style={{ minHeight: 44, paddingHorizontal: 10, marginVertical: -12, justifyContent: 'center' }}><T style={{ fontSize: 13, color: C.accent }}>غيّر</T></Pressable>
            </View>
          ) : (
            <>
              <TextInput value={q} onChangeText={setQ} placeholder="اكتب اسم الصنف" placeholderTextColor="#94A3B8" accessibilityLabel="اسم الصنف"
                style={{ height: 50, borderRadius: 14, borderWidth: 1, borderColor: C.line, paddingHorizontal: 14, fontFamily: F.regular, fontSize: 15, color: C.ink, textAlign: 'right', outlineStyle: 'none' }} />
              {matches.map((p) => (
                <Pressable key={p.id} onPress={() => { setTarget({ type: 'product', id: p.id, name: p.name }); setQ(''); }} accessibilityRole="button" style={{ flexDirection: 'row', paddingVertical: 8, gap: 10 }}>
                  <T style={{ flex: 1, fontSize: 14 }}>{p.name}</T><T style={{ fontSize: 14, color: C.muted }}>{money(p.sell_price, cur)}</T>
                </Pressable>
              ))}
              {kind === 'percent' && categories.length ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {categories.map((c) => (
                    <Pressable key={c.id} onPress={() => setTarget({ type: 'category', id: c.id, name: c.name })} accessibilityRole="button" style={{ paddingHorizontal: 12, height: 36, borderRadius: 99, borderWidth: 1, borderColor: C.lineSoft, justifyContent: 'center' }}>
                      <T style={{ fontSize: 13 }}>قسم {c.name}</T>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </>
          )}

          {kind === 'bundle' ? (
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}><Field label={W('كم حبة؟')} value={qty} onChangeText={setQty} ltr keyboardType="number-pad" /></View>
              <View style={{ flex: 1 }}><Field label="بكم مع بعض؟" value={price} onChangeText={setPrice} ltr keyboardType="decimal-pad" /></View>
            </View>
          ) : (
            <Field label={kind === 'second' ? W('خصم كم % على الحبة التانية؟') : 'كم % الخصم؟'} value={pct} onChangeText={setPct} ltr keyboardType="decimal-pad" />
          )}
          {hint ? <Notice kind={hint[0] === 'ok' ? 'ok' : 'error'} text={W(hint[1])} /> : null}
          <Field label="لحد إمتى؟ (اختياري)" value={ends} onChangeText={setEnds} placeholder={showDate(new Date(Date.now() + 7 * 86400000).toISOString())} ltr keyboardType="numbers-and-punctuation" />
          <Notice text={err} />
          <Notice kind="ok" text={ok} />
          <Button title="شغّل العرض" onPress={save} loading={busy} />
          <T style={{ fontSize: 12, color: C.muted, textAlign: 'center' }}>الكاشير ما بيعمل إشي: العرض بينحسب لحاله بالفاتورة</T>
        </Box>
      ) : null}
    </Screen>
  );
}
