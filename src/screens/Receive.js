import React, { useEffect, useMemo, useState } from 'react';
import { View, Pressable } from 'react-native';
import { C, F, T, Screen, BackButton, Field, Button, Notice } from '../ui';
import { supabase, niceError } from '../supabase';
import { useShop, money, num, isWeight, kg, fmtQty, count } from '../store';
import { SearchBox, Card, ItemEditor } from './Inventory';
import { BarcodeScanner, ScanButton } from '../Scanner';
import { useSuppliers } from './Suppliers';
import { has, latin, norm, best } from '../text';
import { useKept } from '../kept';

// وحدات الاستلام لكل صنف
function unitsOf(p) {
  if (p.has_variants) return [['series', 'سيري'], ['piece', 'قطعة بمقاس']];
  const u = [[isWeight(p) ? 'weight' : 'piece', isWeight(p) ? 'كيلو' : 'حبة']];
  if (p.pack_size) u.unshift(['pack', 'كرتونة']);
  return u;
}
const baseOf = (p, unit, color) => (unit === 'pack' ? Number(p.pack_size) : unit === 'series' ? (p.variants || []).filter((v) => !color || v.color === color).reduce((a, v) => a + Number(v.series_qty || 0), 0) : 1);
const colorsIn = (p) => [...new Set((p.variants || []).map((v) => v.color).filter(Boolean))];

const NEW_FORM = { rows: [], supplier: '', method: 'cash', asExpense: true, paid: '' };
export function Receive({ close }) {
  const { shop, products, cur, refresh } = useShop();
  const [q, setQ] = useState('');
  const [scan, setScan] = useState(false);
  // الاستلام بيضل محفوظ لو طلعت ورجعت: { rows, supplier, method, asExpense, paid }
  const [form, setForm] = useKept(`receive:${shop.id}`, NEW_FORM);
  const setF = (k) => (v) => setForm((f) => ({ ...f, [k]: typeof v === 'function' ? v(f[k]) : v }));
  const { supplier, method, asExpense, paid } = form;
  const rows = form.rows.map((r) => ({ ...r, p: products.find((p) => p.id === r.p.id) || r.p })); // { key, p, unit, vid, qty, cost }
  const setRows = setF('rows'); const setSupplier = setF('supplier'); const setMethod = setF('method'); const setAsExpense = setF('asExpense'); const setPaid = setF('paid');
  const [sups, reloadSups] = useSuppliers();
  const supHits = supplier.trim() ? (sups || []).filter((x) => norm(x.name).includes(norm(supplier)) && norm(x.name) !== norm(supplier)).slice(0, 4) : [];
  const known = (sups || []).find((x) => norm(x.name) === norm(supplier));
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);

  const found = useMemo(() => {
    const s = latin(q).trim();
    if (!s) return [];
    return best(products.filter((p) => has(p.name, s) || p.barcode === s || p.pack_barcode === s || (p.variants || []).some((v) => v.barcode === s)), s).slice(0, 6);
  }, [q, products]);

  function addRow(p, unit, vid) {
    const u = unit || unitsOf(p)[0][0];
    const color = u === 'series' && colorsIn(p).length > 1 ? colorsIn(p)[0] : '';
    const cost = Math.round(Number(p.buy_price) * baseOf(p, u, color) * 100) / 100;
    setRows((r) => [...r, { key: Date.now() + Math.random(), p, unit: u, color, vid: vid || (p.has_variants && u === 'piece' && p.variants[0] ? p.variants[0].id : null), qty: '1', cost: cost ? String(cost) : '' }]);
    setQ('');
  }
  function byCode(code) {
    for (const p of products) {
      if (p.pack_barcode === code) return addRow(p, 'pack'), true;
      if (p.barcode === code) return addRow(p), true;
      const v = (p.variants || []).find((x) => x.barcode === code);
      if (v) return addRow(p, 'piece', v.id), true;
    }
    return false;
  }
  // صنف جديد من جوّا الاستلام: بينحفظ وبينزل عالقائمة لحاله
  const [making, setMaking] = useState(null);
  const [made, setMade] = useState(null);
  useEffect(() => { const p = made && products.find((x) => x.id === made); if (p) { setMade(null); addRow(p); } }, [made, products]);
  const set = (key, k, v) => setRows((r) => r.map((x) => (x.key === key ? { ...x, [k]: v, ...(k === 'color' ? { cost: String(Math.round(Number(x.p.buy_price) * baseOf(x.p, 'series', v) * 100) / 100 || '') } : {}), ...(k === 'unit' ? { cost: String(Math.round(Number(x.p.buy_price) * baseOf(x.p, v, x.color) * 100) / 100 || ''), vid: x.p.has_variants && v === 'piece' ? x.vid || (x.p.variants[0] || {}).id : null } : {}) } : x)));
  const total = rows.reduce((a, r) => a + num(r.qty) * num(r.cost), 0);

  async function save() {
    setErr('');
    const items = rows.filter((r) => num(r.qty) > 0);
    if (!items.length) return setErr('ضيف صنف واحد على الأقل وكميته');
    const bad = items.find((r) => r.unit === 'series' && baseOf(r.p, 'series', r.color) <= 0);
    if (bad) return setErr(`«${bad.p.name}» ما إله سيري. حدد كم من كل مقاس بالسيري من صفحة الصنف.`);
    const paidNow = method === 'later' ? 0 : paid.trim() === '' ? total : Math.min(num(paid), total);
    if (total - paidNow > 0.001 && !supplier.trim()) return setErr('اكتب اسم المورد عشان نسجل الباقي دين عليك');
    setBusy(true);
    const { error } = await supabase.rpc('receive_goods', {
      p_shop: shop.id,
      p_items: items.map((r) => ({ product_id: r.p.id, unit: r.unit, qty: num(r.qty), cost: num(r.cost), ...(r.vid ? { variant_id: r.vid } : {}), ...(r.unit === 'series' && r.color ? { color: r.color } : {}) })),
      p_supplier: supplier.trim() || null, p_method: method, p_note: null, p_update_cost: true, p_as_expense: asExpense, p_paid: method === 'later' ? 0 : paid.trim() === '' ? null : num(paid),
    });
    setBusy(false);
    if (error) return setErr(niceError(error));
    await refresh();
    reloadSups();
    setForm(NEW_FORM);
    setDone({ n: items.length, total, debt: Math.max(0, total - paidNow), sup: supplier.trim() });
  }

  if (making != null) return <ItemEditor item={null} name0={making} close={(id) => { setMaking(null); if (typeof id === 'string') setMade(id); }} />;
  if (done) {
    return (
      <Screen bg={C.page}>
        <View style={{ alignItems: 'center', gap: 10, paddingTop: 40 }}>
          <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: C.greenSoft, alignItems: 'center', justifyContent: 'center' }}><T style={{ fontSize: 34, color: C.green }}>✓</T></View>
          <T weight="semibold" style={{ fontSize: 20 }}>انضافت البضاعة</T>
          <T style={{ color: C.muted, textAlign: 'center', lineHeight: 22 }}>{count(done.n, 'صنف واحد', 'صنفين', 'أصناف', 'صنف')} بقيمة {money(done.total, cur)}{done.debt > 0 ? `\nوانسجل عليك ${money(done.debt, cur)} للمورد «${done.sup}»` : ''}</T>
        </View>
        <Button title="استلام جديد" onPress={() => setDone(null)} />
        <Button title="رجوع للبضاعة" kind="ghost" onPress={close} />
      </Screen>
    );
  }

  return (
    <Screen bg={C.page}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <BackButton onPress={close} />
        <View>
          <T weight="semibold" style={{ fontSize: 22 }} accessibilityRole="header">استلام بضاعة</T>
          <T style={{ fontSize: 13, color: C.muted }}>اللي وصلك من المورد، بينضاف للمخزون</T>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <View style={{ flex: 1 }}><SearchBox value={q} onChangeText={(v) => { const c = latin(v).trim(); if (c.length >= 6 && byCode(c)) return; setQ(v); }} placeholder="امسح أو اكتب الاسم" /></View>
        <ScanButton onPress={() => setScan(true)} label="امسح بالكاميرا" />
      </View>
      {scan ? <BarcodeScanner title="امسح اللي وصلك" continuous onCode={(c) => (byCode(c) ? { ok: true, text: '✓ انضاف' } : { ok: false, text: `ما في صنف بهاد الباركود (${c})` })} onClose={() => setScan(false)} /> : null}
      {found.length ? (
        <View style={{ backgroundColor: '#fff', borderRadius: 18, paddingHorizontal: 14 }}>
          {found.map((p, i) => (
            <Pressable key={p.id} onPress={() => addRow(p)} accessibilityRole="button" style={{ paddingVertical: 12, flexDirection: 'row', justifyContent: 'space-between', borderBottomWidth: i < found.length - 1 ? 1 : 0, borderBottomColor: '#EEF1F6' }}>
              <T weight="medium">{p.name}</T>
              <T style={{ fontSize: 12, color: C.muted }}>عندك {fmtQty(p, p.qty)}</T>
            </Pressable>
          ))}
        </View>
      ) : q.trim() ? (
        <View style={{ gap: 10 }}>
          <T style={{ color: C.muted, fontSize: 13 }}>ما لقينا هالصنف{shop.shop_type === 'clothes' ? '. ضيفه أول من «البضاعة».' : ''}</T>
          {shop.shop_type !== 'clothes' ? <Button title="+ ضيفه صنف جديد" kind="secondary" onPress={() => setMaking(q.trim())} /> : null}
        </View>
      ) : null}

      {rows.map((r) => {
        const units = unitsOf(r.p);
        const b = baseOf(r.p, r.unit, r.color) * num(r.qty);
        const cols = r.unit === 'series' ? colorsIn(r.p) : [];
        return (
          <Card key={r.key}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <T weight="semibold" style={{ fontSize: 15, flex: 1 }}>{r.p.name}</T>
              <Pressable onPress={() => setRows((x) => x.filter((y) => y.key !== r.key))} accessibilityLabel={`شيل ${r.p.name}`}><T style={{ color: C.red, fontSize: 13 }}>شيل</T></Pressable>
            </View>
            {units.length > 1 ? (
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {units.map(([u, l]) => (
                  <Pressable key={u} onPress={() => set(r.key, 'unit', u)} accessibilityRole="radio" accessibilityState={{ checked: r.unit === u }}
                    style={{ flex: 1, height: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: r.unit === u ? C.brand : C.page }}>
                    <T weight="medium" style={{ fontSize: 13, color: r.unit === u ? '#fff' : C.muted }}>{l}{u === 'pack' ? ` (${Number(r.p.pack_size)})` : u === 'series' ? ` (${baseOf(r.p, 'series', r.color)} قطع)` : ''}</T>
                  </Pressable>
                ))}
              </View>
            ) : null}
            {cols.length > 1 ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {[['', 'كل الألوان'], ...cols.map((c) => [c, c])].map(([c, l]) => (
                  <Pressable key={c || 'all'} onPress={() => set(r.key, 'color', c)} accessibilityRole="radio" accessibilityState={{ checked: r.color === c }}
                    style={{ height: 36, paddingHorizontal: 12, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: r.color === c ? C.accent : C.lineSoft }}>
                    <T weight="semibold" style={{ fontSize: 13, color: r.color === c ? C.accent : C.ink }}>{l}</T>
                  </Pressable>
                ))}
                <Pressable onPress={() => { const next = cols.find((c) => !rows.some((x) => x.p.id === r.p.id && x.color === c)); if (next) setRows((x) => [...x, { ...r, key: Date.now() + Math.random(), color: next, qty: '1' }]); }} accessibilityRole="button"
                  style={{ height: 36, paddingHorizontal: 12, borderRadius: 10, justifyContent: 'center', borderWidth: 1, borderStyle: 'dashed', borderColor: '#B8C4DA' }}>
                  <T style={{ fontSize: 13, color: C.accent }}>+ لون تاني</T>
                </Pressable>
              </View>
            ) : null}
            {r.p.has_variants && r.unit === 'piece' ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {(r.p.variants || []).map((v) => (
                  <Pressable key={v.id} onPress={() => set(r.key, 'vid', v.id)} accessibilityRole="radio" accessibilityState={{ checked: r.vid === v.id }}
                    style={{ minWidth: 48, height: 36, paddingHorizontal: 10, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: r.vid === v.id ? C.accent : C.lineSoft }}>
                    <T weight="semibold" style={{ color: r.vid === v.id ? C.accent : C.ink }}>{v.name}</T>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}><Field label={`الكمية (${(units.find((u) => u[0] === r.unit) || [, ''])[1]})`} value={r.qty} onChangeText={(t) => set(r.key, 'qty', t)} ltr keyboardType="decimal-pad" /></View>
              <View style={{ flex: 1 }}><Field label={`سعر ${(units.find((u) => u[0] === r.unit) || [, ''])[1]} عليك`} value={r.cost} onChangeText={(t) => set(r.key, 'cost', t)} placeholder="0" ltr keyboardType="decimal-pad" /></View>
            </View>
            <T style={{ fontSize: 12, color: C.muted }}>
              {r.unit === 'series' && num(r.qty) > 0
                ? `بينضاف: ${(r.p.variants || []).filter((v) => Number(v.series_qty) > 0 && (!r.color || v.color === r.color)).map((v) => `${v.name} +${Number(v.series_qty) * num(r.qty)}`).join('  ·  ')}`
                : `بينضاف ${isWeight(r.p) ? kg(b) : count(b, 'حبة وحدة', 'حبتين', 'حبات', 'حبة')}`}
              {num(r.cost) > 0 && b > 0 ? ` · ${isWeight(r.p) ? 'الكيلو' : r.p.has_variants ? 'القطعة' : 'الحبة'} عليك ${money(Math.round((num(r.qty) * num(r.cost) / b) * 100) / 100, cur)}` : ''}
              {num(r.qty) * num(r.cost) > 0 ? ` · المجموع ${money(num(r.qty) * num(r.cost), cur)}` : ''}
            </T>
          </Card>
        );
      })}

      {rows.length ? (
        <Card title="الحساب">
          <Field label="اسم المورد" value={supplier} onChangeText={setSupplier} placeholder="مثلاً: شركة الأمل" autoCapitalize="sentences" />
          {supHits.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: -6 }}>
              {supHits.map((x) => (
                <Pressable key={x.supplier_id} onPress={() => setSupplier(x.name)} accessibilityRole="button" style={{ paddingHorizontal: 12, height: 32, borderRadius: 99, justifyContent: 'center', backgroundColor: C.accentSoft }}>
                  <T style={{ fontSize: 12, color: C.accent }}>{x.name}</T>
                </Pressable>
              ))}
            </View>
          ) : null}
          {known && Number(known.balance) > 0 ? <T style={{ fontSize: 12, color: '#C2410C', marginTop: -6 }}>عليك إله من قبل {money(known.balance, cur)}</T> : supplier.trim() && !known && sups ? <T style={{ fontSize: 12, color: C.muted, marginTop: -6 }}>مورد جديد، رح ينضاف لحاله</T> : null}
          <View style={{ flexDirection: 'row', backgroundColor: C.page, borderRadius: 14, padding: 4, gap: 4 }}>
            {[['cash', 'دفعت كاش'], ['transfer', 'دفعت تحويل'], ['later', 'لسا ما دفعت']].map(([id, l]) => (
              <Pressable key={id} onPress={() => setMethod(id)} accessibilityRole="radio" accessibilityState={{ checked: method === id }} accessibilityLabel={l}
                style={{ flex: 1, height: 42, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: id === method ? '#fff' : 'rgba(255,255,255,0.45)' }}>
                <T weight={id === method ? 'semibold' : 'regular'} style={{ fontSize: 12, textAlign: 'center', color: id === method ? C.accent : C.muted }}>{l}</T>
              </Pressable>
            ))}
          </View>
          {method !== 'later' ? (
            <Field label="قديش دفعت هلأ؟" value={paid} onChangeText={setPaid} amount={cur} placeholder={`${Math.round(total * 100) / 100} (كله)`} ltr keyboardType="decimal-pad" />
          ) : null}
          {method !== 'later' && paid.trim() !== '' && num(paid) < total ? <T style={{ fontSize: 12, color: '#C2410C', marginTop: -6 }}>الباقي {money(total - num(paid), cur)} بينسجل دين عليك للمورد</T> : null}
          {method === 'later' ? <T style={{ fontSize: 12, color: '#C2410C', marginTop: -6 }}>كل المبلغ بينسجل دين عليك للمورد</T> : null}
          {method !== 'later' ? (
            <Pressable onPress={() => setAsExpense(!asExpense)} accessibilityRole="checkbox" accessibilityState={{ checked: asExpense }} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: C.accent, backgroundColor: asExpense ? C.brand : '#fff', alignItems: 'center', justifyContent: 'center' }}>{asExpense ? <T style={{ color: '#fff', fontSize: 13 }}>✓</T> : null}</View>
              <T style={{ fontSize: 13, flex: 1 }}>سجّلها بالمصاريف{method === 'cash' ? ' (بتنخصم من الكاش اللي معك)' : ''}</T>
            </Pressable>
          ) : null}
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <T weight="semibold">المجموع</T><T weight="bold" style={{ fontSize: 17 }}>{money(total, cur)}</T>
          </View>
        </Card>
      ) : (
        <Card><T style={{ color: C.muted, textAlign: 'center', lineHeight: 22 }}>دوّر على الأصناف اللي وصلتك أو امسح باركودها، وحط الكمية وسعرها عليك.</T></Card>
      )}
      <Notice text={err} />
      {rows.length ? <Button title="ضيف البضاعة للمخزون" onPress={save} loading={busy} /> : null}
    </Screen>
  );
}
