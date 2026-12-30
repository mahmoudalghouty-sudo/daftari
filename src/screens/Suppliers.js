import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Pressable, Linking } from 'react-native';
import { C, F, T, Screen, BackButton, Field, Button, Notice, Svg, Path, CountUp } from '../ui';
import { supabase, niceError } from '../supabase';
import { useShop, money, num, count } from '../store';
import { SearchBox, Card } from './Inventory';
import { TextInput } from '../Input';
import { has, initial } from '../text';

export const canSuppliers = (can) => can('stock') || can('expense') || can('reports');

export function useSuppliers(tick) {
  const { shop } = useShop();
  const [list, setList] = useState(null);
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('supplier_balances').select('*').eq('shop_id', shop.id).eq('active', true).order('name');
    if (!error) setList(data || []); else setList((l) => l || []);
  }, [shop.id]);
  useEffect(() => { load(); }, [load, tick]);
  return [list, load];
}

// زبائن / موردين
export function DebtSwitch({ value, onChange }) {
  return (
    <View style={{ flexDirection: 'row', backgroundColor: '#E6EBF4', borderRadius: 14, padding: 4 }}>
      {[['customers', 'الزباين (إلك)'], ['suppliers', 'الموردين (عليك)']].map(([id, l]) => (
        <Pressable key={id} onPress={() => onChange(id)} accessibilityRole="tab" accessibilityState={{ selected: value === id }} accessibilityLabel={l}
          style={{ flex: 1, height: 40, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: value === id ? '#fff' : 'transparent' }}>
          <T weight={value === id ? 'semibold' : 'regular'} style={{ fontSize: 14, color: value === id ? C.accent : C.muted }}>{l}</T>
        </Pressable>
      ))}
    </View>
  );
}

export function SuppliersList({ openSupplier, newSupplier, toCustomers }) {
  const { cur, can } = useShop();
  const [list] = useSuppliers();
  const [q, setQ] = useState('');
  const owe = (list || []).filter((s) => Number(s.balance) > 0);
  const total = owe.reduce((a, s) => a + Number(s.balance), 0);
  const shown = useMemo(() => {
    const s = q.trim();
    const l = s ? (list || []).filter((x) => has(x.name, s) || has(x.phone, s)) : (list || []);
    return [...l].sort((a, b) => Number(b.balance) - Number(a.balance));
  }, [list, q]);

  return (
    <Screen bg={C.page}>
      <View style={{ gap: 2 }}>
        <T weight="semibold" style={{ fontSize: 22 }} accessibilityRole="header">الديون</T>
        <T style={{ fontSize: 13, color: C.muted }}>قديش عليك لكل مورد</T>
      </View>
      <DebtSwitch value="suppliers" onChange={(v) => v === 'customers' && toCustomers()} />
      <View style={{ backgroundColor: '#7C2D12', borderRadius: 24, padding: 20, gap: 6 }}>
        <T style={{ fontSize: 14, color: '#FED7AA' }}>مجموع اللي عليك للموردين</T>
        <CountUp weight="bold" style={{ fontSize: 32, color: '#fff' }} value={total} format={(x) => money(x, cur)} />
        <T style={{ fontSize: 13, color: '#FED7AA' }}>{owe.length ? `عند ${count(owe.length, 'مورد واحد', 'موردين', 'موردين', 'مورد')}` : 'ما عليك إشي لحدا'}</T>
      </View>
      {(list || []).length > 4 ? <SearchBox value={q} onChangeText={setQ} placeholder="اسم المورد…" /> : null}
      <View style={{ backgroundColor: '#fff', borderRadius: 22, paddingHorizontal: 16 }}>
        {list === null ? <T style={{ color: C.muted, textAlign: 'center', paddingVertical: 24 }}>لحظة…</T> :
          shown.length === 0 ? <T style={{ color: C.muted, textAlign: 'center', paddingVertical: 24, lineHeight: 22 }}>{list.length ? 'ما في حدا بهالاسم' : 'لسا ما في موردين.\nلما تستلم بضاعة وتكتب اسم المورد، بينضاف هون لحاله.'}</T> :
          shown.map((s, i) => {
            const b = Number(s.balance);
            return (
              <Pressable key={s.supplier_id} onPress={() => openSupplier(s.supplier_id)} accessibilityRole="button" accessibilityLabel={`${s.name} ${b}`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: i < shown.length - 1 ? 1 : 0, borderBottomColor: '#EEF1F6' }}>
                <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: b > 0 ? '#FFEDD5' : C.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
                  <T weight="semibold" style={{ color: b > 0 ? '#C2410C' : C.accent }}>{initial(s.name)}</T>
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <T weight="medium" style={{ fontSize: 14 }}>{s.name}</T>
                  <T style={{ fontSize: 12, color: C.muted }}>{b > 0 ? (s.last_pay ? `آخر دفعة ${when(s.last_pay)}` : 'لسا ما دفعتله') : b < 0 ? 'إلك عنده' : 'خالص'}</T>
                </View>
                <T weight="semibold" style={{ fontSize: 15, color: b > 0 ? '#C2410C' : C.green }}>{money(Math.abs(b), cur)}</T>
              </Pressable>
            );
          })}
      </View>
      {can('stock') || can('expense') ? <Button title="+ مورد جديد" kind="secondary" onPress={newSupplier} /> : null}
    </Screen>
  );
}

const when = (d) => new Date(d).toLocaleDateString('ar-JO-u-nu-latn', { day: 'numeric', month: 'long' });

export function NewSupplier({ close }) {
  const { shop } = useShop();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [old, setOld] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const { can } = useShop();
  async function save() {
    setErr('');
    if (!name.trim()) return setErr('اكتب اسم المورد');
    setBusy(true);
    const { data, error } = await supabase.rpc('add_supplier', { p_shop: shop.id, p_name: name, p_phone: phone || null });
    if (!error && num(old) > 0 && can('expense')) {
      const r = await supabase.rpc('supplier_move', { p_shop: shop.id, p_supplier: data, p_kind: 'old', p_amount: num(old), p_note: 'حساب قديم' });
      if (r.error) { setBusy(false); return setErr(niceError(r.error)); }
    }
    setBusy(false);
    if (error) return setErr(niceError(error));
    close(data);
  }
  return (
    <Screen bg={C.page}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <BackButton onPress={() => close(null)} />
        <T weight="semibold" style={{ fontSize: 22 }} accessibilityRole="header">مورد جديد</T>
      </View>
      <Card>
        <Field label="اسم المورد أو الشركة" value={name} onChangeText={setName} placeholder="مثلاً: شركة الأمل" autoCapitalize="sentences" />
        <Field label="رقم جواله (اختياري)" value={phone} onChangeText={setPhone} placeholder="059xxxxxxx" ltr keyboardType="phone-pad" />
        {can('expense') ? <Field label="عليك إله من قبل؟ (اختياري)" value={old} onChangeText={setOld} placeholder="0" ltr keyboardType="decimal-pad" /> : null}
      </Card>
      <Notice text={err} />
      <Button title="احفظ المورد" onPress={save} loading={busy} />
    </Screen>
  );
}

export function SupplierPage({ id, close }) {
  const { shop, cur, can, isOwner } = useShop();
  const [s, setS] = useState(null);
  const [moves, setMoves] = useState([]);
  const [mode, setMode] = useState(null); // 'pay' | 'old'
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('transfer');
  const [asExp, setAsExp] = useState(true);
  const [note, setNote] = useState('');
  const [del, setDel] = useState(null);
  const [open, setOpen] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [a, b] = await Promise.all([
      supabase.from('supplier_balances').select('*').eq('supplier_id', id).maybeSingle(),
      supabase.from('supplier_moves').select('*, purchases(id, total, paid, purchase_items(name, unit, unit_qty, unit_cost, line_total))').eq('supplier_id', id).order('created_at', { ascending: false }).limit(60),
    ]);
    if (a.data) setS(a.data);
    setMoves(b.data || []);
  }, [id]);
  useEffect(() => { load(); }, [load]);

  async function submit() {
    setErr('');
    const v = num(amount);
    if (v <= 0) return setErr('اكتب المبلغ');
    if (mode === 'pay' && v > Number(s.balance) + 0.001) return setErr(`المبلغ أكتر من اللي عليك (${money(s.balance, cur)})`);
    setBusy(true);
    const { error } = await supabase.rpc('supplier_move', { p_shop: shop.id, p_supplier: id, p_kind: mode, p_amount: v, p_method: method, p_note: note.trim() || null, p_as_expense: asExp });
    setBusy(false);
    if (error) return setErr(niceError(error));
    setMode(null); setAmount(''); setNote(''); load();
  }
  async function remove(m) {
    setErr('');
    const { error } = await supabase.rpc('delete_supplier_move', { p_move: m.id });
    if (error) return setErr(niceError(error));
    setDel(null); load();
  }

  if (!s) return <Screen><BackButton onPress={close} /><T style={{ color: C.muted }}>لحظة…</T></Screen>;
  const bal = Number(s.balance);

  return (
    <Screen bg={C.page}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <BackButton onPress={close} />
        <View style={{ flex: 1 }}>
          <T weight="semibold" style={{ fontSize: 20 }} accessibilityRole="header">{s.name}</T>
          {s.phone ? <T style={{ fontSize: 13, color: C.muted, writingDirection: 'ltr' }}>{s.phone}</T> : null}
        </View>
        {s.phone ? (
          <Pressable onPress={() => Linking.openURL(`tel:${s.phone}`)} accessibilityLabel="اتصل فيه" style={{ width: 44, height: 44, borderRadius: 14, borderWidth: 1, borderColor: C.lineSoft, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={C.accent} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><Path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2" /></Svg>
          </Pressable>
        ) : null}
      </View>
      <View style={{ backgroundColor: '#fff', borderRadius: 24, padding: 20, alignItems: 'center', gap: 6 }}>
        <T style={{ fontSize: 14, color: C.muted }}>{bal > 0 ? 'عليك إله' : bal < 0 ? 'إلك عنده' : 'ما عليك إشي'}</T>
        <T weight="bold" style={{ fontSize: 38, color: bal > 0 ? '#C2410C' : C.green }}>{money(Math.abs(bal), cur)}</T>
        <T style={{ fontSize: 12, color: C.muted }}>اشتريت منه بالمجموع {money(s.bought, cur)}</T>
      </View>

      {mode ? (
        <Card title={mode === 'pay' ? 'دفعتله' : 'حساب قديم عليك إله'}>
          <TextInput value={amount} onChangeText={setAmount} amount={cur} keyboardType="decimal-pad" placeholder={mode === 'pay' && bal > 0 ? String(bal) : '0'} autoFocus accessibilityLabel="المبلغ"
            style={{ height: 56, borderRadius: 16, borderWidth: 2, borderColor: C.accent, fontFamily: F.semibold, fontSize: 22, color: C.ink, textAlign: 'center', outlineStyle: 'none' }} />
          {mode === 'pay' ? (
            <>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Pill on={amount === String(bal)} label="كل الحساب" onPress={() => setAmount(String(bal))} />
                <Pill on={method === 'transfer'} label="تحويل" onPress={() => setMethod('transfer')} />
                <Pill on={method === 'cash'} label="كاش" onPress={() => setMethod('cash')} />
              </View>
              <Pressable onPress={() => setAsExp(!asExp)} accessibilityRole="checkbox" accessibilityState={{ checked: asExp }} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: C.accent, backgroundColor: asExp ? C.brand : '#fff', alignItems: 'center', justifyContent: 'center' }}>{asExp ? <T style={{ color: '#fff', fontSize: 13 }}>✓</T> : null}</View>
                <T style={{ fontSize: 13, flex: 1 }}>سجّلها بالمصاريف{method === 'cash' ? ' (بتنخصم من الكاش اللي معك)' : ''}</T>
              </Pressable>
            </>
          ) : null}
          <Field label="ملاحظة (اختياري)" value={note} onChangeText={setNote} placeholder={mode === 'pay' ? 'مثلاً: دفعة أولى' : 'مثلاً: من الشهر الماضي'} autoCapitalize="sentences" />
          <Notice text={err} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><Button title="احفظ" onPress={submit} loading={busy} /></View>
            <View style={{ flex: 1 }}><Button title="إلغاء" kind="ghost" onPress={() => { setMode(null); setErr(''); }} /></View>
          </View>
        </Card>
      ) : can('expense') ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {bal > 0 ? <View style={{ flex: 1 }}><Button title="سجّل دفعة" onPress={() => { setMode('pay'); setMethod('transfer'); }} /></View> : null}
          <View style={{ flex: 1 }}><Button title="حساب قديم" kind="secondary" onPress={() => setMode('old')} /></View>
        </View>
      ) : null}
      {!mode ? <Notice text={err} /> : null}

      <View style={{ backgroundColor: '#fff', borderRadius: 22, padding: 16, gap: 4 }}>
        <T weight="semibold" style={{ fontSize: 16, marginBottom: 6 }}>الحركات</T>
        {moves.length === 0 ? <T style={{ color: C.muted }}>ما في حركات</T> : moves.map((m, i) => {
          const ret = m.kind === 'return';
          const pay = m.kind === 'pay' || ret; // الاثنين بينزّلوا من اللي عليك
          const items = m.kind === 'buy' && m.purchases ? m.purchases.purchase_items || [] : [];
          const title = m.kind === 'buy' ? 'استلمت بضاعة' : m.kind === 'old' ? 'حساب قديم' : ret ? 'رجّعتله بضاعة' : 'دفعتله';
          const sub = m.kind === 'buy' ? count(items.length, 'صنف واحد', 'صنفين', 'أصناف', 'صنف') : m.kind === 'pay' ? `${m.method === 'cash' ? 'كاش' : 'تحويل'}${m.note ? ' · ' + m.note : ''}` : (m.note || '');
          const canDel = isOwner && m.kind !== 'buy' && !m.purchase_id;
          return (
            <View key={m.id} style={{ borderBottomWidth: i < moves.length - 1 ? 1 : 0, borderBottomColor: '#EEF1F6' }}>
              <Pressable onPress={() => (m.kind === 'buy' ? setOpen(open === m.id ? null : m.id) : canDel && setDel(del === m.id ? null : m.id))} accessibilityRole="button" accessibilityLabel={`${title} ${m.amount}`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
                <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: pay ? C.greenSoft : '#FFEDD5', alignItems: 'center', justifyContent: 'center' }}>
                  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={pay ? C.green : '#C2410C'} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Path d={pay ? 'M12 19V5M6 11l6-6 6 6' : 'M12 5v14M6 13l6 6 6-6'} /></Svg>
                </View>
                <View style={{ flex: 1 }}>
                  <T weight="medium" style={{ fontSize: 14 }}>{title}</T>
                  <T style={{ fontSize: 12, color: C.muted }}>{when(m.created_at)}{sub ? ' · ' + sub : ''}</T>
                </View>
                <T weight="semibold" style={{ fontSize: 15, color: pay ? C.green : '#C2410C' }}>{pay ? '−' : '+'} {money(m.amount, cur)}</T>
              </Pressable>
              {open === m.id ? (
                <View style={{ backgroundColor: C.page, borderRadius: 12, padding: 10, marginBottom: 10, gap: 4 }}>
                  {items.map((it, j) => (
                    <View key={j} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <T style={{ fontSize: 12, flex: 1 }}>{it.name} · {Number(it.unit_qty)} {UNIT[it.unit] || ''} × {money(it.unit_cost, cur)}</T>
                      <T style={{ fontSize: 12 }}>{money(it.line_total, cur)}</T>
                    </View>
                  ))}
                </View>
              ) : null}
              {del === m.id ? (
                <View style={{ flexDirection: 'row', gap: 8, paddingBottom: 10 }}>
                  <Pressable onPress={() => remove(m)} accessibilityRole="button" style={{ flex: 1, paddingVertical: 10, borderRadius: 12, backgroundColor: C.redSoft, alignItems: 'center' }}>
                    <T weight="semibold" style={{ fontSize: 13, color: C.red }}>امسح هاي الحركة (انسجلت غلط)</T>
                  </Pressable>
                  <Pressable onPress={() => setDel(null)} accessibilityRole="button" style={{ paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12, backgroundColor: C.page, alignItems: 'center' }}>
                    <T style={{ fontSize: 13 }}>لا</T>
                  </Pressable>
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
    </Screen>
  );
}

const UNIT = { pack: 'كرتونة', weight: 'كغ', series: 'سيري', piece: 'حبة' };
const Pill = ({ on, label, onPress }) => (
  <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} style={{ flex: 1, height: 42, borderRadius: 12, borderWidth: on ? 2 : 1, borderColor: on ? C.accent : C.lineSoft, backgroundColor: on ? C.accentTint : '#fff', alignItems: 'center', justifyContent: 'center' }}>
    <T weight="medium" style={{ fontSize: 13, color: on ? C.accent : C.ink }}>{label}</T>
  </Pressable>
);
