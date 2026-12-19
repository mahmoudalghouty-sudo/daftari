import React, { useMemo, useState } from 'react';
import { View, Pressable, TextInput, ScrollView } from 'react-native';
import { C, F, T, Screen, BackButton, Title, Field, Button, Notice, Svg, Path } from '../ui';
import { supabase, niceError } from '../supabase';
import { useShop, money, num, stockState, expiringSoon, count } from '../store';
import { BarcodeScanner, ScanButton } from '../Scanner';

const I = ({ d, size = 20, color = C.blue, w = 1.8 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round"><Path d={d} /></Svg>
);
const SEARCH = 'M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-3.5-3.5';

export function SearchBox({ value, onChangeText, placeholder }) {
  return (
    <View style={{ height: 50, borderRadius: 16, backgroundColor: '#fff', borderWidth: 1, borderColor: C.lineSoft, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 10 }}>
      <I d={SEARCH} color={C.muted} />
      <TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor="#94A3B8" accessibilityLabel={placeholder}
        style={{ flex: 1, fontFamily: F.regular, fontSize: 15, color: C.ink, textAlign: 'right', outlineStyle: 'none', height: '100%' }} />
    </View>
  );
}

export function Chips({ items, value, onChange }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>
      {items.map(([id, label]) => {
        const on = id === value;
        return (
          <Pressable key={id} onPress={() => onChange(id)} accessibilityRole="button" accessibilityState={{ selected: on }}
            style={{ height: 36, paddingHorizontal: 14, borderRadius: 99, justifyContent: 'center', backgroundColor: on ? C.ink : '#fff', borderWidth: on ? 0 : 1, borderColor: C.lineSoft }}>
            <T weight="medium" style={{ fontSize: 13, color: on ? '#fff' : C.ink }}>{label}</T>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const TAG = { ok: [C.greenSoft, C.green], low: ['#FFF7ED', '#C2410C'], out: [C.redSoft, C.red] };

export function Inventory({ openItem }) {
  const { products, can, cur, isOwner } = useShop();
  const [q, setQ] = useState('');
  const [scan, setScan] = useState(false);
  const [f, setF] = useState('all');
  const low = products.filter((p) => stockState(p) !== 'ok').length;
  const value = products.reduce((a, p) => a + Math.max(0, Number(p.qty)) * Number(p.buy_price), 0);
  const list = useMemo(() => {
    const s = q.trim();
    return products.filter((p) => {
      if (s && !(p.name.includes(s) || (p.barcode || '') === s)) return false;
      if (f === 'low') return stockState(p) === 'low';
      if (f === 'out') return stockState(p) === 'out';
      if (f === 'exp') return expiringSoon(p);
      return true;
    });
  }, [products, q, f]);

  return (
    <Screen bg={C.page}>
      <View style={{ gap: 2 }}>
        <T weight="semibold" style={{ fontSize: 22 }} accessibilityRole="header">البضاعة</T>
        <T style={{ fontSize: 13, color: C.muted }}>كل اللي عندك بالمحل بمكان واحد</T>
      </View>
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
              <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: C.blueSoft, alignItems: 'center', justifyContent: 'center' }}>
                <T weight="semibold" style={{ color: C.blue, fontSize: 15 }}>{p.name.slice(0, 1)}</T>
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <T weight="medium" style={{ fontSize: 14 }}>{p.name}</T>
                <T style={{ fontSize: 12, color: C.muted }}>سعر البيع {money(p.sell_price, cur)}</T>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <View style={{ backgroundColor: TAG[st][0], borderRadius: 99, paddingHorizontal: 10, paddingVertical: 4 }}>
                  <T weight="semibold" style={{ fontSize: 12, color: TAG[st][1] }}>{st === 'out' ? 'خلص' : `باقي ${Number(p.qty)}`}</T>
                </View>
                {expiringSoon(p) ? <T style={{ fontSize: 11, color: C.red }}>صلاحيته قربت تخلص</T> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
      {can('stock') ? <Button title="+ صنف جديد" onPress={() => openItem(null)} /> : null}
    </Screen>
  );
}

function Stat({ label, value, warn }) {
  return (
    <View style={{ flex: 1, backgroundColor: warn ? '#FFF7ED' : '#fff', borderRadius: 16, padding: 12, gap: 4 }}>
      <T style={{ fontSize: 12, color: warn ? '#9A3412' : C.muted }}>{label}</T>
      <T weight="semibold" style={{ fontSize: 16, color: warn ? '#C2410C' : C.ink }}>{value}</T>
    </View>
  );
}

export function ItemEditor({ item, close }) {
  const { shop, categories, refresh, cur } = useShop();
  const [name, setName] = useState(item ? item.name : '');
  const [barcode, setBarcode] = useState(item ? item.barcode || '' : '');
  const [cat, setCat] = useState(item && item.category_id ? (categories.find((c) => c.id === item.category_id) || {}).name || '' : '');
  const [buy, setBuy] = useState(item ? String(Number(item.buy_price)) : '');
  const [sell, setSell] = useState(item ? String(Number(item.sell_price)) : '');
  const [qty, setQty] = useState(item ? Number(item.qty) : 0);
  const [alertQty, setAlertQty] = useState(item ? String(Number(item.alert_qty)) : '5');
  const [hasExp, setHasExp] = useState(!!(item && item.expiry_date));
  const [exp, setExp] = useState(item && item.expiry_date ? item.expiry_date : '');
  const [err, setErr] = useState('');
  const [scan, setScan] = useState(false);
  const { products: allProducts } = useShop();
  const dup = barcode.trim() ? allProducts.find((p) => p.barcode === barcode.trim() && (!item || p.id !== item.id)) : null;
  const [busy, setBusy] = useState(false);

  const profit = num(sell) - num(buy);
  const pct = num(buy) > 0 ? Math.round((profit / num(buy)) * 100) : null;

  async function save() {
    setErr('');
    if (!name.trim()) return setErr('اكتب اسم الصنف');
    if (num(sell) <= 0) return setErr('اكتب سعر البيع');
    if (hasExp && !/^\d{4}-\d{2}-\d{2}$/.test(exp)) return setErr('اكتب تاريخ الانتهاء هيك: 2027-06-15');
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
        shop_id: shop.id, name: name.trim(), barcode: barcode.trim() || null, category_id,
        buy_price: num(buy), sell_price: num(sell), qty, alert_qty: num(alertQty), expiry_date: hasExp ? exp : null,
      };
      const { error } = item
        ? await supabase.from('products').update(row).eq('id', item.id)
        : await supabase.from('products').insert(row);
      if (error) throw error;
      await refresh();
      close();
    } catch (e) {
      setErr(niceError(e));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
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
        <Field label="اسم الصنف" value={name} onChangeText={setName} placeholder="مثلاً: تونة" autoCapitalize="sentences" />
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
                <Pressable key={c.id} onPress={() => setCat(c.name)} style={{ paddingHorizontal: 12, height: 32, borderRadius: 99, justifyContent: 'center', backgroundColor: cat === c.name ? C.blue : C.blueSoft }}>
                  <T style={{ fontSize: 12, color: cat === c.name ? '#fff' : C.blue }}>{c.name}</T>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      </Card>
      <Card title="السعر">
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}><Field label="سعر الشراء" value={buy} onChangeText={setBuy} placeholder="0" ltr keyboardType="decimal-pad" /></View>
          <View style={{ flex: 1 }}><Field label="سعر البيع" value={sell} onChangeText={setSell} placeholder="0" ltr keyboardType="decimal-pad" /></View>
        </View>
        {num(sell) > 0 ? (
          <View style={{ backgroundColor: profit >= 0 ? C.greenSoft : C.redSoft, borderRadius: 14, padding: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <T style={{ fontSize: 13, color: profit >= 0 ? '#166534' : C.red }}>{profit >= 0 ? 'ربحك بكل قطعة' : 'بتخسر بكل قطعة'}</T>
            <T weight="bold" style={{ fontSize: 17, color: profit >= 0 ? C.green : C.red }}>{money(Math.abs(profit), cur)}{pct !== null ? ` · ${pct}%` : ''}</T>
          </View>
        ) : null}
      </Card>
      <Card title="الكمية">
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <T style={{ fontSize: 14 }}>الكمية الموجودة</T>
          <Stepper value={qty} onChange={setQty} />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <T style={{ fontSize: 14, flex: 1 }}>نبهني لما توصل الكمية لـ</T>
          <TextInput value={alertQty} onChangeText={setAlertQty} keyboardType="number-pad" accessibilityLabel="حد التنبيه"
            style={{ width: 64, height: 44, borderRadius: 12, borderWidth: 1, borderColor: C.line, textAlign: 'center', fontFamily: F.semibold, fontSize: 16, color: C.ink, backgroundColor: '#fff', outlineStyle: 'none' }} />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <T style={{ fontSize: 14 }}>إله تاريخ انتهاء؟</T>
            <T style={{ fontSize: 12, color: C.muted }}>بنبهك قبلها بأسبوع</T>
          </View>
          <Toggle on={hasExp} onPress={() => setHasExp(!hasExp)} label="تاريخ انتهاء" />
        </View>
        {hasExp ? <Field label="تاريخ الانتهاء" value={exp} onChangeText={setExp} placeholder="2027-06-15" ltr keyboardType="numbers-and-punctuation" /> : null}
      </Card>
      <Notice text={err} />
      <Button title="احفظ الصنف" onPress={save} loading={busy} />
      {item ? <Button title="احذف الصنف" kind="ghost" onPress={remove} disabled={busy} /> : null}
    </Screen>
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
      <Pressable onPress={() => onChange(value + 1)} accessibilityLabel="زيد" style={b}><T weight="semibold" style={{ fontSize: 20, color: C.blue }}>+</T></Pressable>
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
      style={{ width: 52, height: 32, borderRadius: 99, backgroundColor: on ? C.blue : '#D6DDEA', padding: 3, alignItems: on ? 'flex-start' : 'flex-end' }}>
      <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: '#fff' }} />
    </Pressable>
  );
}
