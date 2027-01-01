// نسخة الملابس: التبديل، الحجز بعربون، الزباين، الأرقام، وصل جديد
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Pressable, Linking } from 'react-native';
import { C, F, T, Screen, Button, Notice, Field } from '../ui';
import { supabase, niceError } from '../supabase';
import { useShop, money, num, count, offerSavings, returnMoney } from '../store';
import { CustomerPicker, waNumber, Debts } from './Debts';
import { Head, Seg } from './OwnerTools';
import { isOnline } from '../offline';
import { anim, play } from '../fx';
import { printReceipt, shareReceipt } from '../receipt';
import { I, IC, Photo, Dot, hexOf, effPrice, ModelSheet, ModelGrid, Sheet, CloseX, Pills, Check, sizeOf, useSellers, creditOf, missingOf, PriceTag } from './ClothesSell';
import { TextInput } from '../Input';
import { has, initial } from '../text';
import { PAY, isSplit, paidBy, partOf } from '../SplitPay';

const box = { backgroundColor: '#fff', borderRadius: 20, borderWidth: 1, borderColor: C.lineSoft, padding: 14, gap: 10 };
const Muted = ({ children, style }) => <T style={[{ fontSize: 12, color: C.muted }, style]}>{children}</T>;
const Lbl = ({ children }) => <T weight="medium" style={{ fontSize: 13, color: C.muted }}>{children}</T>;
const DAY = 86400000;
// اليوم بتوقيت غزة مهما كانت ساعة الجهاز
const gazaDay = (t) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Asia/Gaza' });
const dayTxt = (d) => new Date(d).toLocaleDateString('ar-JO-u-nu-latn', { day: 'numeric', month: 'long' });

function MethodPick({ method, setMethod, account, setAccount, debt }) {
  const { accounts } = useShop();
  return (
    <View style={{ gap: 8 }}>
      <Pills small items={[['cash', 'كاش'], ['transfer', 'تحويل'], ...(debt ? [['debt', 'دين']] : [])]} value={method} onChange={setMethod} />
      {method === 'transfer' && accounts.length ? <Pills small items={accounts.map((a) => [a.id, a.label])} value={account} onChange={setAccount} /> : null}
    </View>
  );
}

// اختيار قطعة من البضاعة (للتبديل والحجز)
function AddPiece({ close, onAdd }) {
  const { products, cur } = useShop();
  const [q, setQ] = useState('');
  const [pick, setPick] = useState(null);
  const s = q.trim();
  const list = products.filter((p) => !s || has(p.name, s) || (p.model_no || '') === s || (p.variants || []).some((v) => v.barcode === s));
  if (pick) return <ModelSheet p={pick} close={() => setPick(null)} addLabel="ضيفها" onAdd={(v, n) => { onAdd(pick, v, n); setPick(null); close(); }} />;
  return (
    <Sheet close={close} label="اختار قطعة">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <T weight="bold" style={{ flex: 1, fontSize: 18 }}>اختار القطعة</T>
        <CloseX onPress={close} />
      </View>
      <TextInput value={q} onChangeText={(t) => {
        const hit = products.find((p) => (p.variants || []).some((v) => v.barcode && v.barcode === t.trim()));
        if (hit) { const v = hit.variants.find((x) => x.barcode === t.trim()); onAdd(hit, v, 1); close(); return; }
        setQ(t);
      }} placeholder="اسم الموديل أو التيكيت" placeholderTextColor="#94A3B8" accessibilityLabel="اسم الموديل أو التيكيت"
        style={{ height: 50, borderRadius: 14, borderWidth: 1, borderColor: C.line, paddingHorizontal: 14, fontFamily: F.regular, fontSize: 15, color: C.ink, textAlign: 'right', outlineStyle: 'none' }} />
      <ModelGrid list={list.slice(0, 20)} onPick={(p) => (p.has_variants ? setPick(p) : (onAdd(p, null, 1), close()))} cur={cur} />
    </Sheet>
  );
}

// ───────────────────────── التبديل والمرتجع
const REASONS = ['المقاس مش مناسب', 'اللون', 'فيها عيب', 'غيّر رأيه'];
export function Exchange({ close, saleId }) {
  const { shop, products, offers, cur, isOwner, can, refresh } = useShop();
  const sellers = useSellers();
  const [sale, setSale] = useState(null);
  const [items, setItems] = useState([]);
  const [recent, setRecent] = useState(null);
  const [no, setNo] = useState('');
  const [back, setBack] = useState({}); // sale_item_id -> qty
  const [fresh, setFresh] = useState([]); // { key, p, v, n }
  const [adding, setAdding] = useState(false);
  const [reason, setReason] = useState(REASONS[0]);
  const [extra, setExtra] = useState('credit');
  const [cust, setCust] = useState(null);
  const [method, setMethod] = useState('cash');
  const [account, setAccount] = useState(null);
  const [seller, setSeller] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);
  const days = Number(shop.exchange_days || 0);

  useEffect(() => {
    supabase.from('sales').select('id, invoice_no, total, created_at, method, customer_id, customers(name, phone)').eq('shop_id', shop.id).is('voided_at', null)
      .gte('created_at', new Date(Date.now() - Math.max(days, 7) * 2 * DAY).toISOString()).order('created_at', { ascending: false }).limit(30)
      .then(({ data }) => setRecent(data || []), () => setRecent([]));
    if (saleId) open(saleId);
  }, []);

  async function open(id) {
    setErr('');
    const [s, it] = await Promise.all([
      supabase.from('sales').select('*, customers(name, phone), sale_returns!sale_returns_sale_id_fkey(total, back)').eq('id', id).single(),
      supabase.from('sale_items').select('*, sale_return_items(qty)').eq('sale_id', id),
    ]);
    if (s.error) return setErr(niceError(s.error));
    if (s.data.voided_at) return setErr('هاي الفاتورة ملغية');
    setSale(s.data);
    setItems((it.data || []).map((x) => ({ ...x, left: Number(x.qty) - (x.sale_return_items || []).reduce((a, r) => a + Number(r.qty), 0) })));
    setBack({});
  }
  async function find() {
    const n = parseInt(no, 10);
    if (!n) return setErr('اكتب رقم الفاتورة');
    const { data } = await supabase.from('sales').select('id').eq('shop_id', shop.id).eq('invoice_no', n).maybeSingle();
    if (!data) return setErr(`ما في فاتورة رقم ${n}`);
    open(data.id);
  }

  const ratio = sale && Number(sale.subtotal) > 0 ? Number(sale.total) / Number(sale.subtotal) : 1;
  const R = sale ? returnMoney(sale, items, (k) => { const x = items.find((i) => i.id === k); return Number(x.qty) - x.left; }, (sale.sale_returns || []).reduce((a, r) => a + Number(r.total), 0), back) : 0;
  const gross = fresh.reduce((a, l) => a + effPrice(l.p, l.v) * l.n, 0);
  const N = Math.round((gross - Math.min(gross, offerSavings(fresh.map((l) => ({ ...l, price: effPrice(l.p, l.v) })), offers).total)) * 100) / 100;
  const debtSale = sale && sale.method === 'debt' && !isSplit(sale);
  // فاتورة مقسومة وفيها دين: اللي رجع بينزل من دينها أول
  const cut = sale && isSplit(sale) ? Math.min(R, Math.max(0, Math.round((partOf(sale, 'debt') - (sale.sale_returns || []).reduce((a, r) => a + Number((r.back || {}).debt || 0), 0)) * 100) / 100)) : 0;
  const diff = Math.round((N - (R - cut)) * 100) / 100;
  const age = sale ? Math.floor((Date.now() - new Date(sale.created_at)) / DAY) : 0;
  const late = sale && days >= 0 && age > days;
  const customer = sale && sale.customers ? { customer_id: sale.customer_id, name: sale.customers.name, phone: sale.customers.phone } : cust;

  async function go() {
    setErr('');
    const ret = Object.entries(back).filter(([, q]) => q > 0).map(([id, q]) => ({ sale_item_id: id, qty: q }));
    if (!ret.length) return setErr('اختار شو رجّع الزبون');
    if (!debtSale && diff < 0 && extra === 'credit' && !customer) return setErr('اختار الزبون عشان نحطله الرصيد');
    if (diff > 0 && method === 'debt' && !customer) return setErr('اختار الزبون عشان الدين');
    setBusy(true);
    const { data, error } = await supabase.rpc('exchange_sale', {
      p_sale: sale.id, p_return: ret,
      p_new: fresh.map((l) => ({ product_id: l.p.id, qty: l.n, ...(l.v ? { variant_id: l.v.id } : {}) })),
      p_extra: diff < 0 ? extra : 'money', p_method: method, p_account: method === 'transfer' ? account : null, p_transfer_status: 'confirmed',
      p_reason: reason, p_seller: seller, p_customer: customer ? customer.customer_id : null, p_cash_given: null,
    });
    setBusy(false);
    if (error) return setErr(niceError(error));
    play('success'); refresh(); setRes(data);
  }

  if (res) {
    const left = Number(res.left || 0);
    return (
      <Screen bg={C.page}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
          <View style={[{ width: 76, height: 76, borderRadius: 38, backgroundColor: C.green, alignItems: 'center', justifyContent: 'center' }, anim.pop]}><I d={IC.check} size={38} color="#fff" w={2.6} /></View>
          <T weight="bold" style={{ fontSize: 23 }}>{res.sale_id ? 'تمّ التبديل' : 'تمّ الإرجاع'}</T>
          <View style={[box, { alignSelf: 'stretch' }]}>
            <Row a="رجّع" b={money(res.returned, cur)} />
            {res.sale_id ? <Row a={`أخد (فاتورة ${res.invoice_no})`} b={money(res.new_total, cur)} /> : null}
            {Number(res.pay) > 0 ? <Row a="دفع الفرق" b={money(res.pay, cur)} strong color={C.accent} /> : null}
            {left > 0 && res.to === 'credit' ? <Row a="صار رصيد إله بالمحل" b={money(left, cur)} strong color={C.green} /> : null}
            {left > 0 && res.to !== 'credit' && !debtSale ? (res.back
              ? ['transfer', 'cash'].filter((k) => Number(res.back[k]) > 0).map((k) => <Row key={k} a={`رجّعله ${PAY[k]}`} b={money(res.back[k], cur)} strong color={C.red} />)
              : <Row a="رجّعله مصاري" b={money(left, cur)} strong color={C.red} />) : null}
            {Number(res.debt_cut) > 0 ? <Row a="نزل من دينه" b={money(res.debt_cut, cur)} strong color={C.green} /> : null}
            {debtSale ? <Row a="نزل من دينه" b={money(res.returned, cur)} strong color={C.green} /> : null}
            {Number(res.pay) === 0 && left === 0 && res.sale_id ? <Row a="الفرق" b="ولا إشي · تبديل مزبوط" strong color={C.green} /> : null}
          </View>
        </View>
        <Button title="تمام" onPress={close} />
      </Screen>
    );
  }

  if (!sale) {
    return (
      <Screen bg={C.page}>
        <Head title="تبديل ومرتجع" sub="الزبون رجّع قطعة؟ بدّلها أو حطلها رصيد" close={close} />
        <View style={box}>
          <Lbl>رقم الفاتورة</Lbl>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput value={no} onChangeText={setNo} keyboardType="number-pad" placeholder="مثلاً 2190" placeholderTextColor="#94A3B8" accessibilityLabel="رقم الفاتورة" onSubmitEditing={find}
              style={{ flex: 1, height: 50, borderRadius: 14, borderWidth: 1, borderColor: C.line, paddingHorizontal: 14, fontFamily: F.semibold, fontSize: 17, color: C.ink, textAlign: 'center', outlineStyle: 'none' }} />
            <Pressable onPress={find} accessibilityRole="button" style={{ height: 50, paddingHorizontal: 18, borderRadius: 14, backgroundColor: C.brand, justifyContent: 'center' }}><T weight="semibold" style={{ color: '#fff' }}>افتحها</T></Pressable>
          </View>
        </View>
        <Notice text={err} />
        <T weight="semibold" style={{ fontSize: 15 }}>آخر الفواتير</T>
        <View style={[box, { gap: 0, paddingVertical: 4 }]}>
          {(recent || []).map((s, i) => {
            const a = Math.floor((Date.now() - new Date(s.created_at)) / DAY);
            return (
              <Pressable key={s.id} onPress={() => open(s.id)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderBottomWidth: i === recent.length - 1 ? 0 : 1, borderBottomColor: '#EEF1F6' }}>
                <View style={{ flex: 1 }}>
                  <T weight="medium" style={{ fontSize: 14 }}>فاتورة {s.invoice_no}{s.customers ? ` · ${s.customers.name}` : ''}</T>
                  <Muted>{a === 0 ? 'اليوم' : a === 1 ? 'مبارح' : `قبل ${a} أيام`}{days > 0 && a > days ? ' · خلصت مدة التبديل' : ''}</Muted>
                </View>
                <T weight="semibold">{money(s.total, cur)}</T>
              </Pressable>
            );
          })}
          {recent && !recent.length ? <Muted style={{ padding: 10 }}>ما في فواتير قريبة</Muted> : null}
        </View>
      </Screen>
    );
  }

  return (
    <Screen bg={C.page}>
      <Head title="تبديل ومرتجع" sub={`فاتورة ${sale.invoice_no}${customer ? ` · ${customer.name}` : ''}`} close={() => (saleId ? close() : setSale(null))} />
      <View style={[box, { flexDirection: 'row', alignItems: 'center', backgroundColor: late ? '#FFF8F0' : C.greenSoft, borderColor: late ? '#FED7AA' : '#BBF7D0' }]}>
        <I d={late ? IC.warn : IC.check} size={18} color={late ? '#B45309' : C.green} />
        <T style={{ flex: 1, fontSize: 13, color: late ? '#9A3412' : '#166534' }}>
          {days <= 0 ? `من ${age === 0 ? 'اليوم' : `${age} أيام`}` : late ? `خلصت مدة التبديل (${days} أيام).${isOwner ? ' إنت صاحب المحل، بتقدر تكمّل.' : ' بس صاحب المحل بقدر يبدّل.'}` : `ضمن مدة التبديل (باقي ${days - age} ${days - age === 1 ? 'يوم' : 'أيام'})`}
        </T>
      </View>

      <View style={box}>
        <T weight="semibold" style={{ fontSize: 15 }}>شو رجّع؟</T>
        {items.map((x) => {
          const q = back[x.id] || 0;
          return (
            <View key={x.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, opacity: x.left > 0 ? 1 : 0.5 }}>
              <View style={{ flex: 1 }}>
                <T weight="medium" style={{ fontSize: 14 }}>{x.name}</T>
                <Muted>{money(Math.round(Number(x.price) * ratio * 100) / 100, cur)}{x.left <= 0 ? ' · رجعت كلها' : x.left < Number(x.qty) ? ` · رجع منها ${Number(x.qty) - x.left}` : ''}</Muted>
              </View>
              {x.left > 0 ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: C.page, borderRadius: 10 }}>
                  <Pressable onPress={() => setBack({ ...back, [x.id]: Math.min(x.left, q + 1) })} accessibilityLabel={`رجّع ${x.name}`} style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}><T weight="semibold" style={{ color: C.accent, fontSize: 18 }}>+</T></Pressable>
                  <T weight="bold" style={{ minWidth: 20, textAlign: 'center' }}>{q}</T>
                  <Pressable onPress={() => setBack({ ...back, [x.id]: Math.max(0, q - 1) })} accessibilityLabel="نقّص" style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}><T weight="semibold" style={{ color: C.muted, fontSize: 18 }}>−</T></Pressable>
                </View>
              ) : null}
            </View>
          );
        })}
        <Lbl>ليش رجّعها؟</Lbl>
        <Pills small items={REASONS.map((r) => [r, r])} value={reason} onChange={setReason} />
      </View>

      <View style={box}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <T weight="semibold" style={{ fontSize: 15 }}>شو أخد بدالها؟</T>
          <Pressable onPress={() => setAdding(true)} accessibilityRole="button"><T weight="semibold" style={{ color: C.accent, fontSize: 14 }}>+ ضيف قطعة</T></Pressable>
        </View>
        {fresh.map((l) => (
          <View key={l.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ width: 44 }}><Photo p={l.p} h={48} radius={10} /></View>
            <View style={{ flex: 1 }}>
              <T weight="medium" style={{ fontSize: 14 }}>{l.p.name}</T>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>{l.v && l.v.color ? <Dot hex={l.v.color_hex || hexOf(l.v.color)} size={10} /> : null}<Muted>{l.v ? l.v.name : ''}{l.n > 1 ? ` × ${l.n}` : ''}</Muted></View>
            </View>
            <T weight="semibold">{money(effPrice(l.p, l.v) * l.n, cur)}</T>
            <Pressable onPress={() => setFresh(fresh.filter((x) => x.key !== l.key))} accessibilityLabel="شيلها" style={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}><I d={IC.close} size={16} color={C.muted} /></Pressable>
          </View>
        ))}
        {!fresh.length ? <Muted>إذا بدّه مصاري أو رصيد بس، خلّيها فاضية</Muted> : null}
      </View>

      {R > 0 ? (
        <View style={box}>
          <Row a="رجّع" b={money(R, cur)} />
          {cut > 0 ? <Row a="بينزل من دينه" b={money(cut, cur)} color={C.green} /> : null}
          {fresh.length ? <Row a="أخد" b={money(N, cur)} /> : null}
          <View style={{ borderTopWidth: 1, borderTopColor: '#EEF1F6', paddingTop: 8 }}>
            {debtSale ? <Row a={`فاتورة دين: بينزل ${money(R, cur)} من دينه`} b="" strong color={C.green} />
              : diff > 0 ? <Row a="الفرق عليه" b={money(diff, cur)} strong color={C.accent} />
                : diff < 0 ? <Row a="الفرق إله" b={money(-diff, cur)} strong color={C.green} />
                  : <Row a="الفرق" b={cut > 0 && !fresh.length ? 'ولا إشي' : 'ولا إشي · تبديل مزبوط'} strong color={C.green} />}
          </View>
          {!debtSale && diff < 0 ? (
            <View style={{ gap: 8 }}>
              <Lbl>الفرق بيروح:</Lbl>
              <Pills small items={[['credit', 'رصيد إله بالمحل'], ...(isOwner || !fresh.length ? [['money', isSplit(sale) && paidBy(sale, 'transfer') && paidBy(sale, 'cash') ? 'رجّعله مصاري' : paidBy(sale, 'transfer') ? 'رجّعله تحويل' : 'رجّعله كاش']] : [])]} value={extra} onChange={setExtra} />
              {extra === 'credit' ? <Muted>الرصيد بيضل على رقمه، وبيستخدمه بأي شرية جاية</Muted> : null}
              {extra === 'credit' && !customer ? <CustomerPicker value={cust} onChange={setCust} /> : null}
            </View>
          ) : null}
          {(diff > 0 || (debtSale && fresh.length)) ? (
            <View style={{ gap: 8 }}>
              <Lbl>كيف دفع {debtSale ? 'القطعة الجديدة' : 'الفرق'}؟</Lbl>
              <MethodPick method={method} setMethod={setMethod} account={account} setAccount={setAccount} debt={can('debt') && !!customer} />
            </View>
          ) : null}
          {fresh.length && sellers.length ? (<><Lbl>مين باع؟</Lbl><Pills small items={sellers.map((x) => [x.id, x.name])} value={seller} onChange={(id) => setSeller(id === seller ? null : id)} /></>) : null}
        </View>
      ) : null}
      <Notice text={err} />
      <Button title={fresh.length ? 'تمّم التبديل' : 'تمّم الإرجاع'} onPress={go} loading={busy} disabled={!R || (late && !isOwner)} />
      {adding ? <AddPiece close={() => setAdding(false)} onAdd={(p, v, n) => setFresh((f) => [...f, { key: Date.now() + Math.random(), p, v, n }])} /> : null}
    </Screen>
  );
}
function Row({ a, b, strong, color }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, paddingVertical: 2 }}>
      <T weight={strong ? 'semibold' : 'regular'} style={{ fontSize: 14, color: strong ? color || C.ink : C.muted, flex: 1 }}>{a}</T>
      <T weight={strong ? 'bold' : 'semibold'} style={{ fontSize: 15, color: color || C.ink }}>{b}</T>
    </View>
  );
}

// ───────────────────────── الحجز بعربون
export function ReserveNew({ lines: preset, close, onDone }) {
  const { shop, cur, accounts } = useShop();
  const [lines, setLines] = useState((preset || []).map((l) => ({ key: l.key, p: l.p, v: l.v, n: l.n })));
  const [cust, setCust] = useState(null);
  const [dep, setDep] = useState('');
  const [days, setDays] = useState(7);
  const [method, setMethod] = useState('cash');
  const [account, setAccount] = useState(accounts[0] ? accounts[0].id : null);
  const [adding, setAdding] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const total = Math.round(lines.reduce((a, l) => a + effPrice(l.p, l.v) * l.n, 0) * 100) / 100;

  async function save() {
    setErr('');
    if (!lines.length) return setErr('اختار القطع');
    if (!cust) return setErr('اختار الزبون من القائمة، ولو جديد اكبس «+ زبون جديد» وبعدها «ضيفه»');
    if (!(num(dep) > 0)) return setErr('اكتب العربون');
    if (num(dep) > total) return setErr('العربون أكبر من الحساب');
    setBusy(true);
    const { error } = await supabase.rpc('reserve_items', {
      p_shop: shop.id, p_customer: cust.customer_id, p_items: lines.map((l) => ({ product_id: l.p.id, qty: l.n, ...(l.v ? { variant_id: l.v.id } : {}) })),
      p_deposit: num(dep), p_method: method, p_account: method === 'transfer' ? account : null, p_days: days, p_note: null,
    });
    setBusy(false);
    if (error) return setErr(niceError(error));
    play('success'); onDone();
  }
  return (
    <Screen bg={C.page}>
      <Head title="حجز بعربون" sub="القطع بتنشال من البيع لحد ما الزبون يكمّل" close={close} />
      <View style={box}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <T weight="semibold" style={{ fontSize: 15 }}>القطع</T>
          <Pressable onPress={() => setAdding(true)} accessibilityRole="button"><T weight="semibold" style={{ color: C.accent }}>+ قطعة</T></Pressable>
        </View>
        {lines.map((l) => (
          <View key={l.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ width: 44 }}><Photo p={l.p} h={48} radius={10} /></View>
            <View style={{ flex: 1 }}><T weight="medium" style={{ fontSize: 14 }}>{l.p.name}</T><Muted>{l.v ? l.v.name : ''}{l.n > 1 ? ` × ${l.n}` : ''}</Muted></View>
            <T weight="semibold">{money(effPrice(l.p, l.v) * l.n, cur)}</T>
            <Pressable onPress={() => setLines(lines.filter((x) => x.key !== l.key))} accessibilityLabel="شيلها" style={{ width: 30, height: 30, alignItems: 'center', justifyContent: 'center' }}><I d={IC.close} size={16} color={C.muted} /></Pressable>
          </View>
        ))}
        <Row a="الحساب" b={money(total, cur)} strong />
      </View>
      <View style={box}>
        <Lbl>الزبون</Lbl>
        <CustomerPicker value={cust} onChange={setCust} />
      </View>
      <View style={box}>
        <Field label="العربون" value={dep} onChangeText={setDep} placeholder="مثلاً 100" ltr keyboardType="decimal-pad" />
        {num(dep) > 0 && num(dep) <= total ? <Muted>بيضل عليه {money(total - num(dep), cur)}</Muted> : null}
        <MethodPick method={method} setMethod={setMethod} account={account} setAccount={setAccount} />
        <Lbl>بتضل محجوزة لـ</Lbl>
        <Pills small items={[[3, '3 أيام'], [7, 'أسبوع'], [14, 'أسبوعين'], [30, 'شهر']]} value={days} onChange={setDays} />
      </View>
      <Notice text={err} />
      <Button title="احجز" onPress={save} loading={busy} />
      {adding ? <AddPiece close={() => setAdding(false)} onAdd={(p, v, n) => setLines((x) => [...x, { key: Date.now() + Math.random(), p, v, n }])} /> : null}
    </Screen>
  );
}

export function Reservations({ close }) {
  const { shop, cur, accounts, isOwner, refresh } = useShop();
  const [tab, setTab] = useState('open');
  const [list, setList] = useState(null);
  const [paid, setPaid] = useState({});
  const [act, setAct] = useState(null); // { r, kind }
  const [creating, setCreating] = useState(false);
  const [tick, setTick] = useState(0);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    (async () => {
      const { data } = await supabase.from('reservations').select('*, customers(name, phone)').eq('shop_id', shop.id).eq('status', tab).order(tab === 'open' ? 'expires_on' : 'closed_at', { ascending: tab === 'open' }).limit(60);
      setList(data || []);
      const ids = (data || []).map((r) => r.id);
      if (ids.length) {
        const { data: m } = await supabase.from('credit_moves').select('reservation_id, kind, amount, sale_id').in('reservation_id', ids);
        const p = {};
        (m || []).forEach((x) => { if (x.sale_id) return; p[x.reservation_id] = (p[x.reservation_id] || 0) + (x.kind === 'add' ? 1 : x.kind === 'refund' ? -1 : 0) * Number(x.amount); });
        setPaid(p);
      }
    })();
  }, [tab, tick]);
  if (creating) return <ReserveNew close={() => setCreating(false)} onDone={() => { setCreating(false); refresh(); setTick((x) => x + 1); }} />;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return (
    <Screen bg={C.page}>
      <Head title="الحجوزات" sub="قطع محجوزة بعربون لحد ما الزبون يكمّل" close={close} />
      <Seg items={[['open', 'شغّالة'], ['done', 'خلصت'], ['cancelled', 'انلغت']]} value={tab} onChange={(t) => { setList(null); setTab(t); }} />
      {msg ? <Notice kind="ok" text={msg} /> : null}
      {(list || []).map((r) => {
        const pd = paid[r.id] || 0; const left = Math.max(0, Number(r.total) - pd);
        const dl = r.expires_on ? Math.round((Date.parse(r.expires_on) - Date.parse(gazaDay(Date.now()))) / DAY) : null;
        const tag = dl == null ? null : dl < 0 ? ['خلص وقته', C.red, C.redSoft] : dl === 0 ? ['بيخلص اليوم', C.red, C.redSoft] : dl === 1 ? ['بيخلص بكرا', C.red, C.redSoft] : [`باقي ${dl} أيام`, '#475569', '#EEF1F6'];
        const first = (r.items || [])[0] || {};
        return (
          <View key={r.id} style={[box, anim.enter]}>
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
              <View style={{ width: 54 }}><Photo p={{ id: first.product_id, image_url: first.image_url, name: first.name }} h={56} radius={12} /></View>
              <View style={{ flex: 1 }}>
                <T weight="semibold" style={{ fontSize: 15 }}>{r.customers ? r.customers.name : ''}</T>
                <Muted>{(r.items || []).map((x) => x.name + (Number(x.qty) > 1 ? ` ×${Number(x.qty)}` : '')).join('، ')}</Muted>
              </View>
              {tab === 'open' && tag ? <View style={{ paddingHorizontal: 9, height: 26, borderRadius: 13, backgroundColor: tag[2], justifyContent: 'center' }}><T weight="semibold" style={{ fontSize: 11, color: tag[1] }}>{tag[0]}</T></View> : null}
            </View>
            {tab === 'open' ? (
              <>
                <View style={{ height: 10, borderRadius: 99, backgroundColor: '#EEF1F6', overflow: 'hidden' }}><View style={{ width: `${Math.min(100, (pd / Number(r.total)) * 100)}%`, height: '100%', backgroundColor: C.green }} /></View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <T style={{ fontSize: 13 }}>دفع <T weight="bold" style={{ fontSize: 13 }}>{money(pd, cur)}</T> من {money(r.total, cur)}</T>
                  <T style={{ fontSize: 13, color: C.red }}>باقي {money(left, cur)}</T>
                </View>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Small label="دفعة جديدة" onPress={() => setAct({ r, kind: 'pay', left })} />
                  <Small label="كمّل · سلّمها" primary onPress={() => setAct({ r, kind: 'done', left })} />
                  <Small label="الغي" danger onPress={() => setAct({ r, kind: 'cancel', pd })} />
                </View>
              </>
            ) : <Muted>{money(r.total, cur)} · {dayTxt(r.closed_at || r.created_at)}</Muted>}
          </View>
        );
      })}
      {list && !list.length ? <Muted style={{ textAlign: 'center', marginTop: 10 }}>{tab === 'open' ? 'ما في حجوزات شغّالة' : 'ما في إشي هون'}</Muted> : null}
      <Pressable onPress={() => setCreating(true)} accessibilityRole="button" style={{ height: 54, borderRadius: 16, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#B8C4DA', alignItems: 'center', justifyContent: 'center' }}>
        <T weight="semibold" style={{ color: C.accent }}>+ حجز جديد</T>
      </Pressable>
      {act ? <ResAction act={act} close={() => setAct(null)} done={(m) => { setAct(null); setMsg(m || ''); refresh(); setTick((x) => x + 1); }} /> : null}
    </Screen>
  );
}
const Small = ({ label, onPress, primary, danger }) => (
  <Pressable onPress={onPress} accessibilityRole="button" style={{ flex: 1, height: 44, borderRadius: 12, backgroundColor: primary ? C.brand : '#fff', borderWidth: primary ? 0 : 1, borderColor: danger ? '#FECACA' : C.lineSoft, alignItems: 'center', justifyContent: 'center' }}>
    <T weight="semibold" style={{ fontSize: 13, color: primary ? '#fff' : danger ? C.red : C.ink }}>{label}</T>
  </Pressable>
);
function ResAction({ act, close, done }) {
  const { cur, accounts, isOwner } = useShop();
  const sellers = useSellers();
  const { r, kind } = act;
  const [amt, setAmt] = useState(kind === 'pay' ? '' : '');
  const [method, setMethod] = useState('cash');
  const [account, setAccount] = useState(accounts[0] ? accounts[0].id : null);
  const [refund, setRefund] = useState('credit');
  const [seller, setSeller] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function go() {
    setErr(''); setBusy(true);
    let res;
    if (kind === 'pay') res = await supabase.rpc('reservation_pay', { p_res: r.id, p_amount: num(amt), p_method: method, p_account: method === 'transfer' ? account : null });
    else if (kind === 'done') res = await supabase.rpc('complete_reservation', { p_res: r.id, p_method: act.left > 0 ? method : 'cash', p_account: method === 'transfer' ? account : null, p_transfer_status: 'confirmed', p_seller: seller, p_cash_given: null });
    else res = await supabase.rpc('cancel_reservation', { p_res: r.id, p_refund: refund, p_method: method });
    setBusy(false);
    if (res.error) return setErr(niceError(res.error));
    play('success'); done(kind === 'done' && res.data ? `تمام، انعملت فاتورة ${res.data.invoice_no}${Number(res.data.pay) > 0 ? ` ودفعت ${money(res.data.pay, cur)}` : ''}.` : kind === 'cancel' ? 'انلغى الحجز والقطع رجعت للبيع.' : '');
  }
  const name = r.customers ? r.customers.name : '';
  return (
    <Sheet close={close} label="الحجز">
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <T weight="bold" style={{ flex: 1, fontSize: 18 }}>{kind === 'pay' ? `دفعة من ${name}` : kind === 'done' ? `${name} كمّلت` : `الغي حجز ${name}`}</T>
        <CloseX onPress={close} />
      </View>
      {kind === 'pay' ? (
        <>
          <Field label={`المبلغ (باقي ${money(act.left, cur)})`} value={amt} onChangeText={setAmt} placeholder={String(act.left)} ltr keyboardType="decimal-pad" />
          <MethodPick method={method} setMethod={setMethod} account={account} setAccount={setAccount} />
        </>
      ) : kind === 'done' ? (
        <>
          <T style={{ fontSize: 15 }}>{act.left > 0 ? `بيضل عليها ${money(act.left, cur)}، كيف دفعتهم؟` : 'دفعت كل الحساب. بتنعمل فاتورة وبتسلّمها القطع.'}</T>
          {act.left > 0 ? <MethodPick method={method} setMethod={setMethod} account={account} setAccount={setAccount} /> : null}
          {sellers.length ? <><T weight="medium" style={{ fontSize: 13, color: C.muted }}>مين باع؟</T><Pills small items={sellers.map((x) => [x.id, x.name])} value={seller} onChange={(id) => setSeller(id === seller ? null : id)} /></> : null}
        </>
      ) : (
        <>
          <T style={{ fontSize: 14 }}>القطع بترجع للبيع.{act.pd > 0 ? ` والعربون (${money(act.pd, cur)}):` : ''}</T>
          {act.pd > 0 ? <Pills small items={[['credit', 'صار رصيد إلها'], ...(isOwner ? [['money', 'رجّعلها مصاري']] : [])]} value={refund} onChange={setRefund} /> : null}
          {act.pd > 0 && refund === 'money' ? <Pills small items={[['cash', 'كاش'], ['transfer', 'تحويل']]} value={method} onChange={setMethod} /> : null}
        </>
      )}
      <Notice text={err} />
      <Button title={kind === 'pay' ? 'سجّل الدفعة' : kind === 'done' ? 'سلّمها واعمل فاتورة' : 'الغي الحجز'} onPress={go} loading={busy} kind={kind === 'cancel' ? 'secondary' : 'primary'} />
    </Sheet>
  );
}

// ───────────────────────── الزباين: بستنوا مقاس، رصيد، ديون
export function ClothesCustomers({ openCustomer, newDebt, toSuppliers }) {
  const { shop, cur, products, isOwner, can } = useShop();
  const [tab, setTab] = useState('wait');
  const [reqs, setReqs] = useState(null);
  const [credits, setCredits] = useState(null);
  const [tick, setTick] = useState(0);
  const [refund, setRefund] = useState(null);
  useEffect(() => {
    supabase.from('size_requests').select('*, customers(name, phone)').eq('shop_id', shop.id).in('status', ['waiting', 'notified']).order('created_at', { ascending: false }).then(({ data }) => setReqs(data || []), () => setReqs([]));
    (async () => {
      const { data } = await supabase.from('customer_credits').select('*').eq('shop_id', shop.id).gt('balance', 0).order('balance', { ascending: false });
      const ids = (data || []).map((x) => x.customer_id);
      const { data: cs } = ids.length ? await supabase.from('customers').select('id, name, phone').in('id', ids) : { data: [] };
      setCredits((data || []).map((x) => ({ ...x, c: (cs || []).find((c) => c.id === x.customer_id) || {} })));
    })();
  }, [tick]);
  const pById = useMemo(() => Object.fromEntries(products.map((p) => [p.id, p])), [products]);
  const avail = (r) => { const p = pById[r.product_id]; if (!p) return false; const v = r.variant_id ? (p.variants || []).find((x) => x.id === r.variant_id) : null; return v ? Number(v.qty) > 0 : Number(p.qty) > 0; };
  async function tell(r) {
    const p = pById[r.product_id];
    const text = `مرحبا ${r.customers.name}، وصل ${p ? p.name : ''} ${r.wanted || ''} اللي سألتي عنه 🌷 بنستناكي بـ${shop.name}.`;
    Linking.openURL(`https://wa.me/${waNumber(r.customers.phone)}?text=${encodeURIComponent(text)}`);
    await supabase.from('size_requests').update({ status: 'notified', notified_at: new Date().toISOString() }).eq('id', r.id);
    setTick((x) => x + 1);
  }
  async function finish(r) { await supabase.from('size_requests').update({ status: 'done' }).eq('id', r.id); setTick((x) => x + 1); }
  const nWait = (reqs || []).length; const nCred = (credits || []).length;
  if (tab === 'debts') {
    return (
      <View style={{ flex: 1 }}>
        <View style={{ backgroundColor: C.page, paddingHorizontal: 16, paddingTop: 14 }}><View style={{ maxWidth: 520, width: '100%', alignSelf: 'center' }}><Seg items={[['wait', `بستنوا مقاس${nWait ? ` (${nWait})` : ''}`], ['credit', `رصيد${nCred ? ` (${nCred})` : ''}`], ['debts', 'ديون']]} value={tab} onChange={setTab} /></View></View>
        <Debts openCustomer={openCustomer} newDebt={newDebt} toSuppliers={toSuppliers} />
      </View>
    );
  }
  return (
    <Screen bg={C.page}>
      <View><T weight="bold" style={{ fontSize: 22 }} accessibilityRole="header">الزباين</T><Muted>اللي بستنوا مقاس، واللي إلهم رصيد، واللي عليهم دين</Muted></View>
      <Seg items={[['wait', `بستنوا مقاس${nWait ? ` (${nWait})` : ''}`], ['credit', `رصيد${nCred ? ` (${nCred})` : ''}`], ['debts', 'ديون']]} value={tab} onChange={setTab} />
      {tab === 'wait' ? (
        <>
          <View style={[box, { gap: 0, paddingVertical: 4 }]}>
            {(reqs || []).map((r, i) => {
              const p = pById[r.product_id]; const ok = avail(r);
              return (
                <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: i === reqs.length - 1 ? 0 : 1, borderBottomColor: '#EEF1F6' }}>
                  <View style={{ width: 44 }}><Photo p={p || { id: r.product_id }} h={48} radius={10} /></View>
                  <View style={{ flex: 1 }}>
                    <T weight="semibold" style={{ fontSize: 14 }}>{r.customers ? r.customers.name : ''}</T>
                    <Muted>{p ? p.name : 'موديل انشال'} · {r.wanted}{r.status === 'notified' ? ' · بلّغناه' : ''}</Muted>
                  </View>
                  {ok && r.status === 'waiting' && r.customers && r.customers.phone ? (
                    <Pressable onPress={() => tell(r)} accessibilityRole="button" style={{ height: 38, paddingHorizontal: 12, borderRadius: 11, backgroundColor: C.green, justifyContent: 'center' }}><T weight="semibold" style={{ color: '#fff', fontSize: 13 }}>وصل · بلّغه</T></Pressable>
                  ) : ok ? (
                    <Pressable onPress={() => finish(r)} accessibilityRole="button" style={{ height: 38, paddingHorizontal: 12, borderRadius: 11, borderWidth: 1, borderColor: C.lineSoft, justifyContent: 'center' }}><T weight="semibold" style={{ fontSize: 13 }}>خلص، أخدها</T></Pressable>
                  ) : (
                    <Pressable onPress={() => finish(r)} accessibilityRole="button" accessibilityLabel="شيله من القائمة" style={{ height: 30, paddingHorizontal: 10, borderRadius: 15, backgroundColor: '#EEF1F6', justifyContent: 'center' }}><T style={{ fontSize: 11, color: '#475569' }}>لسا ما وصل</T></Pressable>
                  )}
                </View>
              );
            })}
            {reqs && !reqs.length ? <Muted style={{ padding: 10 }}>ما حدا بستنى مقاس. لما مقاس يخلص وأنت بتبيع، سجّل الزبون من شاشة المقاسات.</Muted> : null}
          </View>
          <Muted>لما تستلم المقاس بيطلع زر «بلّغه»، وبيفتح واتساب برسالة إنه وصل</Muted>
        </>
      ) : (
        <View style={[box, { gap: 0, paddingVertical: 4 }]}>
          {(credits || []).map((x, i) => (
            <View key={x.customer_id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderBottomWidth: i === credits.length - 1 ? 0 : 1, borderBottomColor: '#EEF1F6' }}>
              <View style={{ flex: 1 }}><T weight="semibold" style={{ fontSize: 14 }}>{x.c.name}</T>{x.c.phone ? <Muted>{x.c.phone}</Muted> : null}</View>
              <View style={{ paddingHorizontal: 10, height: 28, borderRadius: 14, backgroundColor: C.greenSoft, justifyContent: 'center' }}><T weight="semibold" style={{ fontSize: 13, color: C.green }}>{money(x.balance, cur)}</T></View>
              {isOwner ? <Pressable onPress={() => setRefund(x)} accessibilityRole="button" style={{ paddingHorizontal: 8, height: 34, justifyContent: 'center' }}><T style={{ fontSize: 12, color: C.accent }}>رجّعه مصاري</T></Pressable> : null}
            </View>
          ))}
          {credits && !credits.length ? <Muted style={{ padding: 10 }}>ما حدا إله رصيد. الرصيد بيصير من التبديل أو من عربون حجز انلغى.</Muted> : null}
        </View>
      )}
      {refund ? <RefundSheet x={refund} close={() => setRefund(null)} done={() => { setRefund(null); setTick((t) => t + 1); }} /> : null}
    </Screen>
  );
}
function RefundSheet({ x, close, done }) {
  const { shop, cur } = useShop();
  const [amt, setAmt] = useState(String(Number(x.balance)));
  const [m, setM] = useState('cash');
  const [err, setErr] = useState('');
  async function go() {
    const { error } = await supabase.rpc('refund_credit', { p_shop: shop.id, p_customer: x.customer_id, p_amount: num(amt), p_method: m });
    if (error) return setErr(niceError(error));
    done();
  }
  return (
    <Sheet close={close} label="رجّع الرصيد">
      <View style={{ flexDirection: 'row', alignItems: 'center' }}><T weight="bold" style={{ flex: 1, fontSize: 18 }}>رجّع رصيد {x.c.name} مصاري</T><CloseX onPress={close} /></View>
      <Field label={`المبلغ (رصيده ${money(x.balance, cur)})`} value={amt} onChangeText={setAmt} ltr keyboardType="decimal-pad" />
      <Pills small items={[['cash', 'كاش من الدرج'], ['transfer', 'تحويل']]} value={m} onChange={setM} />
      <Notice text={err} />
      <Button title="رجّعه" onPress={go} />
    </Sheet>
  );
}

// ───────────────────────── أرقام الملابس
export function ClothesNumbers({ close, openStock }) {
  const { shop, cur } = useShop();
  const [period, setPeriod] = useState('month');
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { setD(null); supabase.rpc('clothes_stats', { p_shop: shop.id, p_period: period }).then(({ data, error }) => { if (error) setErr(niceError(error)); else setD(data); }); }, [period]);
  const maxS = d && d.sizes.length ? Number(d.sizes[0].qty) : 1;
  const totC = d ? d.colors.reduce((a, x) => a + Number(x.qty), 0) : 0;
  return (
    <Screen bg={C.page}>
      <Head title="أرقام الملابس" close={close} />
      <Pills small items={[['today', 'اليوم'], ['week', 'الأسبوع'], ['month', 'الشهر'], ['season', 'الموسم']]} value={period} onChange={setPeriod} />
      <Notice text={err} />
      {d ? (
        <>
          <View style={box}>
            <T weight="semibold" style={{ fontSize: 15 }}>أكثر مقاس بينباع</T>
            {d.sizes.slice(0, 8).map((x) => (
              <View key={x.size} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <T weight="semibold" style={{ width: 44, fontSize: 13 }}>{x.size}</T>
                <View style={{ flex: 1, height: 22, borderRadius: 7, backgroundColor: '#EEF1F6', overflow: 'hidden' }}><View style={{ width: `${(Number(x.qty) / maxS) * 100}%`, height: '100%', backgroundColor: C.brand }} /></View>
                <T style={{ width: 34, fontSize: 13, color: C.muted }}>{Number(x.qty)}</T>
              </View>
            ))}
            {d.sizes.length >= 2 ? <Muted>اطلب من {d.sizes[0].size} و{d.sizes[1].size} أكثر بالسيري الجاي</Muted> : null}
            {!d.sizes.length ? <Muted>لسا ما في بيع بهالفترة</Muted> : null}
          </View>
          <View style={box}>
            <T weight="semibold" style={{ fontSize: 15 }}>أكثر لون بينباع</T>
            {totC ? (
              <>
                <View style={{ flexDirection: 'row', height: 26, borderRadius: 9, overflow: 'hidden' }}>
                  {d.colors.map((x) => <View key={x.color} style={{ width: `${(Number(x.qty) / totC) * 100}%`, backgroundColor: x.hex || hexOf(x.color) }} />)}
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
                  {d.colors.slice(0, 6).map((x) => <View key={x.color} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}><Dot hex={x.hex || hexOf(x.color)} size={10} /><T style={{ fontSize: 12 }}>{x.color} {Math.round((Number(x.qty) / totC) * 100)}%</T></View>)}
                </View>
              </>
            ) : <Muted>لسا ما في بيع بهالفترة</Muted>}
          </View>
          {d.sellers.length ? (
            <View style={box}>
              <T weight="semibold" style={{ fontSize: 15 }}>البيّاعين</T>
              {d.sellers.map((x) => (
                <View key={x.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: C.accentSoft, alignItems: 'center', justifyContent: 'center' }}><T weight="bold" style={{ color: C.accent }}>{initial(x.name)}</T></View>
                  <T style={{ flex: 1 }}>{x.name}</T><Muted>{count(Number(x.qty), 'قطعة وحدة', 'قطعتين', 'قطع', 'قطعة')}</Muted><T weight="bold">{money(x.amt, cur)}</T>
                </View>
              ))}
            </View>
          ) : null}
          <View style={box}>
            <T weight="semibold" style={{ fontSize: 15 }}>التبديل والمرتجع</T>
            <Row a="تبديلات ومرتجعات" b={String(d.exchanges)} />
            {d.top_reason ? <Row a="أكثر سبب" b={d.top_reason} /> : null}
            <Row a="رصيد عند الزباين" b={money(d.credit_out, cur)} />
          </View>
          {d.missing.length ? (
            <View style={box}>
              <T weight="semibold" style={{ fontSize: 15 }}>موديلات ناقصها مقاسات</T>
              {d.missing.slice(0, 8).map((x) => (
                <Pressable key={x.id} onPress={() => openStock && openStock(x.id)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ width: 40 }}><Photo p={x} h={44} radius={9} /></View>
                  <T style={{ flex: 1, fontSize: 14 }}>{x.name}</T>
                  <T style={{ fontSize: 12, color: C.red }}>{count(x.gone, 'مقاس خلص', 'مقاسين خلصوا', 'مقاسات خلصت', 'مقاس خلص')}</T><Muted>انباع {Number(x.sold)}</Muted>
                </Pressable>
              ))}
            </View>
          ) : null}
        </>
      ) : !err ? <Muted>بنجيب الأرقام…</Muted> : null}
    </Screen>
  );
}

// ───────────────────────── وصل جديد
export function NewArrivals({ close }) {
  const { shop, products, cur } = useShop();
  const recentIds = products.filter((p) => Date.now() - new Date(p.created_at) < 14 * DAY).map((p) => p.id);
  const [sel, setSel] = useState(recentIds.slice(0, 6));
  const [who, setWho] = useState('all');
  const [people, setPeople] = useState(null);
  const [sent, setSent] = useState({});
  const [step, setStep] = useState('pick');
  const picked = products.filter((p) => sel.includes(p.id));
  const text = `وصلنا جديد ✨\n${picked.map((p) => `${p.name} · ${money(effPrice(p), cur)}`).join('\n')}\nبتلاقيهم بـ${shop.name}، أهلاً فيكم 🌷`;
  const [msg, setMsg] = useState('');
  useEffect(() => { setMsg(text); }, [sel.join(',')]);
  async function loadPeople() {
    let q = supabase.from('customers').select('id, name, phone').eq('shop_id', shop.id).not('phone', 'is', null).order('name');
    const { data } = await q;
    let list = data || [];
    if (who === 'month') {
      const { data: s } = await supabase.from('sales').select('customer_id').eq('shop_id', shop.id).not('customer_id', 'is', null).gte('created_at', new Date(Date.now() - 30 * DAY).toISOString());
      const ids = new Set((s || []).map((x) => x.customer_id));
      list = list.filter((c) => ids.has(c.id));
    }
    setPeople(list); setStep('send');
  }
  if (step === 'send') {
    const n = Object.keys(sent).length;
    return (
      <Screen bg={C.page}>
        <Head title="ابعت للزباين" sub={`${n} من ${(people || []).length}`} close={() => setStep('pick')} />
        <Notice kind="info" text="كل زر بيفتح واتساب برسالة جاهزة، وانت بتكبس «ابعت» هناك." />
        <View style={[box, { gap: 0, paddingVertical: 4 }]}>
          {(people || []).map((c, i) => (
            <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: i === people.length - 1 ? 0 : 1, borderBottomColor: '#EEF1F6' }}>
              <View style={{ flex: 1 }}><T weight="medium" style={{ fontSize: 14 }}>{c.name}</T><Muted>{c.phone}</Muted></View>
              <Pressable onPress={() => { Linking.openURL(`https://wa.me/${waNumber(c.phone)}?text=${encodeURIComponent(msg)}`); setSent({ ...sent, [c.id]: 1 }); }} accessibilityRole="button"
                style={{ height: 38, paddingHorizontal: 14, borderRadius: 11, backgroundColor: sent[c.id] ? C.greenSoft : C.green, justifyContent: 'center' }}>
                <T weight="semibold" style={{ fontSize: 13, color: sent[c.id] ? C.green : '#fff' }}>{sent[c.id] ? 'انبعت ✓' : 'ابعت'}</T>
              </Pressable>
            </View>
          ))}
          {people && !people.length ? <Muted style={{ padding: 10 }}>ما في زباين بأرقام جوال هون</Muted> : null}
        </View>
      </Screen>
    );
  }
  return (
    <Screen bg={C.page}>
      <Head title="وصل جديد" sub="ابعت للزباين الموديلات الجديدة" close={close} />
      <View style={box}>
        <Lbl>شو بدك تعرض؟</Lbl>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {products.slice().sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 18).map((p) => {
            const on = sel.includes(p.id);
            return (
              <Pressable key={p.id} onPress={() => setSel(on ? sel.filter((x) => x !== p.id) : [...sel, p.id])} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={p.name} style={{ width: '31%', flexGrow: 1, maxWidth: '33%' }}>
                <Photo p={p} h={140} style={{ borderWidth: on ? 2 : 0, borderColor: C.accent }} />
                <View style={{ position: 'absolute', top: 6, left: 6, width: 24, height: 24, borderRadius: 12, backgroundColor: on ? C.brand : 'rgba(15,23,42,.25)', borderWidth: 2, borderColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>{on ? <I d={IC.check} size={13} color="#fff" w={3} /> : null}</View>
                <T style={{ fontSize: 12, marginTop: 4 }} numberOfLines={1}>{p.name}</T>
              </Pressable>
            );
          })}
        </View>
      </View>
      <View style={box}>
        <Lbl>الرسالة</Lbl>
        <TextInput value={msg} onChangeText={setMsg} multiline accessibilityLabel="الرسالة"
          style={{ minHeight: 120, borderRadius: 14, backgroundColor: '#ECFDF3', padding: 12, fontFamily: F.regular, fontSize: 14, color: C.ink, textAlign: 'right', lineHeight: 22, outlineStyle: 'none' }} />
        <Muted>الصور ما بتنبعت لحالها. بعد ما تفتح واتساب ضيف صورها من جوالك.</Muted>
      </View>
      <View style={box}>
        <Lbl>لمين؟</Lbl>
        <Pills small items={[['all', 'كل الزباين'], ['month', 'زباين الشهر']]} value={who} onChange={setWho} />
      </View>
      <Button title="كمّل" onPress={loadPeople} disabled={!sel.length} />
    </Screen>
  );
}

// ───────────────────────── للرئيسية: أزرار سريعة وتنبيهات الملابس
export function ClothesHomeBits({ go, openTool, sum }) {
  const { shop, products, cur, can } = useShop();
  const [waits, setWaits] = useState([]);
  const [soon, setSoon] = useState([]);
  useEffect(() => {
    const load = async () => {
      await supabase.auth.getSession(); // أول فتحة: نستنى الدخول يرجع من الجهاز
      supabase.from('size_requests').select('id, product_id, variant_id').eq('shop_id', shop.id).eq('status', 'waiting').then(({ data }) => setWaits(data || []), () => {});
      const t = gazaDay(Date.now() + DAY);
      supabase.from('reservations').select('id, expires_on, customers(name)').eq('shop_id', shop.id).eq('status', 'open').lte('expires_on', t).then(({ data }) => setSoon(data || []), () => {});
    };
    load();
    const t2 = setTimeout(load, 2500);
    return () => clearTimeout(t2);
  }, [products.length, sum && sum.invoices]);
  const gaps = products.filter((p) => p.has_variants && Number(p.qty) > 0 && missingOf(p).length);
  const top = gaps[0];
  const tile = (label, d, fg, bg, on) => (
    <Pressable key={label} onPress={on} accessibilityRole="button" style={{ flex: 1, backgroundColor: '#fff', borderWidth: 1, borderColor: C.lineSoft, borderRadius: 18, paddingVertical: 12, alignItems: 'center', gap: 6 }}>
      <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}><I d={d} color={fg} /></View>
      <T weight="medium" style={{ fontSize: 13 }}>{label}</T>
    </Pressable>
  );
  const line = (k, tag, fg, bg, text, on, last) => (
    <Pressable key={k} onPress={on} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, borderBottomWidth: last ? 0 : 1, borderBottomColor: '#EEF1F6' }}>
      <View style={{ paddingHorizontal: 9, height: 26, borderRadius: 13, backgroundColor: bg, justifyContent: 'center' }}><T weight="semibold" style={{ fontSize: 11, color: fg }}>{tag}</T></View>
      <T style={{ flex: 1, fontSize: 14 }}>{text}</T><T style={{ color: C.muted }}>‹</T>
    </Pressable>
  );
  const arrived = (r) => { const p = products.find((x) => x.id === r.product_id); if (!p) return false; const v = r.variant_id ? (p.variants || []).find((x) => x.id === r.variant_id) : null; return Number((v || p).qty) > 0; };
  const here = waits.filter(arrived); const wait = waits.length - here.length;
  const alerts = [
    top ? ['gap', 'مقاسات خلصت', C.red, C.redSoft, gaps.length === 1 ? `${top.name}: خلص ${missingOf(top).map((v) => v.name).slice(0, 3).join('، ')}` : `${count(gaps.length, 'موديل واحد', 'موديلين', 'موديلات', 'موديل')} ناقصها مقاسات`, () => (gaps.length === 1 && can('stock') ? openTool('stock:' + top.id) : go('inventory', 'gaps'))] : null,
    here.length ? ['here', 'وصل المقاس', C.green, C.greenSoft, `${count(here.length, 'زبون واحد', 'زبونين', 'زباين', 'زبون')} مقاسهم وصل، بلّغهم`.replace('زبون واحد مقاسهم وصل، بلّغهم', 'زبون واحد مقاسه وصل، بلّغه'), () => go('debts')] : null,
    wait ? ['wait', 'بستنوا مقاس', C.accent, C.accentSoft, `${count(wait, 'زبون واحد بستنى مقاس يوصل', 'زبونين بستنوا مقاسات', 'زباين بستنوا مقاسات', 'زبون بستنوا مقاسات')}`, () => go('debts')] : null,
    soon.length ? ['res', 'حجز بيخلص', '#B45309', '#FFF4E5', soon.length === 1 ? `حجز ${soon[0].customers ? soon[0].customers.name : ''} بيخلص قريب` : `${soon.length} حجوزات بيخلصوا قريب`, () => openTool('reserve')] : null,
  ].filter(Boolean);
  return (
    <>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {tile('تبديل', IC.swap, C.accent, C.accentSoft, () => openTool('exchange'))}
        {tile('حجز بعربون', IC.bookmark, '#B45309', '#FFF4E5', () => openTool('reserve'))}
        {can('stock') ? tile('استلام سيري', IC.box, C.green, C.greenSoft, () => go('inventory', 'receive')) : tile('الزباين', IC.users, '#475569', '#EEF1F6', () => go('debts'))}
      </View>
      {alerts.length ? (
        <View style={{ backgroundColor: '#fff', borderRadius: 22, padding: 16, paddingVertical: 8 }}>
          <T weight="semibold" style={{ fontSize: 16, marginTop: 6, marginBottom: 2 }}>انتبه لهدول</T>
          {alerts.map((a, i) => line(a[0], a[1], a[2], a[3], a[4], a[5], i === alerts.length - 1))}
        </View>
      ) : null}
    </>
  );
}

// ───────────────────────── الإعدادات: البيّاعين ومدة التبديل
export function ClothesSettings() {
  const { shop, isOwner, refresh } = useShop();
  const [list, setList] = useState([]);
  const [name, setName] = useState('');
  const [days, setDays] = useState(String(shop.exchange_days ?? 7));
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const load = useCallback(() => supabase.from('sellers').select('*').eq('shop_id', shop.id).eq('active', true).order('created_at').then(({ data }) => setList(data || [])), [shop.id]);
  useEffect(() => { load(); }, [load]);
  if (!isOwner) return null;
  async function add() {
    setErr('');
    if (!name.trim()) return;
    const { error } = await supabase.from('sellers').insert({ shop_id: shop.id, name: name.trim() });
    if (error) return setErr(niceError(error));
    setName(''); load();
  }
  async function del(id) { await supabase.from('sellers').update({ active: false }).eq('id', id); load(); }
  async function saveDays() {
    setErr(''); setMsg('');
    const { error } = await supabase.from('shops').update({ exchange_days: Math.max(0, Math.min(365, Math.round(num(days)))) }).eq('id', shop.id);
    if (error) return setErr(niceError(error));
    setMsg('انحفظت'); refresh();
  }
  return (
    <View style={[box, { borderRadius: 22 }]}>
      <T weight="semibold" style={{ fontSize: 16 }}>محل الملابس</T>
      <Lbl>البيّاعين (بيطلعوا بالدفع عشان تعرف مين باع)</Lbl>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {list.map((x) => (
          <View key={x.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 12, borderRadius: 12, backgroundColor: C.page }}>
            <T style={{ fontSize: 14 }}>{x.name}</T>
            <Pressable onPress={() => del(x.id)} accessibilityLabel={`شيل ${x.name}`}><I d={IC.close} size={14} color={C.muted} /></Pressable>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <TextInput value={name} onChangeText={setName} placeholder="اسم البيّاع" placeholderTextColor="#94A3B8" accessibilityLabel="اسم البيّاع" onSubmitEditing={add}
          style={{ flex: 1, height: 46, borderRadius: 12, borderWidth: 1, borderColor: C.line, paddingHorizontal: 12, fontFamily: F.regular, fontSize: 15, color: C.ink, textAlign: 'right', outlineStyle: 'none' }} />
        <Pressable onPress={add} accessibilityRole="button" style={{ height: 46, paddingHorizontal: 16, borderRadius: 12, backgroundColor: C.accentSoft, justifyContent: 'center' }}><T weight="semibold" style={{ color: C.accent }}>ضيف</T></Pressable>
      </View>
      <Lbl>مدة التبديل (أيام)</Lbl>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <TextInput value={days} onChangeText={setDays} keyboardType="number-pad" accessibilityLabel="مدة التبديل بالأيام"
          style={{ width: 90, height: 46, borderRadius: 12, borderWidth: 1, borderColor: C.line, fontFamily: F.semibold, fontSize: 16, color: C.ink, textAlign: 'center', outlineStyle: 'none' }} />
        <Pressable onPress={saveDays} accessibilityRole="button" style={{ height: 46, paddingHorizontal: 16, borderRadius: 12, backgroundColor: C.accentSoft, justifyContent: 'center' }}><T weight="semibold" style={{ color: C.accent }}>احفظ</T></Pressable>
        {msg ? <T style={{ color: C.green, fontSize: 13 }}>{msg}</T> : null}
      </View>
      <Muted>بتنطبع على الفاتورة. بعدها بس صاحب المحل بقدر يبدّل. (0 = بدون مدة)</Muted>
      <Notice text={err} />
    </View>
  );
}
