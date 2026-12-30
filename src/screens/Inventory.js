import React, { useEffect, useMemo, useState } from 'react';
import { View, Pressable, ScrollView } from 'react-native';
import { C, F, T, Screen, BackButton, Title, Field, Button, Notice, Svg, Path, useClear } from '../ui';
import { supabase, niceError } from '../supabase';
import { useShop, money, num, stockState, expiringSoon, count, isWeight, fmtQty, kg, liveOffers, offerLabel } from '../store';
import { BarcodeScanner, ScanButton } from '../Scanner';
import { feat } from '../features';
import { TextInput } from '../Input';
import { best, norm, has, latin, parseDate, showDate, longDate, DATE_HINT, initial } from '../text';

const I = ({ d, size = 20, color = C.accent, w = 1.8 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round"><Path d={d} /></Svg>
);
const SEARCH = 'M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-3.5-3.5';

export function SearchBox({ value, onChangeText, placeholder }) {
  return (
    <View style={{ height: 50, borderRadius: 16, backgroundColor: '#fff', borderWidth: 1, borderColor: C.lineSoft, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 10 }}>
      <I d={SEARCH} color={C.muted} />
      <TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor="#94A3B8" accessibilityLabel={placeholder}
        style={{ flex: 1, fontFamily: F.regular, fontSize: 15, color: C.ink, textAlign: 'right', writingDirection: 'rtl', outlineStyle: 'none', height: '100%' }} />
    </View>
  );
}

export function Chips({ items, value, onChange, wrap }) {
  return (
    <ScrollView horizontal={!wrap} showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, ...(wrap ? { overflow: 'visible' } : {}) }} contentContainerStyle={wrap ? { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } : { gap: 8 }}>
      {items.map(([id, label]) => {
        const on = id === value;
        return (
          <Pressable key={id} onPress={() => onChange(id)} accessibilityRole="button" accessibilityState={{ selected: on }}
            style={{ height: 36, paddingHorizontal: 14, borderRadius: 99, justifyContent: 'center', backgroundColor: on ? C.brand : '#fff', borderWidth: on ? 0 : 1, borderColor: C.lineSoft }}>
            <T weight="medium" style={{ fontSize: 13, color: on ? '#fff' : C.ink }}>{label}</T>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const TAG = { ok: [C.greenSoft, C.green], low: ['#FFF7ED', '#C2410C'], out: [C.redSoft, C.red] };

// الميزان مأجّل لمرحلة الذكاء الاصطناعي
const SCALE_ON = false;

export function Inventory({ openItem, openReceive, initialFilter, openOffers }) {
  const { products, can, cur, isOwner, shop, offers } = useShop();
  const live = liveOffers(offers);
  const offerOf = (p) => live.find((o) => o.product_id === p.id || (!o.product_id && o.category_id && o.category_id === p.category_id));
  const daysLeft = (p) => Math.ceil((new Date(p.expiry_date + 'T00:00:00') - new Date()) / 86400000);
  const [q, setQ] = useState('');
  const [scan, setScan] = useState(false);
  const [f, setF] = useState(initialFilter === 'expiring' ? 'exp' : initialFilter === 'low' ? 'low' : 'all');
  const low = products.filter((p) => stockState(p) !== 'ok').length;
  const value = products.reduce((a, p) => a + Math.max(0, Number(p.qty)) * Number(p.buy_price), 0);
  const list = useMemo(() => {
    const s = q.trim();
    return best(products.filter((p) => {
      if (s && !(has(p.name, s) || (p.barcode || '') === s || (p.pack_barcode || '') === s || (p.variants || []).some((v) => v.barcode === s))) return false;
      if (f === 'low') return stockState(p) === 'low';
      if (f === 'out') return stockState(p) === 'out';
      if (f === 'exp') return expiringSoon(p);
      return true;
    }), s);
  }, [products, q, f]);

  return (
    <Screen bg={C.page}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <T weight="semibold" style={{ fontSize: 22 }} accessibilityRole="header">البضاعة</T>
          <T style={{ fontSize: 13, color: C.muted }}>كل اللي عندك بالمحل بمكان واحد</T>
        </View>
        {can('stock') && products.length > 5 ? (
          <Pressable onPress={() => openItem(null)} accessibilityRole="button" style={{ height: 44, paddingHorizontal: 14, borderRadius: 14, backgroundColor: C.brand, justifyContent: 'center' }}><T weight="semibold" style={{ fontSize: 14, color: '#fff' }}>+ صنف جديد</T></Pressable>
        ) : null}
      </View>
      {shop.shop_type === 'market' && can('stock') ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Pressable onPress={openReceive} accessibilityRole="button" style={{ flex: 1, height: 52, borderRadius: 16, backgroundColor: '#fff', borderWidth: 1, borderColor: C.lineSoft, alignItems: 'center', justifyContent: 'center' }}><T weight="medium" style={{ fontSize: 14 }}>استلام بضاعة</T></Pressable>
          {openOffers ? <Pressable onPress={openOffers} accessibilityRole="button" style={{ flex: 1, height: 52, borderRadius: 16, backgroundColor: '#fff', borderWidth: 1, borderColor: C.lineSoft, alignItems: 'center', justifyContent: 'center' }}><T weight="medium" style={{ fontSize: 14, color: C.green }}>العروض{live.length ? ` (${live.length})` : ''}</T></Pressable> : null}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Stat label="عدد الأصناف" value={String(products.length)} />
        {isOwner || can('reports') ? <Stat label="قيمة البضاعة" value={money(value, cur)} /> : null}
        <Stat label="قربت تخلص" value={low === 0 ? 'ولا صنف' : count(low, 'صنف واحد', 'صنفين', 'أصناف', 'صنف')} warn />
      </View>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <View style={{ flex: 1 }}><SearchBox value={q} onChangeText={setQ} placeholder="دوّر على صنف أو باركود…" /></View>
        <ScanButton onPress={() => setScan(true)} label="دوّر بالكاميرا" />
      </View>
      {scan ? <BarcodeScanner title="دوّر على صنف" onCode={(c) => setQ(c)} onClose={() => setScan(false)} /> : null}
      <Chips value={f} onChange={setF} items={[['all', 'الكل'], ['low', 'قربت تخلص'], ['out', 'خلصت'], ['exp', 'قريبة تنتهي']]} />
      <View style={{ backgroundColor: '#fff', borderRadius: 22, paddingHorizontal: 16 }}>
        {list.length === 0 ? (
          <T style={{ textAlign: 'center', color: C.muted, paddingVertical: 28 }}>{products.length ? 'ما في أصناف هون' : 'لسا ما ضفت بضاعة. ابلش بأول صنف 👇'}</T>
        ) : list.map((p, i) => {
          const st = stockState(p);
          return (
            <Pressable key={p.id} onPress={() => can('stock') && openItem(p)} accessibilityRole="button"
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: i < list.length - 1 ? 1 : 0, borderBottomColor: '#EEF1F6' }}>
              <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: C.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
                <T weight="semibold" style={{ color: C.accent, fontSize: 15 }}>{initial(p.name)}</T>
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <T weight="medium" style={{ fontSize: 14 }}>{p.name}</T>
                <T style={{ fontSize: 12, color: C.muted }}>سعر البيع {money(p.sell_price, cur)}{isWeight(p) ? ' للكيلو' : ''}{p.pack_size ? ` · كرتونة ${Number(p.pack_size)}` : ''}</T>
                {p.has_variants && (p.variants || []).length ? <T style={{ fontSize: 12, color: C.muted }} numberOfLines={1}>{'المقاسات: ' + p.variants.map((v) => `\u2066${v.name} (${Number(v.qty)})\u2069`).join('، ')}</T> : null}
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4, maxWidth: '42%' }}>
                <View style={{ backgroundColor: TAG[st][0], borderRadius: 13, paddingHorizontal: 10, paddingVertical: 4 }}>
                  <T weight="semibold" style={{ fontSize: 12, color: TAG[st][1] }}>{st === 'out' ? 'خلص' : `باقي ${fmtQty(p, p.qty)}`}</T>
                </View>
                {expiringSoon(p) ? <T style={{ fontSize: 11, color: C.red }}>{daysLeft(p) < 0 ? 'انتهت صلاحيته' : daysLeft(p) === 0 ? 'بتنتهي اليوم' : `بتنتهي بعد ${daysLeft(p)} ${daysLeft(p) <= 10 ? 'أيام' : 'يوم'}`}</T> : null}
                {st === 'out' && shop.shop_type === 'market' ? <T style={{ fontSize: 11, color: '#B45309' }}>اطلب من المورد</T> : null}
                {offerOf(p) ? <T style={{ fontSize: 11, color: C.green }}>عليه عرض {offerLabel(offerOf(p))}</T> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
      {can('stock') ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}><Button title="+ صنف جديد" onPress={() => openItem(null)} /></View>
          {products.length ? <View style={{ flex: 1 }}><Button title="استلام بضاعة" kind="secondary" onPress={openReceive} /></View> : null}
        </View>
      ) : null}
    </Screen>
  );
}

function Stat({ label, value, warn }) {
  return (
    <View style={{ flex: 1, backgroundColor: warn ? '#FFF7ED' : '#fff', borderRadius: 16, paddingVertical: 12, paddingHorizontal: 10, gap: 4 }}>
      <T style={{ fontSize: 12, color: warn ? '#9A3412' : C.muted }}>{label}</T>
      <T weight="semibold" style={{ fontSize: value.length > 9 ? 13 : value.length > 7 ? 14 : 16, lineHeight: 24, color: warn ? '#C2410C' : C.ink }}>{value}</T>
    </View>
  );
}

let draft = null; // صنف جديد انكتب نصه وراح التاجر على شاشة تانية
export function ItemEditor({ item, close: close0, name0 = '' }) {
  const { shop, categories, refresh, cur } = useShop();
  const d0 = !item && !name0 && draft && draft.shop === shop.id ? draft : {};
  const close = (id) => { if (!item) draft = null; close0(id); };
  const F_ = feat(shop);
  const [quick, setQuick] = useState(!!(item && item.quick));
  const [alertDays, setAlertDays] = useState(String(item && item.expiry_alert_days ? item.expiry_alert_days : 7));
  const [name, setName] = useState(item ? item.name : d0.name || name0);
  const [barcode, setBarcode] = useState(item ? item.barcode || '' : d0.barcode || '');
  const [cat, setCat] = useState(item && item.category_id ? (categories.find((c) => c.id === item.category_id) || {}).name || '' : d0.cat || '');
  const buy0 = item ? String(Math.round(Number(item.buy_price) * 100) / 100) : '';
  const [buy, setBuy] = useState(item ? buy0 : d0.buy || '');
  const [sell, setSell] = useState(item ? String(Number(item.sell_price)) : d0.sell || '');
  const [qty, setQty] = useState(item ? Number(item.qty) : d0.qty || 0);
  useEffect(() => { if (!item) draft = name || barcode || buy || sell ? { shop: shop.id, name, barcode, cat, buy, sell, qty } : null; }, [name, barcode, cat, buy, sell, qty]);
  const [byWeight, setByWeight] = useState(!!(item && item.sell_by === 'weight'));
  const [hasPack, setHasPack] = useState(!!(item && item.pack_size));
  const [packSize, setPackSize] = useState(item && item.pack_size ? String(Number(item.pack_size)) : '');
  const [packPrice, setPackPrice] = useState(item && item.pack_price != null ? String(Number(item.pack_price)) : '');
  const [packBarcode, setPackBarcode] = useState(item ? item.pack_barcode || '' : '');
  const r2 = (x) => String(Math.round(x * 100) / 100);
  const [packBuy, setPackBuy] = useState(item && item.pack_size && Number(item.buy_price) > 0 ? r2(Number(item.buy_price) * Number(item.pack_size)) : '');
  // سعر شراء الكرتونة ← سعر شراء الحبة لحاله
  const onPackBuy = (v) => { setPackBuy(v); if (num(packSize) > 1 && num(v) > 0) setBuy(r2(num(v) / num(packSize))); };
  const onPackSize = (v) => { setPackSize(v); if (num(v) > 1 && num(packBuy) > 0) setBuy(r2(num(packBuy) / num(v))); };
  const onBuy = (v) => { setBuy(v); if (hasPack && num(packSize) > 1 && packBuy.trim()) setPackBuy(num(v) > 0 ? r2(num(v) * num(packSize)) : ''); };
  const autoBuy = hasPack && num(packSize) > 1 && num(packBuy) > 0 && buy === r2(num(packBuy) / num(packSize));
  const clothes = shop.shop_type === 'clothes';
  const [hasSizes, setHasSizes] = useState(item ? !!item.has_variants : clothes);
  const [sizes, setSizes] = useState(item && item.variants ? item.variants.map((v) => ({ id: v.id, name: v.name, qty: Number(v.qty), series: Number(v.series_qty || 1), barcode: v.barcode || '' })) : (!item && shop.shop_type === 'clothes' ? ['36', '38', '40', '42', '44', '46', '48', '50'].map((n) => ({ name: n, qty: 0, series: 1, barcode: '' })) : []));
  const [sureDel, setSureDel] = useState(false);
  const [scanFor, setScanFor] = useState(null); // 'pack' أو رقم المقاس
  const [scaleCode, setScaleCode] = useState(item ? item.scale_code || '' : '');
  const [alertQty, setAlertQty] = useState(item ? String(Number(item.alert_qty)) : '5');
  const [hasExp, setHasExp] = useState(!!(item && item.expiry_date));
  const [exp, setExp] = useState(item && item.expiry_date ? showDate(item.expiry_date) : '');
  const [err, setErr] = useState('');
  const [scan, setScan] = useState(false);
  const { products: allProducts } = useShop();
  const owner = (c) => (c ? allProducts.find((p) => (!item || p.id !== item.id) && (p.barcode === c || p.pack_barcode === c || (p.variants || []).some((v) => v.barcode === c))) : null);
  const code = latin(barcode).trim(); const packCode = hasPack && !hasSizes ? latin(packBarcode).trim() : '';
  const dup = owner(code); const packDup = owner(packCode);
  const twin = name.trim() && !(item && norm(item.name) === norm(name)) ? allProducts.find((p) => (!item || p.id !== item.id) && norm(p.name) === norm(name)) : null;
  const [sameOk, setSameOk] = useState(false);
  useEffect(() => { setSameOk(false); }, [name]);
  useClear(setErr, [name, barcode, buy, sell, qty, packSize, packBarcode, exp, hasExp]);
  const [busy, setBusy] = useState(false);

  const profit = num(sell) - num(buy);
  const pct = num(buy) > 0 ? Math.round((profit / num(buy)) * 100) : null;

  async function save() {
    setErr('');
    if (!name.trim()) return setErr('اكتب اسم الصنف');
    if (num(sell) <= 0) return setErr('اكتب سعر البيع');
    // نفس الباركود على صنفين: القارئ بيبيع واحد منهم بس، والتاني بينباع بسعر غلط
    if (dup && !(item && item.barcode === code)) return setErr(`هاد الباركود مسجّل على «${dup.name}». امسح باركود تاني أو عدّل الصنف القديم.`);
    if (packDup && !(item && item.pack_barcode === packCode)) return setErr(`باركود الكرتونة مسجّل على «${packDup.name}»`);
    if (packCode && packCode === code) return setErr('باركود الكرتونة لازم يكون غير باركود الحبة');
    if (twin && !sameOk) { setSameOk(true); return setErr(`عندك صنف اسمه «${twin.name}» من قبل. إذا هاد غيره اكبس «احفظ الصنف» كمان مرة.`); }
    if (hasExp && !hasSizes && !parseDate(exp)) return setErr(DATE_HINT);
    if (hasPack && !(num(packSize) > 1)) return setErr('اكتب كم حبة بالكرتونة (أكتر من 1)');
    const sz = sizes.map((z) => ({ ...z, name: z.name.trim() })).filter((z) => z.name);
    if (hasSizes && !sz.length) return setErr('ضيف مقاس واحد على الأقل');
    if (hasSizes && new Set(sz.map((z) => z.name)).size !== sz.length) return setErr('في مقاس مكرر');
    setBusy(true);
    try {
      let category_id = null;
      const cn = cat.trim();
      if (cn) {
        const found = categories.find((c) => c.name === cn);
        if (found) category_id = found.id;
        else {
          const { data, error } = await supabase.from('categories').insert({ shop_id: shop.id, name: cn }).select().single();
          if (error) throw error;
          category_id = data.id;
        }
      }
      const row = {
        shop_id: shop.id, name: name.trim(), barcode: latin(barcode).trim() || null, category_id,
        buy_price: autoBuy && !hasSizes ? Math.round((num(packBuy) / num(packSize)) * 10000) / 10000 : item && buy === buy0 ? Number(item.buy_price) : num(buy), sell_price: num(sell), alert_qty: num(alertQty), expiry_date: hasExp && !hasSizes ? parseDate(exp) : null, quick, expiry_alert_days: Number(alertDays) || 7,
        sell_by: byWeight && !hasSizes ? 'weight' : 'piece',
        pack_size: hasPack && !hasSizes ? num(packSize) : null,
        pack_price: hasPack && !hasSizes && F_.packSell && packPrice.trim() ? num(packPrice) : null,
        pack_barcode: hasPack && !hasSizes ? latin(packBarcode).trim() || null : null,
        has_variants: hasSizes,
        scale_code: byWeight && !hasSizes && scaleCode.trim() ? String(Number(scaleCode.trim())) : null,
      };
      if (!hasSizes) row.qty = qty;
      const res = item
        ? await supabase.from('products').update(row).eq('id', item.id).select().single()
        : await supabase.from('products').insert({ ...row, qty: hasSizes ? 0 : qty }).select().single();
      if (res.error) throw res.error;
      const pid = res.data.id;
      if (hasSizes) {
        // المقاسات: عدّل الموجود، ضيف الجديد، وخبّي اللي انشال
        const keep = sz.filter((z) => z.id).map((z) => z.id);
        const gone = ((item && item.variants) || []).filter((v) => !keep.includes(v.id)).map((v) => v.id);
        if (gone.length) { const r = await supabase.from('product_variants').update({ active: false }).in('id', gone); if (r.error) throw r.error; }
        for (let i = 0; i < sz.length; i++) {
          const z = sz[i];
          const v = { shop_id: shop.id, product_id: pid, name: z.name, qty: Math.max(0, num(z.qty)), series_qty: Math.max(0, Math.round(num(z.series))), barcode: z.barcode.trim() || null, sort: i };
          const r = z.id ? await supabase.from('product_variants').update(v).eq('id', z.id) : await supabase.from('product_variants').insert(v);
          if (r.error) throw r.error;
        }
      } else if (item && item.has_variants) {
        const r = await supabase.from('product_variants').update({ active: false }).eq('product_id', pid);
        if (r.error) throw r.error;
        const r2 = await supabase.from('products').update({ qty }).eq('id', pid);
        if (r2.error) throw r2.error;
      }
      await refresh();
      close(pid);
    } catch (e) {
      setErr(niceError(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!sureDel) return setSureDel(true);
    setBusy(true);
    const { error } = await supabase.from('products').update({ active: false }).eq('id', item.id);
    setBusy(false);
    if (error) return setErr(niceError(error));
    await refresh();
    close();
  }

  return (
    <Screen bg={C.page}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <BackButton onPress={close} />
        <T weight="semibold" style={{ fontSize: 22 }} accessibilityRole="header">{item ? 'عدّل الصنف' : 'صنف جديد'}</T>
      </View>
      <Card>
        <Field label="اسم الصنف" value={name} onChangeText={setName} placeholder={clothes ? 'مثلاً: عباية سادة' : 'مثلاً: تونة'} autoCapitalize="sentences" />
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}><Field label="الباركود (اختياري)" value={barcode} onChangeText={setBarcode} placeholder="امسحه أو اكتبه" ltr keyboardType="number-pad" /></View>
          <ScanButton onPress={() => setScan(true)} label="امسح باركود الصنف بالكاميرا" size={52} />
        </View>
        {dup ? <T style={{ fontSize: 12, color: '#B45309', marginTop: -6 }}>انتبه: هاد الباركود مسجّل على «{dup.name}»</T> : null}
        {scan ? <BarcodeScanner title="امسح باركود الصنف" onCode={(c) => setBarcode(c)} onClose={() => setScan(false)} /> : null}
        <View style={{ gap: 8 }}>
          <Field label="القسم (اختياري)" value={cat} onChangeText={setCat} placeholder="مثلاً: معلبات" autoCapitalize="sentences" />
          {categories.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {categories.map((c) => (
                <Pressable key={c.id} onPress={() => setCat(c.name)} style={{ paddingHorizontal: 12, height: 32, borderRadius: 99, justifyContent: 'center', backgroundColor: cat === c.name ? C.brand : C.accentSoft }}>
                  <T style={{ fontSize: 12, color: cat === c.name ? '#fff' : C.accent }}>{c.name}</T>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      </Card>
      <Card title="كيف بتبيعه؟">
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {[['piece', 'بالحبة', 'علب، أكياس، قطع'], ['weight', 'بالوزن', 'مكسرات، بهارات، خضرة'], ['sizes', 'بالمقاسات', 'ملابس، أحذية']].filter(([k]) => (k !== 'sizes' || F_.sizes || hasSizes) && (k !== 'weight' || F_.weight || byWeight)).map(([k, t, d]) => {
            const on = k === 'sizes' ? hasSizes : k === 'weight' ? byWeight && !hasSizes : !byWeight && !hasSizes;
            return (
              <Pressable key={k} onPress={() => { setHasSizes(k === 'sizes'); setByWeight(k === 'weight'); if (k === 'sizes' && !sizes.length) setSizes(range(36, 50, 2).map((n) => ({ name: n, qty: 0, series: 1, barcode: '' }))); }}
                accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={t}
                style={{ flex: 1, borderRadius: 14, borderWidth: 1.5, borderColor: on ? C.accent : C.lineSoft, backgroundColor: on ? C.accentTint : '#fff', padding: 10, gap: 2, alignItems: 'center' }}>
                <T weight="semibold" style={{ fontSize: 14, color: on ? C.accent : C.ink }}>{t}</T>
                <T style={{ fontSize: 11, color: C.muted, textAlign: 'center' }}>{d}</T>
              </Pressable>
            );
          })}
        </View>
        {byWeight && !hasSizes && SCALE_ON && shop.scale_mode ? (
          <Field label="رقم الصنف على الميزان" value={scaleCode} onChangeText={(t) => setScaleCode(t.replace(/\D/g, ''))} placeholder="مثلاً 12" ltr keyboardType="number-pad" />
        ) : null}
        {byWeight && !hasSizes && SCALE_ON && shop.scale_mode && scaleCode.trim() && allProducts.some((p) => p.scale_code && Number(p.scale_code) === Number(scaleCode) && (!item || p.id !== item.id)) ? (
          <T style={{ fontSize: 12, color: '#B45309', marginTop: -6 }}>انتبه: هاد الرقم مسجّل على صنف تاني</T>
        ) : null}
        {!hasSizes ? (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <T style={{ fontSize: 14 }}>{F_.packSell ? 'بيجي بالكرتونة؟' : 'بتشتريه بالكرتونة؟'}</T>
                <T style={{ fontSize: 12, color: C.muted }}>{F_.packSell ? 'بتقدر تبيع حبة أو كرتونة كاملة' : 'منحسبلك سعر الحبة لحاله'}</T>
              </View>
              <Toggle on={hasPack} onPress={() => setHasPack(!hasPack)} label={F_.packSell ? 'بيجي بالكرتونة' : 'بتشتريه بالكرتونة'} />
            </View>
            {hasPack ? (
              <>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ flex: 1 }}><Field label={byWeight ? 'كم كيلو بالكرتونة' : 'كم حبة بالكرتونة'} value={packSize} onChangeText={onPackSize} placeholder="12" ltr keyboardType="decimal-pad" /></View>
                  <View style={{ flex: 1 }}><Field label="اشتريتها بكم؟" value={packBuy} onChangeText={onPackBuy} placeholder="مثلاً 80" ltr keyboardType="decimal-pad" /></View>
                </View>
                {num(packSize) > 1 && num(packBuy) > 0 ? (
                  <View style={{ backgroundColor: C.greenSoft, borderRadius: 12, padding: 10, marginTop: -4 }}>
                    <T style={{ fontSize: 13, color: '#166534' }}>{byWeight ? 'الكيلو' : 'الحبة'} عليك {money(num(packBuy) / num(packSize), cur)} (انحسبت لحالها)</T>
                  </View>
                ) : null}
 {F_.packSell ? <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ flex: 1 }}><Field label="بتبيع الكرتونة كاملة بكم؟ (اختياري)" value={packPrice} onChangeText={setPackPrice} placeholder={num(packSize) > 1 && num(sell) > 0 ? String(Math.round(num(packSize) * num(sell) * 100) / 100) : '0'} ltr keyboardType="decimal-pad" /></View>
                </View> : null}
                <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-end' }}>
                  <View style={{ flex: 1 }}><Field label="باركود الكرتونة (اختياري)" value={packBarcode} onChangeText={setPackBarcode} placeholder="امسحه أو اكتبه" ltr /></View>
                  <ScanButton onPress={() => setScanFor('pack')} label="امسح باركود الكرتونة" size={52} />
                </View>
                {F_.packSell && num(packSize) > 1 && num(sell) > 0 && packPrice.trim() && num(packPrice) < num(packSize) * num(sell) ? (
                  <T style={{ fontSize: 12, color: C.muted, marginTop: -6 }}>الكرتونة أرخص من الحبات بـ {money(num(packSize) * num(sell) - num(packPrice), cur)}</T>
                ) : null}
              </>
            ) : null}
          </>
        ) : (
          <SizesEditor sizes={sizes} setSizes={setSizes} onScan={(i) => setScanFor(i)} />
        )}
        {scanFor !== null ? <BarcodeScanner title={scanFor === 'pack' ? 'امسح باركود الكرتونة' : 'امسح باركود المقاس'}
          onCode={(c) => { if (scanFor === 'pack') setPackBarcode(c); else setSizes((l) => l.map((z, i) => (i === scanFor ? { ...z, barcode: c } : z))); }} onClose={() => setScanFor(null)} /> : null}
      </Card>
      <Card title="السعر">
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}><Field label={byWeight && !hasSizes ? 'سعر شراء الكيلو' : (hasPack && !hasSizes ? 'سعر شراء الحبة' : 'سعر الشراء')} value={buy} onChangeText={onBuy} placeholder="0" ltr keyboardType="decimal-pad" /></View>
          <View style={{ flex: 1 }}><Field label={byWeight && !hasSizes ? 'سعر بيع الكيلو' : 'سعر البيع'} value={sell} onChangeText={setSell} placeholder="0" ltr keyboardType="decimal-pad" /></View>
        </View>
        {num(sell) > 0 && !(num(buy) > 0) ? (
          <View style={{ backgroundColor: C.page, borderRadius: 14, padding: 12 }}>
            <T style={{ fontSize: 13, color: C.muted, lineHeight: 20 }}>اكتب سعر الشراء عشان نحسبلك الربح. أو بينحسب لحاله أول ما تعمل «استلام بضاعة».</T>
          </View>
        ) : num(sell) > 0 ? (
          <View style={{ backgroundColor: profit >= 0 ? C.greenSoft : C.redSoft, borderRadius: 14, padding: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <T style={{ fontSize: 13, color: profit >= 0 ? '#166534' : C.red }}>{profit >= 0 ? (byWeight && !hasSizes ? 'ربحك بكل كيلو' : 'ربحك بكل قطعة') : (byWeight && !hasSizes ? 'بتخسر بكل كيلو' : 'بتخسر بكل قطعة')}</T>
            <T weight="bold" style={{ fontSize: 17, color: profit >= 0 ? C.green : C.red }}>{money(Math.abs(profit), cur)}{pct !== null ? ` · ${pct}%` : ''}</T>
          </View>
        ) : null}
      </Card>
      <Card title="الكمية">
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <T style={{ fontSize: 14 }}>{hasSizes ? 'الكمية الموجودة' : byWeight ? 'الكمية الموجودة (كيلو)' : 'الكمية الموجودة (حبة)'}</T>
          {hasSizes ? <T weight="semibold">{count(sizes.reduce((a, z) => a + num(z.qty), 0), 'قطعة وحدة', 'قطعتين', 'قطع', 'قطعة')} (مجموع المقاسات)</T> : <Stepper value={qty} onChange={setQty} />}
        </View>
        {hasPack && !hasSizes && num(packSize) > 1 && qty >= num(packSize) ? <T style={{ fontSize: 12, color: C.muted, marginTop: -6 }}>يعني {(fmtQty({ pack_size: num(packSize), sell_by: 'piece' }, qty).match(/\((.*)\)/) || [, ''])[1]}</T> : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <T style={{ fontSize: 14, flex: 1 }}>نبهني لما توصل الكمية لـ</T>
          <TextInput value={alertQty} onChangeText={(t) => setAlertQty(t.replace(/\D/g, ''))} keyboardType="number-pad" accessibilityLabel="حد التنبيه"
            style={{ width: 64, height: 44, borderRadius: 12, borderWidth: 1, borderColor: C.line, textAlign: 'center', fontFamily: F.semibold, fontSize: 16, color: C.ink, backgroundColor: '#fff', outlineStyle: 'none' }} />
        </View>
        {!hasSizes ? <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <T style={{ fontSize: 14 }}>إله تاريخ انتهاء؟</T>
            <T style={{ fontSize: 12, color: C.muted }}>بنبهك بالرئيسية قبل ما يخرب</T>
          </View>
          <Toggle on={hasExp} onPress={() => setHasExp(!hasExp)} label="تاريخ انتهاء" />
        </View> : null}
        {hasExp && !hasSizes ? <Field label="تاريخ الانتهاء" value={exp} onChangeText={setExp} placeholder="15/6/2027" ltr keyboardType="numbers-and-punctuation" /> : null}
        {hasExp && !hasSizes && parseDate(exp) ? <T style={{ fontSize: 13, color: C.green, marginTop: -6 }}>بينتهي {longDate(parseDate(exp))}</T> : null}
        {hasExp && !hasSizes ? (
          <View style={{ gap: 6 }}>
            <T style={{ fontSize: 13 }}>نبّهني قبل</T>
            <Chips items={[['3', '3 أيام'], ['7', 'أسبوع'], ['14', 'أسبوعين'], ['30', 'شهر']]} value={alertDays} onChange={setAlertDays} />
          </View>
        ) : null}
      </Card>
      {F_.market && !hasSizes ? (
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <T weight="semibold" style={{ fontSize: 15 }}>زر سريع بشاشة البيع</T>
              <T style={{ fontSize: 12, color: C.muted }}>للأشياء اللي ما عليها باركود أو بتنباع كتير، زي الخبز والخضرة</T>
            </View>
            <Toggle on={quick} onPress={() => setQuick(!quick)} label="زر سريع بشاشة البيع" />
          </View>
        </Card>
      ) : null}
      <Notice text={err} />
      <Button title="احفظ الصنف" onPress={save} loading={busy} />
      {item ? <Button title={sureDel ? 'متأكد؟ اكبس مرة تانية للحذف' : 'احذف الصنف'} kind="danger" onPress={remove} disabled={busy} /> : null}
      {item && sureDel ? <T style={{ fontSize: 12, color: C.red, textAlign: 'center' }}>الصنف بيختفي من البضاعة والكاشير، بس الفواتير القديمة بتضل زي ما هي.</T> : null}
    </Screen>
  );
}

const range = (a, b, st = 1) => Array.from({ length: Math.floor((b - a) / st) + 1 }, (_, i) => String(a + i * st));
const PRESETS = [['من 36 لـ50', range(36, 50, 2)], ['من 36 لـ50 (كل رقم)', range(36, 50)], ['S M L XL', ['S', 'M', 'L', 'XL']], ['من M لـ3XL', ['M', 'L', 'XL', '2XL', '3XL']], ['أعمار من 2 لـ12', range(2, 12, 2)]];

function SizesEditor({ sizes, setSizes, onScan }) {
  const [extra, setExtra] = useState('');
  const addExtra = () => {
    const names = extra.split(/[\s,،]+/).map((x) => x.trim()).filter(Boolean);
    const have = sizes.map((z) => z.name.trim());
    const add = names.filter((n, i) => !have.includes(n) && names.indexOf(n) === i);
    if (add.length) setSizes((l) => [...l, ...add.map((n) => ({ name: n, qty: 0, series: 1, barcode: '' }))]);
    setExtra('');
  };
  const set = (i, k, v) => setSizes((l) => l.map((z, j) => (j === i ? { ...z, [k]: v } : z)));
  const box = { height: 40, minWidth: 0, width: 0, borderRadius: 10, borderWidth: 1, borderColor: C.line, textAlign: 'center', fontFamily: F.medium, fontSize: 14, color: C.ink, backgroundColor: '#fff', outlineStyle: 'none' };
  const series = sizes.reduce((a, z) => a + num(z.series), 0);
  return (
    <View style={{ gap: 10 }}>
      <T style={{ fontSize: 12, color: C.muted }}>اختار مقاسات جاهزة أو اكتبهم بإيدك:</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {PRESETS.map(([t, list]) => (
          <Pressable key={t} onPress={() => setSizes(list.map((n) => ({ name: n, qty: 0, series: 1, barcode: '' })))} accessibilityRole="button"
            style={{ paddingHorizontal: 12, height: 32, borderRadius: 99, justifyContent: 'center', backgroundColor: C.accentSoft }}>
            <T style={{ fontSize: 12, color: C.accent }}>{t}</T>
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 6, paddingHorizontal: 2 }}>
        <T style={{ flex: 1.1, fontSize: 11, color: C.muted, textAlign: 'center' }}>المقاس</T>
        <T style={{ flex: 1, fontSize: 11, color: C.muted, textAlign: 'center' }}>الموجود</T>
        <T style={{ flex: 1, fontSize: 11, color: C.muted, textAlign: 'center' }}>كم بالسيري</T>
        <View style={{ width: 80 }} />
      </View>
      {sizes.map((z, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
          <TextInput value={z.name} onChangeText={(t) => set(i, 'name', t)} placeholder="M" accessibilityLabel={`اسم المقاس ${i + 1}`} style={[box, { flex: 1.1 }]} />
          <TextInput value={String(z.qty)} onChangeText={(t) => set(i, 'qty', t.replace(/\D/g, ''))} keyboardType="number-pad" selectTextOnFocus accessibilityLabel={`الموجود من ${z.name || 'المقاس'}`} style={[box, { flex: 1 }]} />
          <TextInput value={String(z.series)} onChangeText={(t) => set(i, 'series', t.replace(/\D/g, ''))} keyboardType="number-pad" selectTextOnFocus accessibilityLabel={`كم من ${z.name || 'المقاس'} بالسيري`} style={[box, { flex: 1 }]} />
          <Pressable onPress={() => onScan(i)} accessibilityLabel={`باركود ${z.name}`} style={{ width: 36, height: 40, borderRadius: 10, backgroundColor: z.barcode ? C.greenSoft : C.page, alignItems: 'center', justifyContent: 'center' }}>
            <T style={{ fontSize: 12, color: z.barcode ? C.green : C.muted }}>{z.barcode ? '✓' : '|||'}</T>
          </Pressable>
          <Pressable onPress={() => setSizes((l) => l.filter((_, j) => j !== i))} accessibilityLabel={`شيل مقاس ${z.name}`} style={{ width: 36, height: 40, borderRadius: 10, backgroundColor: C.page, alignItems: 'center', justifyContent: 'center' }}>
            <T style={{ fontSize: 16, color: C.red }}>×</T>
          </Pressable>
        </View>
      ))}
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <TextInput value={extra} onChangeText={setExtra} onSubmitEditing={addExtra} placeholder="ضيف مقاسات تانية: 52 54 أو XXL أو 10/12" accessibilityLabel="مقاسات إضافية"
          style={[box, { flex: 1, width: undefined, textAlign: 'right', paddingHorizontal: 12, fontSize: 13 }]} />
        <Pressable onPress={addExtra} accessibilityRole="button" accessibilityLabel="ضيف المقاسات" style={{ height: 40, paddingHorizontal: 16, borderRadius: 10, backgroundColor: C.brand, justifyContent: 'center' }}>
          <T weight="semibold" style={{ color: '#fff', fontSize: 13 }}>ضيف</T>
        </Pressable>
      </View>
      {series > 0 ? <T style={{ fontSize: 12, color: C.muted }}>السيري الواحد فيه {series} قطع. لما توصلك بضاعة بتحكيلنا كم سيري وبنوزّعهم على المقاسات لحالنا.</T> : null}
    </View>
  );
}

export function Card({ title, children }) {
  return (
    <View style={{ backgroundColor: '#fff', borderRadius: 22, padding: 18, gap: 14 }}>
      {title ? <T weight="semibold" style={{ fontSize: 15 }}>{title}</T> : null}
      {children}
    </View>
  );
}

export function Stepper({ value, onChange, min = 0 }) {
  const [text, setText] = React.useState(String(value));
  React.useEffect(() => { if (num(text) !== value) setText(String(value)); }, [value]);
  const b = { width: 40, height: 40, borderRadius: 11, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.page, borderRadius: 14, padding: 4 }}>
      <Pressable onPress={() => onChange(value + 1)} accessibilityLabel="زيد" style={b}><T weight="semibold" style={{ fontSize: 20, color: C.accent }}>+</T></Pressable>
      <TextInput value={text} keyboardType="decimal-pad" accessibilityLabel="الكمية" selectTextOnFocus
        onChangeText={(t) => { setText(t); const v = num(t); if (t.trim() !== '') onChange(Math.max(min, v)); }}
        onBlur={() => setText(String(value))}
        style={{ width: 64, height: 40, borderRadius: 11, backgroundColor: '#fff', textAlign: 'center', fontFamily: F.semibold, fontSize: 16, color: C.ink, outlineStyle: 'none' }} />
      <Pressable onPress={() => onChange(Math.max(min, value - 1))} accessibilityLabel="نقّص" style={b}><T weight="semibold" style={{ fontSize: 20, color: C.muted }}>−</T></Pressable>
    </View>
  );
}

export function Toggle({ on, onPress, label }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: on }}
      style={{ width: 52, height: 32, borderRadius: 99, backgroundColor: on ? C.brand : '#D6DDEA', padding: 3, alignItems: 'flex-start', transitionProperty: 'background-color', transitionDuration: '220ms' }}>
      <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: '#fff', transform: [{ translateX: on ? -20 : 0 }], transitionProperty: 'transform', transitionDuration: '260ms', transitionTimingFunction: 'cubic-bezier(.2,.8,.2,1)', shadowColor: '#0F172A', shadowOpacity: 0.18, shadowRadius: 4, shadowOffset: { width: 0, height: 1 } }} />
    </Pressable>
  );
}
