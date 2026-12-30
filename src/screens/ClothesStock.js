// نسخة الملابس: البضاعة، موديل جديد بالألوان والمقاسات، المخزون، التنزيلات، التيكيتات
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Pressable, Image, Linking, Platform } from 'react-native';
import { C, F, T, Screen, Button, Notice, Field } from '../ui';
import { supabase, niceError } from '../supabase';
import { useShop, money, num, count } from '../store';
import { Head } from './OwnerTools';
import { code128Svg } from '../barcode';
import { uuid } from '../offline';
import { anim, play } from '../fx';
import { TextInput } from '../Input';
import { has } from '../text';
import {
  I, IC, Photo, Dot, COLORS, hexOf, SIZE_SETS, vName, colorsOf, sizesOf, sizeOf, findVar, missingOf, saleOn, effPrice, basePrice, markdownPrice,
  Pills, Check, Sheet, CloseX, PriceTag,
} from './ClothesSell';

const box = { backgroundColor: '#fff', borderRadius: 20, borderWidth: 1, borderColor: C.lineSoft, padding: 14, gap: 10 };
const Muted = ({ children, style }) => <T style={[{ fontSize: 12, color: C.muted }, style]}>{children}</T>;
const Lbl = ({ children }) => <T weight="medium" style={{ fontSize: 13, color: C.muted }}>{children}</T>;
// خانة لكل مقاس واسمه فوقها، وبتنزل سطر جديد لو ما وسعت الشاشة
const SizeCells = ({ sizes, render }) => (
  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
    {sizes.map((s) => <View key={s} style={{ gap: 3, alignItems: 'center' }}><T weight="semibold" style={{ fontSize: 12 }} numberOfLines={1}>{s}</T>{render(s)}</View>)}
  </View>
);
const DAY = 86400000;
const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const qColor = (q) => (q <= 0 ? [C.red, C.redSoft] : q === 1 ? ['#B45309', '#FFF8F0'] : [C.green, C.greenSoft]);

// صورة من الجوال: بنصغّرها وبنرفعها
export async function uploadPhoto(shopId, f) {
  const url = URL.createObjectURL(f);
  try {
    const img = await new Promise((ok, no) => { const im = new window.Image(); im.onload = () => ok(im); im.onerror = () => no(new Error('ما قدرنا نفتح الصورة، جرّب صورة تانية')); im.src = url; });
    const max = 700; const k = Math.min(1, max / Math.max(img.width, img.height));
    const cv = document.createElement('canvas'); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    const blob = await new Promise((ok) => cv.toBlob(ok, 'image/jpeg', 0.82));
    const path = `${shopId}/${uuid()}.jpg`;
    const { error } = await supabase.storage.from('photos').upload(path, blob, { contentType: 'image/jpeg' });
    if (error) throw error;
    return supabase.storage.from('photos').getPublicUrl(path).data.publicUrl;
  } finally { URL.revokeObjectURL(url); }
}

// ───────────────────────── البضاعة (موديلات)
export function ClothesProducts({ openModel, openNew, openReceive, initialFilter }) {
  const { products, categories, cur, can } = useShop();
  const [q, setQ] = useState('');
  const [f, setF] = useState(initialFilter === 'gaps' ? 'gaps' : 'all');
  const [cat, setCat] = useState('all');
  const s = q.trim();
  const pieces = products.reduce((a, p) => a + Math.max(0, Number(p.qty)), 0);
  const gaps = products.filter((p) => p.has_variants && Number(p.qty) > 0 && missingOf(p).length);
  const list = products.filter((p) => (cat === 'all' || p.category_id === cat)
    && (!s || has(p.name, s) || (p.model_no || '') === s || (p.variants || []).some((v) => v.barcode === s))
    && (f === 'all' || (f === 'gaps' && gaps.includes(p)) || (f === 'new' && Date.now() - new Date(p.created_at) < 14 * DAY) || (f === 'sale' && saleOn(p)) || (f === 'out' && Number(p.qty) <= 0)));
  return (
    <Screen bg={C.page}>
      <View><T weight="bold" style={{ fontSize: 22 }} accessibilityRole="header">البضاعة</T><Muted>الموديلات بألوانها ومقاساتها</Muted></View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {[['موديلات', products.length], ['قطع', pieces], ['ناقصها مقاسات', gaps.length, true]].map(([l, v, red]) => (
          <Pressable key={l} onPress={() => red && setF('gaps')} style={[box, { flex: 1, padding: 10, gap: 2 }, red && v ? { backgroundColor: C.redSoft, borderColor: '#FECACA' } : null]}>
            <T style={{ fontSize: 12, color: red && v ? C.red : C.muted }}>{l}</T><T weight="bold" style={{ fontSize: 18, color: red && v ? C.red : C.ink }}>{v.toLocaleString('en-US')}</T>
          </Pressable>
        ))}
      </View>
      <View style={{ height: 50, backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, borderRadius: 15, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12 }}>
        <I d={IC.search} size={18} color={C.muted} />
        <TextInput value={q} onChangeText={setQ} placeholder="دوّر على موديل أو امسح تيكيت" placeholderTextColor="#94A3B8" accessibilityLabel="دوّر على موديل"
          style={{ flex: 1, height: 46, fontFamily: F.regular, fontSize: 15, color: C.ink, textAlign: 'right', outlineStyle: 'none' }} />
      </View>
      <Pills small items={[['all', 'الكل'], ['gaps', 'ناقصها مقاسات'], ['new', 'وصل جديد'], ['sale', 'عليها تنزيل'], ['out', 'خلصت']]} value={f} onChange={setF} />
      {categories.length ? <Pills small items={[['all', 'كل الأقسام'], ...categories.map((c) => [c.id, c.name])]} value={cat} onChange={setCat} /> : null}
      <View style={[box, { gap: 0, paddingVertical: 4 }]}>
        {list.map((p, i) => {
          const miss = p.has_variants ? missingOf(p) : [];
          const cs = colorsOf(p).filter((c) => c.name);
          return (
            <Pressable key={p.id} onPress={() => openModel(p)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: i === list.length - 1 ? 0 : 1, borderBottomColor: '#EEF1F6' }}>
              <View style={{ width: 56 }}><Photo p={p} h={76} radius={12} /></View>
              <View style={{ flex: 1, gap: 3 }}>
                <T weight="semibold" style={{ fontSize: 14 }}>{p.name}</T>
                {cs.length ? <View style={{ flexDirection: 'row', gap: 4 }}>{cs.slice(0, 6).map((c) => <Dot key={c.name} hex={c.hex} size={13} />)}</View> : null}
                <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}><PriceTag p={p} cur={cur} size={13} /><Muted>· {count(Math.max(0, Number(p.qty)), 'قطعة وحدة', 'قطعتين', 'قطع', 'قطعة')}</Muted></View>
              </View>
              {Number(p.qty) <= 0 ? <Tag t="خلص" fg={C.red} bg={C.redSoft} />
                : miss.length ? <Tag t={miss.length <= 2 ? `خلص ${miss.map((v) => v.name).join('، ')}` : `${miss.length} مقاسات خلصت`} fg={C.red} bg={C.redSoft} />
                  : Number(p.qty) <= Number(p.alert_qty || 0) ? <Tag t="قرّب يخلص" fg="#B45309" bg="#FFF4E5" /> : null}
            </Pressable>
          );
        })}
        {!list.length ? <Muted style={{ padding: 12 }}>{products.length ? 'ما في موديلات هون' : 'لسا ما ضفت موديلات. ابدأ بأول موديل بصورته.'}</Muted> : null}
      </View>
      {can('stock') ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><Button title="+ موديل جديد" onPress={openNew} /></View>
          <View style={{ flex: 1 }}><Button title="استلام سيري" kind="secondary" onPress={openReceive} /></View>
        </View>
      ) : null}
    </Screen>
  );
}
const Tag = ({ t, fg, bg }) => <View style={{ paddingHorizontal: 9, height: 26, borderRadius: 13, backgroundColor: bg, justifyContent: 'center', maxWidth: 120 }}><T weight="semibold" numberOfLines={1} style={{ fontSize: 11, color: fg }}>{t}</T></View>;

// ───────────────────────── موديل جديد / تعديل
export function ModelEditor({ item, close }) {
  const { shop, categories, refresh, cur } = useShop();
  const old = item && item.variants ? item.variants : [];
  const [img, setImg] = useState(item ? item.image_url : null);
  const [up, setUp] = useState(false);
  const [name, setName] = useState(item ? item.name : '');
  const [model, setModel] = useState(item ? item.model_no || '' : '');
  const [cat, setCat] = useState(item && item.category_id ? (categories.find((c) => c.id === item.category_id) || {}).name || '' : '');
  const [buy, setBuy] = useState(item ? String(Number(item.buy_price)) : '');
  const [sell, setSell] = useState(item ? String(Number(item.sell_price)) : '');
  const oc = colorsOf(item || {}).filter((c) => c.name);
  const [colors, setColors] = useState(oc.length ? oc.map((c) => [c.name, c.hex || hexOf(c.name)]) : item ? [] : [['أسود', '#111827']]);
  const osz = item ? sizesOf(item) : [];
  const [sizes, setSizes] = useState(osz.length ? osz : SIZE_SETS[0][2]);
  const [newSize, setNewSize] = useState('');
  const [newColor, setNewColor] = useState('');
  const [moreColors, setMoreColors] = useState(false);
  const key = (c, s) => `${c}|${s}`;
  const [qty, setQty] = useState(() => Object.fromEntries(old.map((v) => [key(v.color || '', sizeOf(v)), String(Number(v.qty))])));
  const [series, setSeries] = useState(item ? old.some((v) => Number(v.series_qty) > 0) : true);
  const [sPer, setSPer] = useState(() => Object.fromEntries(old.filter((v) => Number(v.series_qty) > 0).map((v) => [sizeOf(v), String(Number(v.series_qty))])));
  const [sizePrice, setSizePrice] = useState(() => Object.fromEntries(old.filter((v) => v.price != null).map((v) => [sizeOf(v), String(Number(v.price))])));
  const [perSize, setPerSize] = useState(old.some((v) => v.price != null));
  const [alert, setAlert] = useState(item ? String(Number(item.alert_qty || 0)) : '3');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const cl = colors.length ? colors : [['', null]];
  const total = cl.reduce((a, [c]) => a + sizes.reduce((b, s) => b + Math.max(0, num(qty[key(c, s)])), 0), 0);
  const profit = num(sell) - num(buy);

  const fileRef = useRef(null);
  function photo() { setErr(''); if (fileRef.current) fileRef.current.click(); }
  async function onFile(e) {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    setErr(''); setUp(true);
    try { setImg(await uploadPhoto(shop.id, f)); } catch (x) { setErr(niceError(x)); }
    setUp(false);
  }
  function toggleColor(n, h) { setColors(colors.some((c) => c[0] === n) ? colors.filter((c) => c[0] !== n) : [...colors, [n, h]]); }
  function addSize() { const s = newSize.trim(); if (s && !sizes.includes(s)) setSizes([...sizes, s]); setNewSize(''); }
  function addColor() { const c = newColor.trim(); if (c && !colors.some((x) => x[0] === c)) setColors([...colors, [c, hexOf(c)]]); setNewColor(''); }

  async function save() {
    setErr('');
    if (!name.trim()) return setErr('اكتب اسم الموديل');
    if (num(sell) <= 0) return setErr('اكتب سعر البيع');
    if (!sizes.length) return setErr('ضيف مقاس واحد على الأقل');
    setBusy(true);
    try {
      let category_id = null;
      const cn = cat.trim();
      if (cn) {
        const found = categories.find((c) => c.name === cn);
        if (found) category_id = found.id;
        else { const { data, error } = await supabase.from('categories').insert({ shop_id: shop.id, name: cn }).select().single(); if (error) throw error; category_id = data.id; }
      }
      const row = { shop_id: shop.id, name: name.trim(), model_no: model.trim() || null, category_id, buy_price: num(buy), sell_price: num(sell), alert_qty: num(alert), image_url: img || null, has_variants: true, sell_by: 'piece', pack_size: null, pack_price: null, expiry_date: null };
      const res = item ? await supabase.from('products').update(row).eq('id', item.id).select().single() : await supabase.from('products').insert({ ...row, qty: 0 }).select().single();
      if (res.error) throw res.error;
      const pid = res.data.id;
      const keep = [];
      let sort = 0;
      for (const [c, h] of cl) {
        for (const s of sizes) {
          const ex = old.find((v) => (v.color || '') === c && sizeOf(v) === s);
          const sp = perSize && num(sizePrice[s]) > 0 && num(sizePrice[s]) !== num(sell) ? num(sizePrice[s]) : null;
          const v = { shop_id: shop.id, product_id: pid, name: vName(c, s), color: c || null, color_hex: c ? h : null, size: s, qty: Math.max(0, Math.round(num(qty[key(c, s)]))), series_qty: series ? Math.max(0, Math.round(sPer[s] == null || sPer[s] === '' ? 1 : num(sPer[s]))) : 0, price: sp, sort: sort++, active: true };
          const r = ex ? await supabase.from('product_variants').update(v).eq('id', ex.id) : await supabase.from('product_variants').insert(v);
          if (r.error) throw r.error;
          if (ex) keep.push(ex.id);
        }
      }
      const gone = old.filter((v) => !keep.includes(v.id)).map((v) => v.id);
      if (gone.length) { const r = await supabase.from('product_variants').update({ active: false }).in('id', gone); if (r.error) throw r.error; }
      await refresh();
      play('success');
      close(pid);
    } catch (e) { setErr(niceError(e)); }
    setBusy(false);
  }
  async function remove() {
    if (!sure) return setSure(true);
    const { error } = await supabase.from('products').update({ active: false }).eq('id', item.id);
    if (error) return setErr(niceError(error));
    await refresh(); close(null, true);
  }
  const cell = { width: 42, height: 40, borderRadius: 10, borderWidth: 1, textAlign: 'center', fontFamily: F.semibold, fontSize: 14, outlineStyle: 'none' };

  return (
    <Screen bg={C.page}>
      <Head title={item ? 'عدّل الموديل' : 'موديل جديد'} close={() => close()} />
      {Platform.OS === 'web' ? React.createElement('input', { ref: fileRef, type: 'file', accept: 'image/*', onChange: onFile, 'aria-label': 'ملف صورة الموديل', tabIndex: -1, style: { position: 'absolute', width: 1, height: 1, opacity: 0, pointerEvents: 'none' } }) : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>{img ? <Image source={{ uri: img }} style={{ width: '100%', height: 220, borderRadius: 14 }} resizeMode="cover" accessibilityLabel="صورة الموديل" /> : <Photo p={{ id: name }} h={img ? 220 : 110} />}</View>
        <Pressable onPress={photo} accessibilityRole="button" style={{ flex: 1, height: img ? 220 : 110, borderRadius: 14, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#B8C4DA', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#fff' }}>
          <I d={IC.cam} color={C.accent} /><T weight="medium" style={{ fontSize: 13, color: C.accent }}>{up ? 'بنرفعها…' : img ? 'غيّر الصورة' : 'صوّر أو اختار صورة'}</T>
        </Pressable>
      </View>
      <View style={box}>
        <Field label="اسم الموديل" value={name} onChangeText={setName} placeholder="مثلاً: عباية مطرزة" autoCapitalize="sentences" />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}><Field label="رقم الموديل (اختياري)" value={model} onChangeText={setModel} placeholder="1047" ltr /></View>
          <View style={{ flex: 1 }}><Field label="القسم" value={cat} onChangeText={setCat} placeholder="عبايات" autoCapitalize="sentences" /></View>
        </View>
        {categories.length ? <Pills small items={categories.map((c) => [c.name, c.name])} value={cat} onChange={setCat} /> : null}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}><Field label="سعر الشراء" value={buy} onChangeText={setBuy} placeholder="0" ltr keyboardType="decimal-pad" /></View>
          <View style={{ flex: 1 }}><Field label="سعر البيع" value={sell} onChangeText={setSell} placeholder="0" ltr keyboardType="decimal-pad" /></View>
        </View>
        {num(sell) > 0 && num(buy) > 0 ? <T style={{ fontSize: 13, color: profit >= 0 ? C.green : C.red }}>{profit >= 0 ? `ربحك بالقطعة ${money(profit, cur)}` : `انتبه: سعر البيع أقل من الشراء`}</T> : null}
      </View>

      <View style={box}>
        <Lbl>الألوان</Lbl>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {colors.map(([n, h]) => (
            <Pressable key={n} onPress={() => toggleColor(n, h)} accessibilityRole="button" accessibilityLabel={`شيل ${n}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1.5, borderColor: C.accent, backgroundColor: C.accentTint }}>
              <Dot hex={h} /><T weight="medium" style={{ fontSize: 14 }}>{n}</T><T style={{ color: C.muted }}>×</T>
            </Pressable>
          ))}
          <Pressable onPress={() => setMoreColors(!moreColors)} accessibilityRole="button" style={{ height: 38, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: '#B8C4DA', justifyContent: 'center' }}><T weight="medium" style={{ color: C.accent, fontSize: 14 }}>+ لون</T></Pressable>
        </View>
        {moreColors ? (
          <View style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {COLORS.filter(([n]) => !colors.some((c) => c[0] === n)).map(([n, h]) => (
                <Pressable key={n} onPress={() => toggleColor(n, h)} accessibilityRole="button" accessibilityLabel={n} style={{ alignItems: 'center', gap: 3, width: 46 }}><Dot hex={h} size={26} /><T style={{ fontSize: 11 }}>{n}</T></Pressable>
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput value={newColor} onChangeText={setNewColor} placeholder="لون تاني باسمه" placeholderTextColor="#94A3B8" accessibilityLabel="اسم لون" onSubmitEditing={addColor}
                style={{ flex: 1, height: 42, borderRadius: 12, borderWidth: 1, borderColor: C.line, paddingHorizontal: 12, fontFamily: F.regular, fontSize: 14, textAlign: 'right', outlineStyle: 'none' }} />
              <Pressable onPress={addColor} style={{ height: 42, paddingHorizontal: 14, borderRadius: 12, backgroundColor: C.accentSoft, justifyContent: 'center' }}><T weight="semibold" style={{ color: C.accent }}>ضيف</T></Pressable>
            </View>
          </View>
        ) : null}
        {!colors.length ? <Muted>بدون ألوان؟ تمام، بيصير الموديل بلون واحد.</Muted> : null}
        <Lbl>المقاسات</Lbl>
        <Pills small items={SIZE_SETS.map(([k, l]) => [k, l])} value={(SIZE_SETS.find(([, , s]) => s.join() === sizes.join()) || [])[0]} onChange={(k) => setSizes(SIZE_SETS.find((x) => x[0] === k)[2])} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {sizes.map((s) => (
            <Pressable key={s} onPress={() => setSizes(sizes.filter((x) => x !== s))} accessibilityLabel={`شيل مقاس ${s}`} style={{ flexDirection: 'row', gap: 4, alignItems: 'center', height: 32, paddingHorizontal: 10, borderRadius: 10, backgroundColor: C.page }}>
              <T weight="semibold" style={{ fontSize: 13 }}>{s}</T><T style={{ color: C.muted, fontSize: 12 }}>×</T>
            </Pressable>
          ))}
          <TextInput value={newSize} onChangeText={setNewSize} placeholder="+ مقاس" placeholderTextColor={C.accent} accessibilityLabel="مقاس جديد" onSubmitEditing={addSize} onBlur={addSize}
            style={{ width: 80, height: 32, borderRadius: 10, borderWidth: 1, borderStyle: 'dashed', borderColor: '#B8C4DA', textAlign: 'center', fontFamily: F.medium, fontSize: 13, outlineStyle: 'none' }} />
        </View>
      </View>

      <View style={box}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Lbl>كم عندك من كل لون ومقاس؟</Lbl><Muted>{total ? count(total, 'قطعة وحدة', 'قطعتين', 'قطع', 'قطعة') : '0 قطعة'}</Muted></View>
        {cl.map(([c, h]) => (
          <View key={c || 'x'} style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>{c ? <Dot hex={h} size={10} /> : null}<T weight="medium" style={{ fontSize: 13 }}>{c || 'الكمية'}</T></View>
            <SizeCells sizes={sizes} render={(s) => {
              const v = qty[key(c, s)] ?? '';
              const zero = v !== '' && num(v) <= 0;
              return <TextInput value={v} onChangeText={(t) => setQty({ ...qty, [key(c, s)]: t.replace(/[^\d]/g, '') })} keyboardType="number-pad" placeholder="0" placeholderTextColor="#B4BFD0" selectTextOnFocus accessibilityLabel={`${c} مقاس ${s}`}
                style={[cell, { borderColor: zero ? '#FECACA' : C.lineSoft, backgroundColor: zero ? C.redSoft : '#fff', color: zero ? C.red : C.ink }]} />;
            }} />
          </View>
        ))}
        <Muted>كل خانة إلها باركود لحالها بالتيكيت.</Muted>
      </View>

      <View style={box}>
        <Check on={series} onPress={() => setSeries(!series)} label="بتشتريه بالسيري؟" sub={series ? `السيري فيه ${count(sizes.reduce((a, s) => a + (sPer[s] == null || sPer[s] === '' ? 1 : num(sPer[s])), 0), 'قطعة وحدة', 'قطعتين', 'قطع', 'قطعة')} من كل لون. لما يوصلك بس بتحكي كم سيري ومن أي لون.` : null} />
        {series ? (
          <View style={{ gap: 6 }}>
            <T style={{ fontSize: 12 }}>كم قطعة من كل مقاس بالسيري؟</T>
            <SizeCells sizes={sizes} render={(s) => <TextInput value={sPer[s] ?? '1'} onChangeText={(t) => setSPer({ ...sPer, [s]: t.replace(/[^\d]/g, '') })} keyboardType="number-pad" accessibilityLabel={`كم من مقاس ${s} بالسيري`} style={[cell, { borderColor: C.lineSoft }]} />} />
          </View>
        ) : null}
        <Check on={perSize} onPress={() => setPerSize(!perSize)} label="في مقاسات سعرها غير؟" sub="مثلاً المقاسات الكبيرة أغلى" />
        {perSize ? (
          <View style={{ gap: 6 }}>
            <T style={{ fontSize: 12 }}>السعر لكل مقاس</T>
            <SizeCells sizes={sizes} render={(s) => <TextInput value={sizePrice[s] ?? ''} onChangeText={(t) => setSizePrice({ ...sizePrice, [s]: t.replace(/[^\d.]/g, '') })} keyboardType="decimal-pad" placeholder={sell || '0'} placeholderTextColor="#B4BFD0" accessibilityLabel={`سعر مقاس ${s}`} style={[cell, { borderColor: C.lineSoft }]} />} />
          </View>
        ) : null}
        <Field label="نبّهني لما يضل من الموديل كله" value={alert} onChangeText={(t) => setAlert(t.replace(/\D/g, ''))} ltr keyboardType="number-pad" />
      </View>
      <Notice text={err} />
      <Button title={item ? 'احفظ التعديل' : 'احفظ الموديل'} onPress={save} loading={busy} />
      {item ? <Button title={sure ? 'متأكد؟ اكبس كمان مرة للحذف' : 'احذف الموديل'} kind="ghost" onPress={remove} /> : null}
    </Screen>
  );
}

// ───────────────────────── مخزون الموديل
export function StockView({ p, close, openEdit, openTags, openMarkdown }) {
  const { cur, can } = useShop();
  const [st, setSt] = useState(null);
  const [wait, setWait] = useState([]);
  useEffect(() => {
    if (!p) return;
    const from = new Date(Date.now() - 30 * DAY).toISOString();
    supabase.from('sale_items').select('qty, variant_id, sales!inner(created_at, voided_at)').eq('product_id', p.id).gte('sales.created_at', from).is('sales.voided_at', null)
      .then(({ data }) => {
        const by = {}; let sold = 0;
        (data || []).forEach((x) => { sold += Number(x.qty); by[x.variant_id] = (by[x.variant_id] || 0) + Number(x.qty); });
        const vs = (p.variants || []);
        const sz = {}; const co = {};
        vs.forEach((v) => { sz[sizeOf(v)] = (sz[sizeOf(v)] || 0) + (by[v.id] || 0); if (v.color) co[v.color] = (co[v.color] || 0) + (by[v.id] || 0); });
        const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).filter((x) => x[1] > 0)[0];
        setSt({ sold, size: top(sz), color: top(co) });
      }, () => setSt({ sold: 0 }));
    supabase.from('size_requests').select('variant_id, wanted').eq('product_id', p.id).eq('status', 'waiting').then(({ data }) => setWait(data || []), () => {});
  }, [p && p.id]);
  if (!p) return null;
  const cs = colorsOf(p); const ss = sizesOf(p);
  const miss = missingOf(p);
  const supText = `مرحبا، بدي أطلب من موديل ${p.model_no || ''} ${p.name}:\n${miss.map((v) => `- ${v.name}`).join('\n')}`;
  return (
    <Screen bg={C.page}>
      <Head title={p.name} sub={`${p.model_no ? `موديل ${p.model_no} · ` : ''}${money(effPrice(p), cur)}`} close={close} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ width: 120 }}><Photo p={p} h={166} /></View>
        <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {[['موجود', Number(p.qty)], ['انباع بالشهر', st ? st.sold : '…'], ['أكثر مقاس', st && st.size ? st.size[0] : '—'], ['أكثر لون', st && st.color ? st.color[0] : '—']].map(([l, v]) => (
            <View key={l} style={[box, { width: '47%', flexGrow: 1, padding: 10, gap: 2 }]}><Muted>{l}</Muted><T weight="bold" style={{ fontSize: 17 }}>{String(v)}</T></View>
          ))}
        </View>
      </View>
      <View style={box}>
        <Lbl>الموجود حسب اللون والمقاس</Lbl>
        <View style={{ flexDirection: 'row', gap: 4 }}><View style={{ width: 66 }} />{ss.map((s) => <T key={s} weight="semibold" style={{ flex: 1, fontSize: 12, textAlign: 'center' }}>{s}</T>)}</View>
        {cs.map((c) => (
          <View key={c.name || 'x'} style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
            <View style={{ width: 66, flexDirection: 'row', gap: 5, alignItems: 'center' }}>{c.name ? <Dot hex={c.hex} size={10} /> : null}<T style={{ fontSize: 12 }} numberOfLines={1}>{c.name || 'الكمية'}</T></View>
            {ss.map((s) => {
              const v = findVar(p, c.name, s);
              if (!v) return <View key={s} style={{ flex: 1 }} />;
              const q = Number(v.qty); const [fg, bg] = qColor(q);
              return <View key={s} style={{ flex: 1, height: 36, borderRadius: 10, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" style={{ color: fg, fontSize: 14 }}>{q}</T></View>;
            })}
          </View>
        ))}
        <View style={{ flexDirection: 'row', gap: 14 }}>
          {[['متوفر', C.green], ['قطعة وحدة', '#B45309'], ['خلص', C.red]].map(([l, c]) => <View key={l} style={{ flexDirection: 'row', gap: 5, alignItems: 'center' }}><Dot hex={c} size={9} /><Muted>{l}</Muted></View>)}
        </View>
      </View>
      {miss.length ? (
        <View style={[box, { backgroundColor: '#FFF8F0', borderColor: '#FED7AA' }]}>
          <T weight="semibold" style={{ color: '#9A3412' }}>{count(miss.length, 'مقاس واحد خلص', 'مقاسين خلصوا', 'مقاسات خلصت', 'مقاس خلص')} من هالموديل</T>
          <T style={{ fontSize: 13, color: '#9A3412' }}>{miss.map((v) => v.name).join(' · ')}{st && st.sold > 0 ? '. والموديل بينباع، يعني بتخسر بيع.' : ''}</T>
          {wait.length ? <T style={{ fontSize: 13, color: '#9A3412' }}><T weight="bold" style={{ fontSize: 13, color: '#9A3412' }}>{count(wait.length, 'زبون واحد', 'زبونين', 'زباين', 'زبون')}</T> {wait.length === 1 ? 'بستنى' : 'بستنوا'}: {wait.map((w) => w.wanted).join('، ')}</T> : null}
          <Pressable onPress={() => Linking.openURL(`https://wa.me/?text=${encodeURIComponent(supText)}`)} accessibilityRole="button" style={{ height: 46, borderRadius: 14, borderWidth: 1, borderColor: '#FED7AA', backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
            <T weight="semibold" style={{ color: '#B45309' }}>اطلبهم من المورد واتساب</T>
          </Pressable>
        </View>
      ) : null}
      {can('stock') ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><Button title="عدّل" kind="secondary" onPress={openEdit} /></View>
          <View style={{ flex: 1 }}><Button title="تيكيتات" kind="secondary" onPress={openTags} /></View>
          <View style={{ flex: 1 }}><Button title={saleOn(p) ? 'التنزيل' : 'نزّل سعره'} kind="secondary" onPress={openMarkdown} /></View>
        </View>
      ) : null}
    </Screen>
  );
}

// ───────────────────────── تنزيلات آخر الموسم
export function Markdown({ close, preset }) {
  const { shop, products, categories, cur, refresh } = useShop();
  const [scope, setScope] = useState(preset ? 'pick' : categories.length ? 'cat' : 'pick');
  const [catId, setCatId] = useState(categories[0] ? categories[0].id : null);
  const [picked, setPicked] = useState(preset ? [preset] : []);
  const [slow, setSlow] = useState([]);
  const [pct, setPct] = useState(30);
  const [amt, setAmt] = useState('');
  const [days, setDays] = useState(14);
  const [title, setTitle] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [last, setLast] = useState(null);
  useEffect(() => {
    supabase.rpc('slow_items', { p_shop: shop.id, p_days: 30 }).then(({ data }) => setSlow((data || []).map((x) => x.id || x.product_id).filter(Boolean)), () => {});
    supabase.from('markdowns').select('*').eq('shop_id', shop.id).order('created_at', { ascending: false }).limit(1).then(async ({ data }) => {
      const m = data && data[0]; if (!m) return;
      const { data: it } = await supabase.from('sale_items').select('qty, sales!inner(created_at, voided_at)').in('product_id', m.product_ids).gte('sales.created_at', m.from_day).is('sales.voided_at', null);
      setLast({ ...m, sold: (it || []).reduce((a, x) => a + Number(x.qty), 0) });
    }, () => {});
  }, []);
  const ids = scope === 'pick' ? picked : scope === 'cat' ? products.filter((p) => p.category_id === catId).map((p) => p.id) : products.filter((p) => slow.includes(p.id)).map((p) => p.id);
  const chosen = products.filter((p) => ids.includes(p.id));
  const usePct = pct !== 'amt';
  const newOf = (p) => markdownPrice(p, basePrice(p), usePct ? pct : null, usePct ? null : num(amt));
  const minProfit = chosen.length ? Math.min(...chosen.map((p) => newOf(p) - Number(p.buy_price || 0))) : 0;
  const floored = chosen.filter((p) => { const raw = usePct ? basePrice(p) * (1 - pct / 100) : basePrice(p) - num(amt); return Math.ceil(raw - 1e-9) < Math.ceil(Number(p.buy_price || 0) - 1e-9); });
  const active = products.filter(saleOn);
  const until = new Date(Date.now() + days * DAY);

  async function go() {
    setErr(''); setMsg('');
    if (!ids.length) return setErr('اختار موديلات');
    if (!usePct && !(num(amt) > 0)) return setErr('اكتب مبلغ التنزيل');
    setBusy(true);
    const { data, error } = await supabase.rpc('set_markdown', { p_shop: shop.id, p_products: ids, p_pct: usePct ? pct : null, p_amt: usePct ? null : num(amt), p_from: iso(new Date()), p_until: iso(until), p_title: title || null });
    setBusy(false);
    if (error) return setErr(niceError(error));
    play('success'); await refresh(); setMsg(`تمام، التنزيل شغّال على ${count(data, 'موديل واحد', 'موديلين', 'موديلات', 'موديل')} لحد ${until.toLocaleDateString('ar-JO-u-nu-latn', { day: 'numeric', month: 'long' })}، وبيرجع السعر لحاله بعدها.`);
  }
  async function end(list) {
    const { error } = await supabase.rpc('end_markdown', { p_shop: shop.id, p_products: list });
    if (error) return setErr(niceError(error));
    await refresh();
  }
  return (
    <Screen bg={C.page}>
      <Head title="تنزيلات آخر الموسم" close={close} />
      {active.length ? (
        <View style={box}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <T weight="semibold">شغّال هلأ على {count(active.length, 'موديل واحد', 'موديلين', 'موديلات', 'موديل')}</T>
            <Pressable onPress={() => end(active.map((p) => p.id))} accessibilityRole="button"><T weight="semibold" style={{ color: C.red, fontSize: 13 }}>وقّف الكل</T></Pressable>
          </View>
          {active.slice(0, 6).map((p) => (
            <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <T style={{ flex: 1, fontSize: 14 }}>{p.name}</T><PriceTag p={p} cur={cur} size={14} />
              <Pressable onPress={() => end([p.id])} accessibilityLabel={`وقّف تنزيل ${p.name}`} style={{ width: 30, height: 30, alignItems: 'center', justifyContent: 'center' }}><I d={IC.close} size={15} color={C.muted} /></Pressable>
            </View>
          ))}
        </View>
      ) : null}
      <View style={box}>
        <Lbl>على شو؟</Lbl>
        <Pills small items={[['pick', 'موديلات بختارها'], ...(categories.length ? [['cat', 'قسم كامل']] : []), ['slow', 'الراكد بس']]} value={scope} onChange={setScope} />
        {scope === 'cat' ? <Pills small items={categories.map((c) => [c.id, c.name])} value={catId} onChange={setCatId} /> : null}
        {scope === 'pick' ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {products.map((p) => {
              const on = picked.includes(p.id);
              return <Pressable key={p.id} onPress={() => setPicked(on ? picked.filter((x) => x !== p.id) : [...picked, p.id])} accessibilityRole="checkbox" accessibilityState={{ checked: on }}
                style={{ height: 36, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: on ? C.accent : C.lineSoft, backgroundColor: on ? C.accentTint : '#fff', justifyContent: 'center' }}><T style={{ fontSize: 13, color: on ? C.accent : C.ink }}>{p.name}</T></Pressable>;
            })}
          </View>
        ) : null}
        {scope === 'slow' ? <Muted>{slow.length ? `${count(chosen.length, 'موديل واحد', 'موديلين', 'موديلات', 'موديل')} ما انباع منهم إشي من شهر` : 'ما في موديلات راكدة. منيح!'}</Muted> : null}
        <Lbl>كم التنزيل؟</Lbl>
        <Pills small items={[[10, '10%'], [20, '20%'], [30, '30%'], [40, '40%'], [50, '50%'], ['amt', 'مبلغ']]} value={pct} onChange={setPct} />
        {!usePct ? <Field label="كم ينزل من سعر القطعة" value={amt} onChangeText={setAmt} placeholder="مثلاً 20" ltr keyboardType="decimal-pad" /> : null}
        <Lbl>لمدة</Lbl>
        <Pills small items={[[7, 'أسبوع'], [14, 'أسبوعين'], [30, 'شهر'], [60, 'شهرين']]} value={days} onChange={setDays} />
        <Field label="اسم التنزيل (اختياري)" value={title} onChangeText={setTitle} placeholder="مثلاً: تنزيلات الشتوي" autoCapitalize="sentences" />
      </View>
      {chosen.length ? (
        <View style={box}>
          <Lbl>هيك بتصير الأسعار</Lbl>
          {chosen.slice(0, 8).map((p) => (
            <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ width: 40 }}><Photo p={p} h={44} radius={9} /></View>
              <T style={{ flex: 1, fontSize: 14 }}>{p.name}</T>
              <T style={{ fontSize: 13, color: C.muted, textDecorationLine: 'line-through' }}>{money(basePrice(p), cur)}</T>
              <T weight="bold" style={{ color: C.red }}>{money(newOf(p), cur)}</T>
            </View>
          ))}
          {chosen.length > 8 ? <Muted>و{chosen.length - 8} كمان</Muted> : null}
          <View style={{ backgroundColor: C.page, borderRadius: 12, padding: 10, gap: 2 }}>
            <T style={{ fontSize: 13 }}>{minProfit > 0 ? `لسا ربحك ${money(minProfit, cur)} بالقطعة على الأقل` : 'بعض الموديلات رح تنباع برأس مالها'}</T>
            <Muted>ولا موديل رح ينباع بأقل من سعر شرائه{floored.length ? ` (${floored.length} وقفوا عند سعر الشراء)` : ''}</Muted>
          </View>
        </View>
      ) : null}
      <Notice text={err} />
      {msg ? <Notice kind="ok" text={msg} /> : null}
      <Button title={`شغّل التنزيل${chosen.length ? ` على ${count(chosen.length, 'موديل واحد', 'موديلين', 'موديلات', 'موديل')}` : ''}`} onPress={go} loading={busy} disabled={!chosen.length} />
      {last ? (
        <View style={box}>
          <Lbl>آخر تنزيل{last.title ? ` · ${last.title}` : ''} {last.pct ? `${Number(last.pct)}%` : ''}</Lbl>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><T style={{ fontSize: 14 }}>انباع منه</T><T weight="bold">{last.sold} من {Number(last.pieces)} قطعة{Number(last.pieces) > 0 ? ` (${Math.round((last.sold / Number(last.pieces)) * 100)}%)` : ''}</T></View>
          {Number(last.pieces) > 0 ? <View style={{ height: 10, borderRadius: 99, backgroundColor: '#EEF1F6', overflow: 'hidden' }}><View style={{ width: `${Math.min(100, (last.sold / Number(last.pieces)) * 100)}%`, height: '100%', backgroundColor: C.green }} /></View> : null}
        </View>
      ) : null}
    </Screen>
  );
}

// ───────────────────────── التيكيتات
export function Tags({ close, preset }) {
  const { shop, products, cur } = useShop();
  const [sel, setSel] = useState(preset ? [preset] : []);
  const [n, setN] = useState({});
  const [size, setSize] = useState('hang');
  const chosen = products.filter((p) => sel.includes(p.id));
  const vs = chosen.flatMap((p) => (p.variants && p.variants.length ? p.variants : [{ id: p.id, name: '', barcode: p.barcode, qty: p.qty }]).map((v) => ({ p, v })));
  const cnt = (v) => (n[v.id] != null ? n[v.id] : Math.max(0, Number(v.qty)));
  const total = vs.reduce((a, x) => a + cnt(x.v), 0);
  function print() {
    const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const small = size === 'sticker';
    const one = ({ p, v }) => `<div class="l"><div class="s">${esc(shop.name)}</div><div class="n">${esc(p.name)}</div>${v.name ? `<div class="v">${esc(v.color || '')}${v.size && v.size !== 'واحد' ? ` · مقاس <b>${esc(v.size)}</b>` : v.color ? '' : esc(v.name)}</div>` : ''}<div class="p">${esc(money(effPrice(p, v.color !== undefined ? v : null), cur))}</div>${v.barcode ? code128Svg(v.barcode, { height: small ? 26 : 34, module: 1 }) + `<div class="c">${esc(v.barcode)}</div>` : ''}</div>`;
    const html = `<html dir="rtl"><head><meta charset="utf-8"><title>تيكيتات</title><style>body{font-family:Tahoma,sans-serif;margin:6px}.g{display:flex;flex-wrap:wrap;gap:6px}.l{width:${small ? '40mm' : '50mm'};border:1px dashed #999;border-radius:6px;padding:5px;text-align:center;page-break-inside:avoid}.s{font-size:10px;color:#444}.n{font-size:${small ? 11 : 13}px;font-weight:600}.v{font-size:11px}.p{font-size:${small ? 18 : 24}px;font-weight:800;margin:2px 0}.c{font-size:9px;direction:ltr}svg{max-width:100%}</style></head><body><div class="g">${vs.flatMap((x) => Array.from({ length: cnt(x.v) }, () => one(x))).join('')}</div><script>setTimeout(()=>print(),300)</script></body></html>`;
    if (Platform.OS === 'web') { const w = window.open('', '_blank'); if (w) { w.document.open(); w.document.write(html); w.document.close(); } }
  }
  return (
    <Screen bg={C.page}>
      <Head title="التيكيتات" sub="كل مقاس ولون إله باركود لحاله" close={close} />
      <View style={box}>
        <Lbl>لأي موديلات؟</Lbl>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {products.map((p) => {
            const on = sel.includes(p.id);
            return <Pressable key={p.id} onPress={() => setSel(on ? sel.filter((x) => x !== p.id) : [...sel, p.id])} accessibilityRole="checkbox" accessibilityState={{ checked: on }}
              style={{ height: 36, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: on ? C.accent : C.lineSoft, backgroundColor: on ? C.accentTint : '#fff', justifyContent: 'center' }}><T style={{ fontSize: 13, color: on ? C.accent : C.ink }}>{p.name}</T></Pressable>;
          })}
        </View>
        <Lbl>الحجم</Lbl>
        <Pills small items={[['hang', 'تيكيت معلّق'], ['sticker', 'ستيكر صغير']]} value={size} onChange={setSize} />
      </View>
      {vs.length ? (
        <View style={box}>
          <Lbl>كم تيكيت من كل واحد؟ (أول مرة = الموجود)</Lbl>
          {vs.map(({ p, v }) => (
            <View key={v.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              {v.color ? <Dot hex={v.color_hex || hexOf(v.color)} size={10} /> : null}
              <T style={{ flex: 1, fontSize: 14 }}>{p.name}{v.name ? ` - ${v.name}` : ''}</T>
              <TextInput value={String(cnt(v))} onChangeText={(t) => setN({ ...n, [v.id]: Math.max(0, Math.round(num(t))) })} keyboardType="number-pad" selectTextOnFocus accessibilityLabel={`عدد تيكيتات ${v.name}`}
                style={{ width: 56, height: 38, borderRadius: 10, borderWidth: 1, borderColor: C.lineSoft, textAlign: 'center', fontFamily: F.semibold, outlineStyle: 'none' }} />
            </View>
          ))}
          {vs[0] && vs[0].v.barcode ? (
            <View style={{ alignItems: 'center', gap: 4, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#B8C4DA', borderRadius: 12, padding: 10, alignSelf: 'center', width: 200 }}>
              <T style={{ fontSize: 11, color: C.muted }}>{shop.name}</T>
              <T weight="semibold" style={{ fontSize: 13 }}>{vs[0].p.name}</T>
              <T style={{ fontSize: 12 }}>{vs[0].v.name}</T>
              <T weight="bold" style={{ fontSize: 22 }}>{money(effPrice(vs[0].p, vs[0].v), cur)}</T>
              <Image accessibilityLabel="باركود" source={{ uri: 'data:image/svg+xml;utf8,' + encodeURIComponent(code128Svg(vs[0].v.barcode, { height: 34, module: 1 })) }} style={{ width: 170, height: 34 }} resizeMode="contain" />
              <T style={{ fontSize: 10 }}>{vs[0].v.barcode}</T>
            </View>
          ) : null}
        </View>
      ) : null}
      <Button title={`اطبع ${total} تيكيت`} onPress={print} disabled={!total} />
    </Screen>
  );
}
