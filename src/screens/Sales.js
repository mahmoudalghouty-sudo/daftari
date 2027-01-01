import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Pressable, ActivityIndicator, Platform } from 'react-native';
import { C, F, T, Screen, BackButton, Button, Notice, Svg, Path, CountUp } from '../ui';
import { Empty } from '../Empty';
import { supabase, niceError } from '../supabase';
import { useShop, money, kg, count, returnMoney } from '../store';
import { Chips, Card } from './Inventory';
import { isOnline } from '../offline';
import { shareReceipt, printReceipt } from '../receipt';
import { TextInput } from '../Input';
import { has } from '../text';
import { payLabel, paidBy, partOf, isSplit } from '../SplitPay';

// شو رجع من فاتورة مقسومة
const backText = (b, cur) => [Number(b.debt) > 0 ? `نزل ${money(b.debt, cur)} من دين الزبون.` : '', Number(b.transfer) > 0 ? `رجّعله ${money(b.transfer, cur)} تحويل.` : '', Number(b.cash) > 0 ? `رجّعله ${money(b.cash, cur)} كاش.` : ''].filter(Boolean).join(' ');
const REASONS = ['الكاشير غلط', 'الزبون رجّع البضاعة', 'البيعة تسجلت مرتين', 'غير هيك'];
const time = (s) => new Date(s).toLocaleTimeString('ar-JO-u-nu-latn', { hour: 'numeric', minute: '2-digit' });
const day = (s) => new Date(s).toLocaleDateString('ar-JO-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' });
const startOf = (range) => {
  const d = new Date(); d.setHours(0, 0, 0, 0);
  if (range === 'week') d.setDate(d.getDate() - ((d.getDay() + 1) % 7)); // من السبت
  if (range === 'month') d.setDate(1);
  if (range === 'yesterday') d.setDate(d.getDate() - 1);
  return d;
};
const endOf = (range) => { if (range !== 'yesterday') return new Date(Date.now() + 60000); const d = startOf('day'); return d; };

const qb = { width: 32, height: 32, borderRadius: 10, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' };
const Tag = ({ label, fg, bg }) => (
  <T weight="medium" style={{ fontSize: 11, color: fg, backgroundColor: bg, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 99, overflow: 'hidden' }}>{label}</T>
);
const Head = ({ title, sub, onBack }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
    <BackButton onPress={onBack} />
    <View style={{ flex: 1, gap: 2 }}>
      <T weight="semibold" style={{ fontSize: 22 }} accessibilityRole="header">{title}</T>
      {sub ? <T style={{ fontSize: 13, color: C.muted }}>{sub}</T> : null}
    </View>
  </View>
);

// ───────────────────────── كل المبيعات
export function SalesList({ close, openSale, initial = 'all' }) {
  const { shop, cur } = useShop();
  const [range, setRange] = useState('day');
  const [kind, setKind] = useState(initial);
  const [q, setQ] = useState('');
  const [rows, setRows] = useState(null);
  const [sum, setSum] = useState(null);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    if (!isOnline()) { setRows([]); return setErr('صفحة المبيعات بدها نت. البيع نفسه بيشتغل بدون نت.'); }
    setErr(''); setRows(null);
    const from = startOf(range).toISOString(); const to = endOf(range).toISOString();
    let query = supabase.from('sales').select('id, invoice_no, total, credit_used, method, split_method, split_amount, transfer_status, created_at, voided_at, customers(name), shop_members!sales_member_id_fkey(name)')
      .eq('shop_id', shop.id).order('created_at', { ascending: false }).limit(300);
    // التحويلات اللي ما تأكدت بتطلع كلها، مهما كان يومها
    if (kind !== 'pending') query = query.gte('created_at', from).lt('created_at', to);
    if (kind === 'pending') query = query.eq('transfer_status', 'pending').is('voided_at', null);
    if (kind === 'debt') query = query.or('method.eq.debt,split_method.eq.debt').is('voided_at', null);
    if (kind === 'voided') query = query.not('voided_at', 'is', null);
    const [a, b] = await Promise.all([query, supabase.rpc('sales_summary', { p_shop: shop.id, p_from: from, p_to: to })]);
    if (a.error) { setRows([]); return setErr(niceError(a.error)); }
    setRows(a.data || []); if (!b.error) setSum(b.data);
  }, [shop.id, range, kind]);
  useEffect(() => { load(); }, [load]);

  const shown = useMemo(() => {
    const s = q.trim();
    return (rows || []).filter((r) => !s || String(r.invoice_no) === s || (r.customers && has(r.customers.name, s)));
  }, [rows, q]);

  // نقسمهم حسب اليوم
  const groups = useMemo(() => {
    const g = [];
    shown.forEach((r) => {
      const k = new Date(r.created_at).toDateString();
      if (!g.length || g[g.length - 1].k !== k) g.push({ k, label: day(r.created_at), items: [] });
      g[g.length - 1].items.push(r);
    });
    return g;
  }, [shown]);

  return (
    <Screen bg={C.page}>
      <Head title="المبيعات" sub="كل الفواتير" onBack={close} />
      <View style={{ backgroundColor: C.brand, borderRadius: 22, padding: 18, gap: 6 }}>
        <T style={{ fontSize: 13, color: '#D9D9EC' }}>{{ day: 'مبيعات اليوم', yesterday: 'مبيعات مبارح', week: 'مبيعات هالأسبوع', month: 'مبيعات هالشهر' }[range]}</T>
        <CountUp weight="bold" style={{ fontSize: 30, color: '#fff' }} value={sum ? Number(sum.sales) : 0} format={(x) => money(x, cur)} />
        <T style={{ fontSize: 13, color: '#D9D9EC' }}>
          {sum ? count(sum.invoices, 'فاتورة وحدة', 'فاتورتين', 'فواتير', 'فاتورة') : '…'}
          {sum && sum.pending ? ` · ${count(sum.pending, 'تحويل واحد', 'تحويلين', 'تحويلات', 'تحويل')} بستنى تأكيد` : ''}
          {sum && sum.voided ? ` · ${count(sum.voided, 'وحدة ملغية', 'تنتين ملغيات', 'ملغيات', 'ملغية')}` : ''}
        </T>
      </View>
      <Chips items={[['day', 'اليوم'], ['yesterday', 'مبارح'], ['week', 'هالأسبوع'], ['month', 'هالشهر']]} value={range} onChange={setRange} />
      <Chips items={[['all', 'الكل'], ['pending', 'تحويل بستنى تأكيد'], ['debt', 'دين'], ['voided', 'ملغية']]} value={kind} onChange={setKind} />
      <View style={{ backgroundColor: '#fff', borderRadius: 16, borderWidth: 1, borderColor: C.lineSoft, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 8 }}>
        <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={C.muted} strokeWidth={1.9} strokeLinecap="round"><Path d="M11 18a7 7 0 100-14 7 7 0 000 14zM21 21l-4.3-4.3" /></Svg>
        <TextInput value={q} onChangeText={setQ} placeholder="رقم الفاتورة أو اسم الزبون" placeholderTextColor="#98A2B3" accessibilityLabel="دوّر على فاتورة"
          style={{ flex: 1, minWidth: 0, paddingVertical: 13, fontFamily: F.regular, fontSize: 15, textAlign: 'right', color: C.ink, outlineStyle: 'none' }} />
      </View>
      <Notice text={err} kind="info" />
      {!rows ? <ActivityIndicator color={C.accent} /> : null}
      {rows && !shown.length && !err ? <Empty art="shop" text="ما في فواتير هون" /> : null}
      {groups.map((g) => (
        <View key={g.k} style={{ gap: 6 }}>
          {range !== 'day' && range !== 'yesterday' ? <T weight="medium" style={{ fontSize: 13, color: C.muted, paddingHorizontal: 4 }}>{g.label}</T> : null}
          <View style={{ backgroundColor: '#fff', borderRadius: 20, paddingHorizontal: 16 }}>
            {g.items.map((s, i) => {
              const voided = !!s.voided_at;
              const pending = paidBy(s, 'transfer') && s.transfer_status === 'pending' && !voided;
              return (
                <Pressable key={s.id} onPress={() => openSale(s.id)} accessibilityRole="button" accessibilityLabel={`فاتورة ${s.invoice_no}`}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: '#F1F4F9' }}>
                  <View style={{ flex: 1, gap: 3 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <T weight="medium" style={{ fontSize: 14, color: voided ? C.muted : C.ink }}>فاتورة {s.invoice_no}</T>
                      {voided ? <Tag label="ملغية" fg={C.red} bg={C.redSoft} /> : pending ? <Tag label="بستنى تأكيد" fg="#B45309" bg="#FFF7ED" /> : null}
                    </View>
                    <T style={{ fontSize: 12, color: C.muted }}>
                      {payLabel(s, cur)}{s.customers ? ` · ${s.customers.name}` : ''} · {time(s.created_at)}{s.shop_members ? ` · ${s.shop_members.name}` : ''}
                    </T>
                  </View>
                  <T weight="semibold" style={{ fontSize: 15, color: voided ? C.muted : C.ink, textDecorationLine: voided ? 'line-through' : 'none' }}>{money(s.total, cur)}</T>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
    </Screen>
  );
}

// ───────────────────────── تفاصيل فاتورة
export function SaleDetail({ id, close, onExchange }) {
  const { shop, member, isOwner, accounts, cur, refresh } = useShop();
  const [s, setS] = useState(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');
  const [voiding, setVoiding] = useState(false);
  const [reason, setReason] = useState('');
  const [acc, setAcc] = useState(null);
  const [returning, setReturning] = useState(false);
  const [ret, setRet] = useState({});

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('sales')
      .select('*, sale_items(id, name, qty, price, unit, unit_qty, unit_price), customers(name, phone), payment_accounts(label), seller:shop_members!sales_member_id_fkey(name), by:sellers(name), voider:shop_members!sales_voided_by_fkey(name), sale_returns!sale_returns_sale_id_fkey(id, total, reason, to_credit, to_exchange, created_at, sale_return_items(sale_item_id, name, qty, price))')
      .eq('id', id).single();
    if (error) return setErr(niceError(error));
    setS(data); setAcc(data.account_id || (accounts[0] && accounts[0].id) || null);
  }, [id]);
  useEffect(() => { load(); }, [load]);

  if (!s) return <Screen bg={C.page}><Head title="فاتورة" onBack={close} />{err ? <Notice text={err} /> : <ActivityIndicator color={C.accent} />}</Screen>;

  const returns = (s.sale_returns || []).slice().sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  const returnedOf = (itemId) => returns.reduce((a, r) => a + (r.sale_return_items || []).filter((x) => x.sale_item_id === itemId).reduce((b, x) => b + Number(x.qty), 0), 0);
  const returnedTotal = returns.reduce((a, r) => a + Number(r.total), 0);
  const voided = !!s.voided_at;
  const pending = paidBy(s, 'transfer') && s.transfer_status === 'pending' && !voided;
  const mine = member && s.member_id === member.id;
  const fresh = Date.now() - new Date(s.created_at).getTime() < 15 * 60000;
  const canChange = !voided && (isOwner || (mine && fresh));
  const canVoid = canChange && returns.length === 0;
  const canReturn = canChange && (s.sale_items || []).some((it) => Number(it.qty) - returnedOf(it.id) > 0);
  const retSum = returnMoney(s, s.sale_items || [], returnedOf, returnedTotal, ret);
  async function doReturn() {
    setErr(''); setMsg('');
    const items = Object.entries(ret).filter(([, q]) => q > 0).map(([sale_item_id, qty]) => ({ sale_item_id, qty }));
    if (!items.length) return setErr('اختار شو بدك ترجّع');
    if (!reason) return setErr('اختار ليش الزبون رجّعها');
    setBusy('ret');
    const { data: rid, error } = await supabase.rpc('return_items', { p_sale: s.id, p_items: items, p_reason: reason });
    setBusy('');
    if (error) return setErr(niceError(error));
    // فاتورة مقسومة: السيرفر بيحكيلنا قديش نزل من الدين وقديش بيرجع بإيد الزبون
    let how = '';
    if (isSplit(s)) {
      const { data: b } = await supabase.from('sale_returns').select('back').eq('id', rid).maybeSingle();
      how = backText((b && b.back) || {}, cur);
    }
    setReturning(false); setRet({}); setReason('');
    setMsg(`رجعت البضاعة للمخزون. ${how ? how : s.method === 'debt' ? `نزل ${money(retSum, cur)} من حساب الزبون.` : `رجّع للزبون ${money(retSum, cur)}.`}`);
    refresh(); load();
  }
  const receiptItems = (s.sale_items || []).map((it) => ({ name: it.name, qty: it.unit_qty != null ? it.unit_qty : it.qty, price: it.unit_price != null ? it.unit_price : it.price, weight: it.unit === 'weight' }));

  async function confirm() {
    setErr(''); setMsg(''); setBusy('confirm');
    const { error } = await supabase.rpc('confirm_transfer', { p_sale: s.id, p_account: acc });
    setBusy('');
    if (error) return setErr(niceError(error));
    setMsg('تمام، التحويل وصل ✓'); load();
  }
  async function doVoid() {
    setErr(''); setMsg('');
    if (!reason) return setErr('اختار ليش بدك تلغيها');
    setBusy('void');
    const { error } = await supabase.rpc('void_sale', { p_sale: s.id, p_reason: reason });
    setBusy('');
    if (error) return setErr(niceError(error));
    setVoiding(false); setMsg('انلغت الفاتورة، والبضاعة رجعت للمخزون' + (paidBy(s, 'debt') ? ' والدين انشال عن الزبون' : '') + (isSplit(s) ? `. رجّعله ${money(partOf(s, 'transfer') + partOf(s, 'cash'), cur)}` : '') + '.');
    refresh(); load();
  }

  const Row = ({ k, v, strong, color }) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
      <T style={{ fontSize: 14, color: C.muted }}>{k}</T>
      <T weight={strong ? 'bold' : 'medium'} style={{ fontSize: strong ? 18 : 14, color: color || C.ink }}>{v}</T>
    </View>
  );

  return (
    <Screen bg={C.page}>
      <Head title={`فاتورة ${s.invoice_no}`} sub={`${day(s.created_at)} · ${time(s.created_at)}`} onBack={close} />
      {voided ? (
        <View style={{ backgroundColor: C.redSoft, borderRadius: 16, padding: 14, gap: 4 }}>
          <T weight="semibold" style={{ fontSize: 15, color: C.red }}>الفاتورة ملغية</T>
          <T style={{ fontSize: 13, color: C.red }}>
            {s.voider ? `لغاها ${s.voider.name}` : 'انلغت'} · {day(s.voided_at)} {time(s.voided_at)}{s.void_reason ? ` · ${s.void_reason}` : ''}
          </T>
        </View>
      ) : null}
      {msg ? <Notice text={msg} kind="ok" /> : null}

      <Card title="الأصناف">
        {(s.sale_items || []).map((it, i) => (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <T weight="medium" style={{ fontSize: 14 }}>{it.name}</T>
              <T style={{ fontSize: 12, color: C.muted }}>{it.unit === 'weight' ? kg(it.qty) : Number(it.unit_qty != null ? it.unit_qty : it.qty)} × {money(it.unit_price != null ? it.unit_price : it.price, cur)}{it.unit === 'weight' ? ' للكيلو' : ''}</T>
            </View>
            <T weight="semibold" style={{ fontSize: 14 }}>{money(it.unit_price != null ? Math.round(Number(it.unit_qty) * Number(it.unit_price) * 100) / 100 : Number(it.qty) * Number(it.price), cur)}</T>
          </View>
        ))}
        <View style={{ height: 1, backgroundColor: '#F1F4F9' }} />
        {Number(s.discount) > 0 ? <Row k="المجموع" v={money(s.subtotal, cur)} /> : null}
        {Number(s.discount) > 0 ? <Row k="الخصم" v={`− ${money(s.discount, cur)}`} color={C.red} /> : null}
        <Row k="المطلوب" v={money(s.total, cur)} strong />
        {Number(s.credit_used) > 0 ? <Row k={s.exchange_return ? 'من قطعة رجّعها (تبديل)' : s.reservation_id ? 'العربون اللي دفعه' : 'من رصيد الزبون'} v={`− ${money(s.credit_used, cur)}`} color={C.green} /> : null}
        {Number(s.credit_used) > 0 ? <Row k="دفع" v={money(Number(s.total) - Number(s.credit_used), cur)} strong /> : null}
        {returnedTotal > 0 ? <Row k="رجع منها" v={`− ${money(returnedTotal, cur)}`} color={C.red} /> : null}
        {returnedTotal > 0 ? <Row k="الصافي" v={money(Number(s.total) - returnedTotal, cur)} strong /> : null}
      </Card>

      {returns.length ? (
        <Card title="المرتجعات">
          {returns.map((r) => (
            <View key={r.id} style={{ gap: 2 }}>
              <T weight="medium" style={{ fontSize: 13 }}>{day(r.created_at)} · {time(r.created_at)} · {money(r.total, cur)}{r.reason ? ` · ${r.reason}` : ''}</T>
              <T style={{ fontSize: 12, color: C.muted }}>{(r.sale_return_items || []).map((x) => ((s.sale_items || []).some((it) => it.id === x.sale_item_id && it.unit === 'weight') ? `${x.name} ${kg(x.qty)}` : `${x.name} × ${Number(x.qty)}`)).join('، ')}</T>
            </View>
          ))}
        </Card>
      ) : null}

      {!voided ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}><Button title="ابعتها واتساب" kind="secondary" onPress={() => shareReceipt(shop, s, receiptItems, s.customers && s.customers.phone)} /></View>
          {Platform.OS === 'web' ? <View style={{ flex: 1 }}><Button title="اطبعها" kind="secondary" onPress={() => printReceipt(shop, s, receiptItems)} /></View> : null}
        </View>
      ) : null}

      <Card title="الدفع">
        <Row k="طريقة الدفع" v={payLabel(s, cur)} />
        {paidBy(s, 'transfer') ? <Row k={isSplit(s) ? 'التحويل' : 'الحالة'} v={pending ? 'بستنى تأكيد' : 'وصل ✓'} color={pending ? '#B45309' : C.green} /> : null}
        {s.payment_accounts ? <Row k="الحساب" v={s.payment_accounts.label} /> : null}
        {s.method === 'cash' && s.cash_given != null ? <Row k="الزبون دفع" v={money(s.cash_given, cur)} /> : null}
        {s.method === 'cash' && s.cash_given != null ? <Row k="الباقي" v={money(Number(s.cash_given) - Number(s.total) + Number(s.credit_used || 0), cur)} /> : null}
        {s.customers ? <Row k="الزبون" v={s.customers.name} /> : null}
        {s.by ? <Row k="البيّاع" v={s.by.name} /> : null}
        {s.seller ? <Row k={s.by ? 'سجّلها' : 'باعها'} v={s.seller.name} /> : null}
      </Card>

      {pending ? (
        <Card title="وصل التحويل؟">
          {accounts.length ? (
            <View style={{ gap: 8 }}>
              <T style={{ fontSize: 13, color: C.muted }}>على أي حساب وصل؟</T>
              {accounts.map((a) => (
                <Pressable key={a.id} onPress={() => setAcc(a.id)} accessibilityRole="button" accessibilityState={{ selected: acc === a.id }}
                  style={{ borderRadius: 14, padding: 12, borderWidth: acc === a.id ? 2 : 1, borderColor: acc === a.id ? C.accent : C.lineSoft, backgroundColor: acc === a.id ? C.accentTint : '#fff' }}>
                  <T weight="medium" style={{ fontSize: 14 }}>{a.label}</T>
                </Pressable>
              ))}
            </View>
          ) : null}
          <Button title="آه، وصل التحويل ✓" onPress={confirm} loading={busy === 'confirm'} />
        </Card>
      ) : null}

      {err ? <Notice text={err} /> : null}

      {onExchange && !voided && (s.sale_items || []).some((it) => Number(it.qty) - returnedOf(it.id) > 0) ? <Button title="تبديل أو إرجاع" kind="secondary" onPress={() => onExchange(s.id)} />
        : canReturn && !voiding && !returning ? <Button title="الزبون رجّع أغراض" kind="secondary" onPress={() => { setReturning(true); setReason(''); setErr(''); }} /> : null}
      {returning ? (
        <Card title="شو رجّع؟">
          {(s.sale_items || []).map((it) => {
            const left = Number(it.qty) - returnedOf(it.id);
            if (left <= 0) return null;
            const q = ret[it.id] || 0;
            const step = it.unit === 'weight' ? left : it.unit === 'pack' && Number(it.unit_qty) > 0 ? Number(it.qty) / Number(it.unit_qty) : 1;
            const setQ = (v) => setRet((r) => ({ ...r, [it.id]: Math.max(0, Math.min(left, Math.round(v * 1000) / 1000)) }));
            return (
              <View key={it.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <T weight="medium" style={{ fontSize: 14 }}>{it.name}</T>
                  <T style={{ fontSize: 12, color: C.muted }}>اشترى {it.unit === 'weight' ? kg(left) : it.unit === 'pack' && step > 1 ? (left / step === 1 ? `كرتونة (${left} حبة)` : `${Number((left / step).toFixed(2))} كرتونة (${left} حبة)`) : count(left, 'حبة وحدة', 'حبتين', 'حبات', 'حبة')}{returnedOf(it.id) ? ' (بعد اللي رجع)' : ''}</T>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: C.page, borderRadius: 12, padding: 3 }}>
                  <Pressable onPress={() => setRet((r) => ({ ...r, [it.id]: Math.max(0, Math.min(left, Math.round(((r[it.id] || 0) + step) * 1000) / 1000)) }))} accessibilityLabel={`زيد ${it.name}`} style={qb}><T weight="semibold" style={{ fontSize: 18, color: C.accent }}>+</T></Pressable>
                  <T weight="semibold" style={{ minWidth: 34, textAlign: 'center', fontSize: 15 }}>{it.unit === 'weight' ? (q ? kg(q) : '0') : it.unit === 'pack' && step > 1 && q ? `${Number((q / step).toFixed(2))} كرتونة` : q}</T>
                  <Pressable onPress={() => setRet((r) => ({ ...r, [it.id]: Math.max(0, Math.min(left, Math.round(((r[it.id] || 0) - step) * 1000) / 1000)) }))} accessibilityLabel={`نقّص ${it.name}`} style={qb}><T weight="semibold" style={{ fontSize: 18, color: C.muted }}>−</T></Pressable>
                </View>
              </View>
            );
          })}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {[...((s.sale_items || []).some((it) => / - /.test(it.name)) ? ['المقاس مش مناسب'] : []), 'البضاعة فيها عيب', 'الزبون غيّر رأيه', 'انتهت صلاحيتها', 'غير هيك'].map((r) => (
              <Pressable key={r} onPress={() => { setReason(r); setErr(''); }} accessibilityRole="button" accessibilityState={{ selected: reason === r }}
                style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, borderWidth: 1.5, borderColor: reason === r ? C.accent : C.lineSoft, backgroundColor: reason === r ? C.accentTint : '#fff' }}>
                <T weight="medium" style={{ fontSize: 13, color: reason === r ? C.accent : C.ink }}>{r}</T>
              </Pressable>
            ))}
          </View>
          <View style={{ backgroundColor: C.page, borderRadius: 14, padding: 12 }}>
            <T weight="semibold" style={{ fontSize: 15 }}>{isSplit(s) ? 'قيمة اللي رجع: ' : s.method === 'debt' ? 'بينزل من حسابه: ' : 'بترجّعله: '}{money(retSum, cur)}</T>
            {isSplit(s) ? <T style={{ fontSize: 13 }}>{paidBy(s, 'debt') ? 'بينزل من دينه أول، وإذا زاد إشي بترجّعله ياه' : 'بترجع تحويل أول، وإذا زاد إشي كاش'}</T> : null}
            <T style={{ fontSize: 12, color: C.muted }}>البضاعة بترجع للمخزون.{['انتهت صلاحيتها', 'البضاعة فيها عيب'].includes(reason) ? ' وإذا ما بتنباع، سجّلها بعدها بـ«التالف».' : ''}{s.method === 'debt' ? ' وإذا كان مسكّر دينه، بيصير إله رصيد عندك وبتقدر ترجّعله ياه من صفحته.' : ''}</T>
          </View>
          <Button title="أكّد الإرجاع" onPress={doReturn} loading={busy === 'ret'} />
          <Button title="رجوع" kind="secondary" onPress={() => { setReturning(false); setRet({}); }} />
        </Card>
      ) : null}
      {isOwner && !voided && returns.length ? <T style={{ fontSize: 12, color: C.muted, textAlign: 'center' }}>في إرجاع على هاي الفاتورة، فما بتنلغى كلها. بتقدر ترجّع الباقي.</T> : null}
      {canVoid && !voiding && !returning ? <Button title="ألغي الفاتورة كلها" kind="secondary" onPress={() => setVoiding(true)} /> : null}
      {!voided && !isOwner && mine && !fresh ? <T style={{ fontSize: 12, color: C.muted, textAlign: 'center' }}>مرّ أكتر من 15 دقيقة، بس صاحب المحل بقدر يرجّع منها أو يلغيها هلأ.</T> : null}
      {!voided && !isOwner && !mine ? <T style={{ fontSize: 12, color: C.muted, textAlign: 'center' }}>هاي الفاتورة مش إلك، بس صاحب المحل بقدر يرجّع منها أو يلغيها.</T> : null}
      {voiding ? (
        <Card title="ليش بدك تلغيها؟">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {REASONS.map((r) => (
              <Pressable key={r} onPress={() => { setReason(r); setErr(''); }} accessibilityRole="button" accessibilityState={{ selected: reason === r }}
                style={{ paddingHorizontal: 14, paddingVertical: 9, borderRadius: 12, borderWidth: 1.5, borderColor: reason === r ? C.red : C.lineSoft, backgroundColor: reason === r ? C.redSoft : '#fff' }}>
                <T weight="medium" style={{ fontSize: 13, color: reason === r ? C.red : C.ink }}>{r}</T>
              </Pressable>
            ))}
          </View>
          <T style={{ fontSize: 13, color: C.muted, lineHeight: 21 }}>
            لما تلغيها: البضاعة بترجع للمخزون{paidBy(s, 'debt') ? '، والدين بينشال عن الزبون' : ''}، وما بتنحسب بالمبيعات. الفاتورة بتضل ظاهرة إنها ملغية.
          </T>
          <Pressable onPress={doVoid} disabled={busy === 'void'} accessibilityRole="button"
            style={{ height: 52, borderRadius: 16, backgroundColor: C.red, alignItems: 'center', justifyContent: 'center', opacity: busy === 'void' ? 0.6 : 1 }}>
            {busy === 'void' ? <ActivityIndicator color="#fff" /> : <T weight="semibold" style={{ fontSize: 16, color: '#fff' }}>أكّد الإلغاء</T>}
          </Pressable>
          <Button title="رجوع" kind="secondary" onPress={() => { setVoiding(false); setReason(''); }} />
        </Card>
      ) : null}
    </Screen>
  );
}
