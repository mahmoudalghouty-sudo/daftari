import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Pressable, Linking } from 'react-native';
import { C, F, T, Screen, BackButton, Field, Button, Notice, Svg, Path, useClear, CountUp, Reveal } from '../ui';
import { Empty } from '../Empty';
import { supabase, niceError } from '../supabase';
import { useShop, money, num, fit } from '../store';
import { SearchBox, Chips, Card } from './Inventory';
import { DebtSwitch, canSuppliers } from './Suppliers';
import { cacheGet, cacheSet, saveRow, isNetErr, markOffline, onSynced, isOnline } from '../offline';
import { TextInput } from '../Input';
import { has, latin, norm, initial } from '../text';

// تعديل رصيد زبون على الجهاز (لما نشتغل بدون نت)
export async function bumpCustomer(shopId, cust, delta, isPay) {
  const key = 'customers:' + shopId;
  const list = (await cacheGet(key, [])) || [];
  const now = new Date().toISOString();
  let found = false;
  const next = list.map((c) => {
    if (c.customer_id !== cust.customer_id) return c;
    found = true;
    return { ...c, balance: Number(c.balance) + delta, last_pay: isPay ? now : c.last_pay, first_take: c.first_take || (isPay ? null : now), last_move: now };
  });
  if (!found) next.push({ shop_id: shopId, customer_id: cust.customer_id, name: cust.name, phone: cust.phone || null, balance: delta, last_pay: isPay ? now : null, first_take: isPay ? null : now, last_move: now });
  await cacheSet(key, next);
}

const DAY = 86400000;
export function daysSince(c) {
  const ref = c.last_pay || c.first_take;
  return ref ? Math.max(0, Math.floor((Date.now() - new Date(ref)) / DAY)) : 0;
}
export function ago(c) {
  const d = daysSince(c);
  const w = d <= 0 ? 'اليوم' : d === 1 ? 'مبارح' : d === 2 ? 'يومين' : d <= 10 ? `${d} أيام` : `${d} يوم`;
  return c.last_pay ? (d <= 0 ? 'دفع اليوم' : `آخر دفعة من ${w}`) : (d <= 0 ? 'عليه من اليوم' : `عليه من ${w}`);
}
export const isLate = (c) => Number(c.balance) > 0 && daysSince(c) > 30;

export function waNumber(phone) {
  let d = latin(phone).replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0')) d = '970' + d.slice(1);
  if (d.length === 9) d = '970' + d;
  return d;
}

export function useCustomers() {
  const { shop } = useShop();
  const [list, setList] = useState(null);
  const load = useCallback(async () => {
    const key = 'customers:' + shop.id;
    const cached = await cacheGet(key);
    if (cached) setList((x) => x || cached);
    if (!isOnline()) return setList(cached || []);
    try {
      const { data, error } = await supabase.from('customer_balances').select('*').eq('shop_id', shop.id).order('balance', { ascending: false });
      if (error) { if (isNetErr(error)) markOffline(); setList(await cacheGet(key, [])); return; }
      setList(data || []); cacheSet(key, data || []);
    } catch (e) { markOffline(); setList(await cacheGet(key, [])); }
  }, [shop.id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => onSynced(() => load()), [load]);
  return [list, load];
}

export function Debts({ openCustomer, newDebt, toSuppliers }) {
  const { shop, cur, can } = useShop();
  const [list] = useCustomers();
  const [q, setQ] = useState('');
  const [f, setF] = useState('all');
  const [collected, setCollected] = useState(0);

  useEffect(() => {
    const start = new Date(); start.setDate(1); start.setHours(0, 0, 0, 0);
    supabase.from('debt_moves').select('amount').eq('shop_id', shop.id).eq('kind', 'pay').gte('created_at', start.toISOString())
      .then(({ data }) => { if (data) setCollected(data.reduce((a, r) => a + Number(r.amount), 0)); }, () => {});
  }, [shop.id]);

  const owing = (list || []).filter((c) => Number(c.balance) > 0);
  const total = owing.reduce((a, c) => a + Number(c.balance), 0);
  const shown = useMemo(() => {
    const s = q.trim();
    let l = s ? (list || []).filter((c) => has(c.name, s) || has(c.phone, s)) : (list || []).filter((c) => Number(c.balance) !== 0);
    if (f === 'late') l = l.filter(isLate);
    if (f === 'big') l = [...l].sort((a, b) => Number(b.balance) - Number(a.balance));
    return l;
  }, [list, q, f]);

  return (
    <Screen bg={C.page}>
      <View style={{ gap: 2 }}>
        <T weight="semibold" style={{ fontSize: 22 }} accessibilityRole="header">الديون</T>
        <T style={{ fontSize: 13, color: C.muted }}>مين عليه وقديش</T>
      </View>
      {toSuppliers && canSuppliers(can) ? <DebtSwitch value="customers" onChange={(v) => v === 'suppliers' && toSuppliers()} /> : null}
      <View style={{ backgroundColor: C.brand, borderRadius: 24, padding: 20, gap: 14 }}>
        <View style={{ gap: 6 }}>
          <T style={{ fontSize: 14, color: '#D9D9EC' }}>مجموع الديون اللي إلك</T>
          <CountUp weight="bold" style={{ fontSize: 32, color: '#fff' }} value={total} format={(x) => money(x, cur)} />
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Mini label="عليهم ديون" value={owing.length === 0 ? "ولا حدا" : owing.length === 1 ? "زبون واحد" : owing.length === 2 ? "زبونين" : owing.length <= 10 ? `${owing.length} زباين` : `${owing.length} زبون`} />
          <Mini label="انحصّل هالشهر" value={money(collected, cur)} />
        </View>
      </View>
      <SearchBox value={q} onChangeText={setQ} placeholder="اسم الزبون أو رقم جواله…" />
      <Chips value={f} onChange={setF} items={[['all', 'الكل'], ['late', 'متأخرين'], ['big', 'الأكبر دين']]} />
      <View style={{ backgroundColor: '#fff', borderRadius: 22, paddingHorizontal: 16 }}>
        {list === null ? <T style={{ color: C.muted, textAlign: 'center', paddingVertical: 24 }}>لحظة…</T> :
          shown.length === 0 ? <Empty art="book" text={list.length ? 'ما في حدا هون' : 'دفتر الديون فاضي'} sub={list.length ? null : 'الله يديمها عليك'} /> :
          shown.map((c, i) => {
            const late = isLate(c);
            const d = daysSince(c);
            return (
              <Pressable key={c.customer_id} onPress={() => openCustomer(c.customer_id)} accessibilityRole="button"
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: i < shown.length - 1 ? 1 : 0, borderBottomColor: '#EEF1F6' }}>
                <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: late ? C.redSoft : C.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
                  <T weight="semibold" style={{ color: late ? C.red : C.accent }}>{initial(c.name)}</T>
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <T weight="medium" style={{ fontSize: 14 }}>{c.name}{c.phone && (list || []).some((x) => x !== c && norm(x.name) === norm(c.name)) ? <T style={{ fontSize: 12, color: C.muted }}>{' \u2066' + c.phone + '\u2069'}</T> : null}</T>
                  <T style={{ fontSize: 12, color: late ? C.red : C.muted }}>
                    {Number(c.balance) < 0 ? 'إله عندك رصيد' : Number(c.balance) === 0 ? 'ما عليه إشي' : `${late ? 'متأخر · ' : ''}${ago(c)}`}
                  </T>
                </View>
                <T weight="semibold" style={{ fontSize: 15, color: Number(c.balance) < 0 ? C.green : late ? C.red : C.ink }}>{money(Math.abs(Number(c.balance)), cur)}</T>
              </Pressable>
            );
          })}
      </View>
      {can('debt') ? <Button title="+ دين جديد" onPress={newDebt} /> : null}
    </Screen>
  );
}

const Mini = ({ label, value }) => (
  <View style={{ flex: 1, backgroundColor: '#2E2E57', borderRadius: 14, padding: 12, gap: 2 }}>
    <T style={{ fontSize: 12, color: '#D9D9EC' }}>{label}</T>
    <T weight="semibold" numberOfLines={1} style={{ fontSize: fit(value, 16, 13), lineHeight: 24, color: '#fff' }}>{value}</T>
  </View>
);

// اختيار زبون (أو إضافة جديد) — بنستخدمها بالدين الجديد وبالكاشير
export function CustomerPicker({ value, onChange }) {
  const { shop } = useShop();
  const [list, reload] = useCustomers();
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);
  const [same, setSame] = useState(false); // حذّرناه إنه الاسم موجود
  useEffect(() => { setErr(''); setSame(false); }, [name, phone]);
  const s = q.trim();
  const all = value && !(list || []).some((c) => c.customer_id === value.customer_id) ? [value, ...(list || [])] : (list || []);
  const shown = all.filter((c) => !s || has(c.name, s) || has(c.phone, s)).slice(0, 6);

  async function add() {
    if (!name.trim()) return setErr('اكتب اسم الزبون');
    if (saving) return;
    const twin = (list || []).find((c) => norm(c.name) === norm(name));
    if (twin && !same) { setSame(true); return setErr(`في زبون اسمه «${twin.name}»${twin.phone ? ` (${twin.phone})` : ''}. إذا هاد غيره، ميّزه برقم أو لقب، أو اكبس «ضيفه» كمان مرة.`); }
    setSaving(true);
    // أونلاين: أي حدا بالمحل بقدر يضيف زبون (للرصيد والحجز والتبليغ)
    if (isOnline()) {
      const { data: id, error } = await supabase.rpc('add_customer', { p_shop: shop.id, p_name: name.trim(), p_phone: phone.trim() || null });
      if (!error) {
        onChange({ customer_id: id, name: name.trim(), phone: phone.trim() || null, balance: 0 });
        setAdding(false); setName(''); setPhone(''); setSaving(false); reload();
        return;
      }
      if (!isNetErr(error)) { setSaving(false); return setErr(niceError(error)); }
    }
    const r = await saveRow('customers', { shop_id: shop.id, name: name.trim(), phone: phone.trim() || null });
    if (r.error) { setSaving(false); return setErr(niceError(r.error)); }
    const c = { customer_id: r.row.id, name: r.row.name, phone: r.row.phone, balance: 0 };
    if (r.offline) await bumpCustomer(shop.id, c, 0, false);
    onChange(c);
    setAdding(false); setName(''); setPhone(''); setSaving(false);
    reload();
  }

  if (adding) {
    return (
      <Reveal><View style={{ gap: 10 }}>
        <Field label="اسم الزبون" value={name} onChangeText={setName} placeholder="مثلاً: أبو أحمد" autoCapitalize="words" />
        <Field label="رقم جواله (اختياري)" value={phone} onChangeText={setPhone} placeholder="059x xxx xxx" ltr keyboardType="phone-pad" />
        <Notice text={err} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><Button title="ضيفه" onPress={add} loading={saving} /></View>
          <View style={{ flex: 1 }}><Button title="إلغاء" kind="ghost" onPress={() => setAdding(false)} /></View>
        </View>
      </View></Reveal>
    );
  }
  return (
    <View style={{ gap: 8 }}>
      <SearchBox value={q} onChangeText={setQ} placeholder="اسم الزبون أو رقمه" />
      {shown.map((c) => {
        const on = value && value.customer_id === c.customer_id;
        return (
          <Pressable key={c.customer_id} onPress={() => onChange(c)} accessibilityRole="radio" accessibilityState={{ checked: !!on }}
            style={{ borderRadius: 14, padding: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderWidth: on ? 2 : 1, borderColor: on ? C.accent : C.lineSoft, backgroundColor: on ? C.accentTint : '#fff' }}>
            <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              {on ? <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" style={{ color: '#fff', fontSize: 13 }}>✓</T></View> : null}
              <View style={{ flex: 1, minWidth: 0 }}>
                <T weight={on ? 'semibold' : 'medium'} numberOfLines={2} style={{ fontSize: 14 }}>{c.name}</T>
                {c.phone ? <T style={{ fontSize: 12, color: C.muted }}>{'\u2066' + c.phone + '\u2069'}</T> : null}
              </View>
            </View>
            {Number(c.balance) > 0 ? <T style={{ fontSize: 12, color: C.red }}>عليه {money(c.balance, shop.currency)}</T> : Number(c.balance) < 0 ? <T style={{ fontSize: 12, color: C.green }}>إله عندك {money(-c.balance, shop.currency)}</T> : null}
          </Pressable>
        );
      })}
      <Pressable onPress={() => { setAdding(true); setName(s); }} style={{ paddingVertical: 6 }}>
        <T weight="medium" style={{ fontSize: 14, color: C.accent }}>+ زبون جديد</T>
      </Pressable>
    </View>
  );
}

export function NewDebt({ close }) {
  const { shop, cur } = useShop();
  const [cust, setCust] = useState(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useClear(setErr, [cust, amount]);
  async function save() {
    if (!cust) return setErr('اختار الزبون من القائمة، ولو جديد اكبس «+ زبون جديد» وبعدها «ضيفه»');
    if (num(amount) <= 0) return setErr('اكتب المبلغ');
    setBusy(true);
    const r = await saveRow('debt_moves', { shop_id: shop.id, customer_id: cust.customer_id, kind: 'take', amount: num(amount), note: note.trim() || null, created_at: new Date().toISOString() });
    setBusy(false);
    if (r.error) return setErr(niceError(r.error));
    if (r.offline) await bumpCustomer(shop.id, cust, num(amount), false);
    close(cust.customer_id);
  }
  return (
    <Screen bg={C.page}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <BackButton onPress={() => close()} />
        <T weight="semibold" style={{ fontSize: 22 }} accessibilityRole="header">دين جديد</T>
      </View>
      <Card title="على مين؟"><CustomerPicker value={cust} onChange={setCust} /></Card>
      <Card title="قديش؟">
        <Field label={`المبلغ (${cur === 'ILS' ? '₪' : cur})`} value={amount} onChangeText={setAmount} amount={cur} placeholder="0" ltr keyboardType="decimal-pad" />
        <Field label="ملاحظة (اختياري)" value={note} onChangeText={setNote} placeholder="مثلاً: بضاعة من غير فاتورة" autoCapitalize="sentences" />
      </Card>
      <Notice text={err} />
      <Button title="سجّل الدين" onPress={save} loading={busy} />
    </Screen>
  );
}

export function CustomerPage({ id, close }) {
  const { shop, cur, can, isOwner } = useShop();
  const [del, setDel] = useState(null);
  async function removeMove(m) {
    setErr('');
    const { error } = await supabase.rpc('delete_debt_move', { p_move: m.id });
    if (error) return setErr(niceError(error));
    setDel(null); load();
  }
  const [c, setC] = useState(null);
  const [moves, setMoves] = useState([]);
  const [paying, setPaying] = useState(false);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('transfer');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useClear(setErr, [amount, method, paying]);

  const load = useCallback(async () => {
    const fromCache = async () => {
      const list = (await cacheGet('customers:' + shop.id, [])) || [];
      const cc = list.find((x) => x.customer_id === id);
      if (cc) setC(cc);
      setMoves(await cacheGet('moves:' + id, []));
    };
    if (!isOnline()) return fromCache();
    try {
      const [a, b] = await Promise.all([
        supabase.from('customer_balances').select('*').eq('customer_id', id).maybeSingle(),
        supabase.from('debt_moves').select('*, sales(invoice_no)').eq('customer_id', id).order('created_at', { ascending: false }).limit(50),
      ]);
      if ((a.error && isNetErr(a.error)) || (b.error && isNetErr(b.error))) { markOffline(); return fromCache(); }
      if (a.data) setC(a.data); else return fromCache();
      setMoves(b.data || []); cacheSet('moves:' + id, b.data || []);
    } catch (e) { markOffline(); fromCache(); }
  }, [id, shop.id]);
  useEffect(() => { load(); }, [load]);

  async function pay() {
    setErr('');
    const v = num(amount); const back = paying === 'back'; // رجّعنا للزبون مصاري كانت إله
    if (v <= 0) return setErr(back ? 'اكتب المبلغ اللي رجّعته' : 'اكتب المبلغ اللي دفعه');
    if (back && v > 0.001 - Number(c.balance)) return setErr(`المبلغ أكبر من اللي إله (${money(-c.balance, cur)})`);
    if (!back && v > Number(c.balance) + 0.001) return setErr(`المبلغ أكبر من اللي عليه (${money(c.balance, cur)})`);
    setBusy(true);
    const r = await saveRow('debt_moves', { shop_id: shop.id, customer_id: id, kind: back ? 'take' : 'pay', amount: v, method, created_at: new Date().toISOString() });
    setBusy(false);
    if (r.error) return setErr(niceError(r.error));
    setPaying(false); setAmount('');
    if (r.offline) {
      await bumpCustomer(shop.id, c, back ? v : -v, !back);
      const mv = [{ ...r.row, sales: null, offline: true }, ...moves];
      setMoves(mv); cacheSet('moves:' + id, mv);
      setC({ ...c, balance: Number(c.balance) + (back ? v : -v), last_pay: back ? c.last_pay : r.row.created_at });
      return;
    }
    load();
  }

  if (!c) return <Screen><BackButton onPress={close} /><T style={{ color: C.muted }}>لحظة…</T></Screen>;
  const bal = Number(c.balance);
  const msg = `مرحبا ${c.name}، بنذكّرك إنه في عليك ${money(bal, cur)} عند ${shop.name}. بتقدر تحوّلهم وقت ما يناسبك. شكراً إلك.`;

  return (
    <Screen bg={C.page}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <BackButton onPress={close} />
        <View style={{ flex: 1 }}>
          <T weight="semibold" style={{ fontSize: 20 }} accessibilityRole="header">{c.name}</T>
          {c.phone ? <T style={{ fontSize: 13, color: C.muted, writingDirection: 'ltr' }}>{c.phone}</T> : null}
        </View>
        {c.phone ? (
          <Pressable onPress={() => Linking.openURL(`tel:${c.phone}`)} accessibilityLabel="اتصل فيه" style={{ width: 44, height: 44, borderRadius: 14, borderWidth: 1, borderColor: C.lineSoft, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={C.accent} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><Path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2" /></Svg>
          </Pressable>
        ) : null}
      </View>
      <View style={{ backgroundColor: '#fff', borderRadius: 24, padding: 20, alignItems: 'center', gap: 6 }}>
        <T style={{ fontSize: 14, color: C.muted, textAlign: 'center' }}>{bal > 0 ? 'عليه' : bal < 0 ? 'إله عندك' : 'ما عليه إشي'}</T>
        <T weight="bold" style={{ fontSize: 38, color: bal > 0 ? C.red : C.green, textAlign: 'center' }}>{money(Math.abs(bal), cur)}</T>
        {bal > 0 ? <T style={{ fontSize: 12, color: '#9A3412', backgroundColor: '#FFF7ED', paddingHorizontal: 12, paddingVertical: 4, borderRadius: 99, overflow: 'hidden' }}>{ago(c)}</T> : null}
      </View>

      {paying ? (
        <Card title={paying === 'back' ? 'رجّعتله مصاري' : 'سجّل دفعة'}>
          <TextInput value={amount} onChangeText={setAmount} amount={cur} keyboardType="decimal-pad" placeholder="0" placeholderTextColor="#B4BFD0" autoFocus accessibilityLabel={paying === 'back' ? 'المبلغ اللي رجّعته' : 'المبلغ اللي دفعه'}
            style={{ height: 56, borderRadius: 16, borderWidth: 2, borderColor: C.accent, fontFamily: F.semibold, fontSize: 22, color: C.ink, textAlign: 'center', outlineStyle: 'none' }} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pill on={amount === String(Math.abs(bal))} label={paying === 'back' ? 'كل اللي إله' : 'كل الدين'} onPress={() => setAmount(String(Math.abs(bal)))} />
            <Pill on={method === 'transfer'} label="تحويل" onPress={() => setMethod('transfer')} />
            <Pill on={method === 'cash'} label="كاش" onPress={() => setMethod('cash')} />
          </View>
          <Notice text={err} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><Button title={paying === 'back' ? 'احفظ' : 'احفظ الدفعة'} onPress={pay} loading={busy} /></View>
            <View style={{ flex: 1 }}><Button title="إلغاء" kind="ghost" onPress={() => setPaying(false)} /></View>
          </View>
        </Card>
      ) : (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {can('debt') && bal > 0 ? <View style={{ flex: 1 }}><Button title="سجّل دفعة" onPress={() => { setAmount(''); setPaying('pay'); }} /></View> : null}
          {can('debt') && bal < 0 ? <View style={{ flex: 1 }}><Button title="رجّعتله مصاري" onPress={() => { setAmount(''); setPaying('back'); }} /></View> : null}
          {c.phone && bal > 0 ? (
            <Pressable onPress={() => Linking.openURL(`https://wa.me/${waNumber(c.phone)}?text=${encodeURIComponent(msg)}`)}
              style={{ flex: 1, height: 56, borderRadius: 18, borderWidth: 1, borderColor: '#BBE5C8', backgroundColor: C.greenSoft, alignItems: 'center', justifyContent: 'center' }}>
              <T weight="semibold" style={{ fontSize: 15, color: C.green }}>ذكّر بالدين واتساب</T>
            </Pressable>
          ) : null}
        </View>
      )}
      {c.phone && bal > 0 && !paying ? (
        <View style={{ backgroundColor: '#fff', borderRadius: 18, padding: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: '#BBE5C8', gap: 6 }}>
          <T weight="semibold" style={{ fontSize: 12, color: C.green }}>الرسالة اللي رح تنبعت</T>
          <T style={{ fontSize: 13, lineHeight: 22, color: '#334155' }}>{msg}</T>
        </View>
      ) : null}

      <View style={{ backgroundColor: '#fff', borderRadius: 22, padding: 16, gap: 4 }}>
        <T weight="semibold" style={{ fontSize: 16, marginBottom: 6 }}>الحركات</T>
        {moves.length === 0 ? <T style={{ color: C.muted }}>ما في حركات</T> : moves.map((m, i) => {
          const pay = m.kind === 'pay' || m.kind === 'return';
          const when = new Date(m.created_at).toLocaleDateString('ar-JO-u-nu-latn', { day: 'numeric', month: 'long' });
          const sub = m.kind === 'return' ? (m.note || 'إرجاع') : m.kind === 'pay' ? `${m.method === 'cash' ? 'كاش' : m.method === 'transfer' ? 'تحويل' : ''}${m.note ? ' · ' + m.note : ''}` : (m.sales ? `فاتورة ${m.sales.invoice_no}` : m.method ? (m.method === 'cash' ? 'كاش' : 'تحويل') : m.note || '');
          const canDel = isOwner && !m.sale_id && !m.offline;
          return (
            <View key={m.id} style={{ borderBottomWidth: i < moves.length - 1 ? 1 : 0, borderBottomColor: '#EEF1F6' }}>
              <Pressable onPress={() => canDel && setDel(del === m.id ? null : m.id)} accessibilityRole="button" accessibilityLabel={`${pay ? 'دفع' : 'دين'} ${m.amount}`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
                <View style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: pay ? C.greenSoft : C.redSoft, alignItems: 'center', justifyContent: 'center' }}>
                  <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={pay ? C.green : C.red} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Path d={pay ? 'M12 19V5M6 11l6-6 6 6' : 'M12 5v14M6 13l6 6 6-6'} /></Svg>
                </View>
                <View style={{ flex: 1 }}>
                  <T weight="medium" style={{ fontSize: 14 }}>{m.kind === 'return' ? 'رجّع بضاعة' : pay ? 'دفع' : m.method ? 'رجّعتله مصاري' : m.sale_id || m.sales ? 'أخد بضاعة' : 'دين'}</T>
                  <T style={{ fontSize: 12, color: C.muted }}>{when}{sub ? ` · ${sub}` : ''}</T>
                </View>
                <T weight="semibold" style={{ fontSize: 15, color: pay ? C.green : C.red }}>{pay ? '−' : '+'} {money(m.amount, cur)}</T>
              </Pressable>
              {del === m.id ? (
                <View style={{ gap: 8, paddingBottom: 10 }}>
                <T style={{ fontSize: 12, color: C.muted }}>{((n) => (n > 0 ? `إذا مسحتها بيصير عليه ${money(n, cur)}` : n < 0 ? `إذا مسحتها بيصير إله عندك ${money(-n, cur)}` : 'إذا مسحتها ما بيضل عليه إشي'))(Math.round((bal + (pay ? 1 : -1) * Number(m.amount)) * 100) / 100)}</T>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Pressable onPress={() => removeMove(m)} accessibilityRole="button" style={{ flex: 1, paddingVertical: 10, borderRadius: 12, backgroundColor: C.redSoft, alignItems: 'center' }}>
                    <T weight="semibold" style={{ fontSize: 13, color: C.red }}>امسح هاي الحركة (انسجلت غلط)</T>
                  </Pressable>
                  <Pressable onPress={() => setDel(null)} accessibilityRole="button" style={{ paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12, backgroundColor: C.page, alignItems: 'center' }}>
                    <T style={{ fontSize: 13 }}>لا</T>
                  </Pressable>
                </View>
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
    </Screen>
  );
}

const Pill = ({ on, label, onPress }) => (
  <Pressable onPress={onPress} style={{ flex: 1, height: 42, borderRadius: 12, borderWidth: on ? 2 : 1, borderColor: on ? C.accent : C.lineSoft, backgroundColor: on ? C.accentTint : '#fff', alignItems: 'center', justifyContent: 'center' }}>
    <T weight="medium" style={{ fontSize: 13, color: on ? C.accent : C.ink }}>{label}</T>
  </Pressable>
);
