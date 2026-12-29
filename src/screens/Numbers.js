import React, { useCallback, useEffect, useState } from 'react';
import { View, Pressable, ActivityIndicator, Platform } from 'react-native';
import { C, F, T, Screen, Button, Notice, Field } from '../ui';
import { anim } from '../fx';
import { Empty } from '../Empty';
import { supabase, niceError } from '../supabase';
import { useShop, money, num, count, fmtQty } from '../store';
import { Head } from './OwnerTools';
import { TextInput } from '../Input';
import { has } from '../text';
import { KINDS as EXP } from './Expenses';

const Box = ({ children, style }) => <View style={[{ backgroundColor: '#fff', borderRadius: 22, borderWidth: 1, borderColor: C.lineSoft, padding: 16, gap: 12 }, style]}>{children}</View>;
const Muted = ({ children, style }) => <T style={[{ fontSize: 12, color: C.muted }, style]}>{children}</T>;
function Pills({ items, value, onChange }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {items.map(([id, label]) => {
        const on = id === value;
        return (
          <Pressable key={String(id)} onPress={() => onChange(id)} accessibilityRole="radio" accessibilityState={{ checked: on }}
            style={{ height: 40, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: on ? C.brand : C.lineSoft, backgroundColor: on ? C.brand : '#fff', justifyContent: 'center' }}>
            <T weight="medium" style={{ fontSize: 14, color: on ? '#fff' : C.ink }}>{label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const ago = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d; };
const dshort = (x) => new Date(x).toLocaleDateString('ar-JO-u-nu-latn', { day: 'numeric', month: 'short' });

// ───────────────────────── ربح الأقسام
export function CatProfit({ close }) {
  const { shop, cur } = useShop();
  const [per, setPer] = useState('month');
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    setRows(null);
    supabase.rpc('category_profit_period', { p_shop: shop.id, p_period: per }).then(({ data, error }) => { if (error) setErr(niceError(error)); setRows(data || []); });
  }, [per, shop.id]);
  const tot = (rows || []).reduce((a, r) => ({ s: a.s + Number(r.sales), p: a.p + Number(r.profit) }), { s: 0, p: 0 });
  const max = Math.max(1, ...(rows || []).map((r) => Number(r.profit)));
  return (
    <Screen bg={C.page}>
      <Head title="ربح الأقسام" close={close} />
      <Pills items={[['today', 'اليوم'], ['week', 'آخر 7 أيام'], ['month', 'هالشهر']]} value={per} onChange={setPer} />
      <Notice text={err} />
      {!rows ? <ActivityIndicator color={C.accent} /> : (
        <>
          <Box style={{ flexDirection: 'row' }}>
            <View style={{ flex: 1 }}><Muted>المبيعات</Muted><T weight="bold" style={{ fontSize: 20 }}>{money(tot.s, cur)}</T></View>
            <View style={{ flex: 1 }}><Muted>الربح</Muted><T weight="bold" style={{ fontSize: 20, color: C.green }}>{money(tot.p, cur)}</T></View>
          </Box>
          <Box style={{ gap: 14 }}>
            {rows.length === 0 ? <Muted>ما في بيع بهالفترة</Muted> : rows.map((r) => {
              const m = Number(r.sales) > 0 ? Math.round((Number(r.profit) / Number(r.sales)) * 100) : 0;
              return (
                <View key={r.category_id || 'none'} style={{ gap: 6 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
                    <T weight="semibold" style={{ flex: 1, fontSize: 15 }}>{r.name}</T>
                    <T weight="bold" style={{ color: Number(r.profit) >= 0 ? C.green : C.red }}>{money(r.profit, cur)}</T>
                  </View>
                  <View style={{ height: 8, borderRadius: 99, backgroundColor: '#EEF1F6', overflow: 'hidden' }}>
                    <View style={[{ width: `${Math.max(2, Math.round((Math.max(0, Number(r.profit)) / max) * 100))}%`, height: '100%', backgroundColor: C.green }, anim.grow]} />
                  </View>
                  <Muted>باع {money(r.sales, cur)} · بتربح {m}% من كل بيعة</Muted>
                </View>
              );
            })}
          </Box>
          <Muted style={{ textAlign: 'center' }}>الربح بعد الخصم والمرتجعات، وقبل المصاريف</Muted>
        </>
      )}
    </Screen>
  );
}

// ───────────────────────── الأصناف الراكدة
export function SlowItems({ close, openOffers }) {
  const { shop, cur } = useShop();
  const [days, setDays] = useState(30);
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    setRows(null);
    supabase.rpc('slow_items', { p_shop: shop.id, p_days: days }).then(({ data, error }) => { if (error) setErr(niceError(error)); setRows(data || []); });
  }, [days, shop.id]);
  const stuck = (rows || []).reduce((a, r) => a + Number(r.value), 0);
  return (
    <Screen bg={C.page}>
      <Head title="الأصناف الراكدة" sub="بضاعة قاعدة على الرف وما حدا بشتريها" close={close} />
      <Pills items={[[30, 'شهر بدون بيع'], [60, 'شهرين'], [90, '3 شهور']]} value={days} onChange={setDays} />
      <Notice text={err} />
      {!rows ? <ActivityIndicator color={C.accent} /> : (
        <>
          <Box style={{ backgroundColor: '#FFF7ED', borderColor: '#FED7AA' }}>
            <Muted style={{ color: '#9A3412' }}>مصاري قاعدة بالبضاعة الراكدة</Muted>
            <T weight="bold" style={{ fontSize: 24, color: '#B45309' }}>{money(stuck, cur)}</T>
            <Muted style={{ color: '#9A3412' }}>{rows.length === 0 ? 'ولا صنف راكد' : <>{count(rows.length, 'صنف واحد', 'صنفين', 'أصناف', 'صنف')} · فكّر تعمل عليهم عرض أو ما تطلب منهم تاني</>}</Muted>
          </Box>
          <Box style={{ gap: 0 }}>
            {rows.length === 0 ? <Muted style={{ paddingVertical: 6 }}>ما في بضاعة راكدة بهالمدة</Muted> : rows.map((r) => (
              <View key={r.product_id} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: '#EEF1F6', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <T weight="medium" style={{ fontSize: 14 }}>{r.name}</T>
                  <Muted>{r.last_sold ? `آخر بيعة ${dshort(r.last_sold)}` : 'ما انباع ولا مرة'} · ضايل {fmtQty(r, r.qty)}</Muted>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <T weight="bold" style={{ color: '#B45309' }}>{money(r.value, cur)}</T>
                  <Muted>{r.days} يوم</Muted>
                </View>
              </View>
            ))}
          </Box>
          {rows.length && openOffers ? <Button title="اعمل عرض عليهم" kind="secondary" onPress={openOffers} /> : null}
        </>
      )}
    </Screen>
  );
}

// ───────────────────────── نقاط الزباين
export function Loyalty({ close }) {
  const { shop, cur, refresh, can } = useShop();
  const [on, setOn] = useState(!!shop.loyalty_on);
  const [every, setEvery] = useState(String(Number(shop.loyalty_every || 10)));
  const [value, setValue] = useState(String(Number(shop.loyalty_value || 0.1)));
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(['', '']);
  const [list, setList] = useState(null);
  const [q, setQ] = useState('');
  const [pick, setPick] = useState(null);
  const [pts, setPts] = useState('');
  const load = useCallback(() => {
    supabase.from('customers').select('id, name, phone, points').eq('shop_id', shop.id).gt('points', 0).order('points', { ascending: false }).limit(200).then(({ data }) => setList(data || []));
  }, [shop.id]);
  useEffect(() => { load(); }, [load]);
  async function save() {
    setMsg(['', '']); setSaving(true);
    const { error } = await supabase.rpc('set_loyalty', { p_shop: shop.id, p_on: on, p_every: num(every), p_value: num(value) });
    setSaving(false);
    if (error) return setMsg(['error', niceError(error)]);
    setMsg(['ok', on ? 'النقاط شغّالة ✓' : 'وقّفت النقاط']); refresh();
  }
  async function redeem() {
    setMsg(['', '']);
    const { data, error } = await supabase.rpc('redeem_points', { p_shop: shop.id, p_customer: pick.id, p_points: num(pts) });
    if (error) return setMsg(['error', niceError(error)]);
    setMsg(['ok', `استبدلت ${num(pts)} نقطة لـ${pick.name} · اعطيه هدية أو خصم بقيمة ${money(data, cur)}`]);
    setPick(null); setPts(''); load();
  }
  const ex = num(every) > 0 ? Math.floor(100 / num(every)) : 0;
  const shown = (list || []).filter((c) => !q.trim() || has(c.name, q.trim()) || has(c.phone, q.trim()));
  return (
    <Screen bg={C.page}>
      <Head title="نقاط الزباين" close={close} />
      <Box>
        <Pressable onPress={() => setOn(!on)} accessibilityRole="switch" accessibilityState={{ checked: on }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <T weight="semibold" style={{ fontSize: 15 }}>شغّل نقاط الزباين</T>
            <Muted>كل ما يشتري زبون مسجّل بياخد نقاط، وبعدين بيستبدلها بخصم</Muted>
          </View>
          <View style={{ width: 50, height: 30, borderRadius: 99, backgroundColor: on ? C.green : '#CBD5E1', padding: 3, alignItems: on ? 'flex-start' : 'flex-end' }}>
            <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: '#fff' }} />
          </View>
        </Pressable>
        {on ? (
          <>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}><Field label="كل كم بياخد نقطة؟" value={every} onChangeText={setEvery} ltr keyboardType="decimal-pad" /></View>
              <View style={{ flex: 1 }}><Field label="النقطة بتسوى كم؟" value={value} onChangeText={setValue} ltr keyboardType="decimal-pad" /></View>
            </View>
            <View style={{ backgroundColor: C.accentSoft, borderRadius: 12, padding: 12 }}>
              <T style={{ fontSize: 13, color: C.accent }}>مثال: زبون اشترى بـ{money(100, cur)} بياخد {ex} نقطة = خصم {money(ex * num(value), cur)} بعدين</T>
            </View>
          </>
        ) : null}
        <Button title="احفظ" onPress={save} loading={saving} />
      </Box>
      <Notice kind={msg[0] || 'error'} text={msg[1]} />
      {pick ? (
        <Box>
          <T weight="semibold" style={{ fontSize: 15 }}>استبدال نقاط {pick.name}</T>
          <Muted>عنده {Number(pick.points)} نقطة = {money(Number(pick.points) * Number(shop.loyalty_value || 0), cur)}</Muted>
          <Field label="كم نقطة بدّه يستبدل؟" value={pts} onChangeText={setPts} ltr keyboardType="decimal-pad" />
          {num(pts) > 0 ? <T weight="semibold" style={{ color: C.green }}>بتعطيه خصم {money(num(pts) * Number(shop.loyalty_value || 0), cur)}</T> : null}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}><Button title="استبدل" onPress={redeem} disabled={!(num(pts) > 0)} /></View>
            <View style={{ width: 100 }}><Button title="إلغي" kind="secondary" onPress={() => setPick(null)} /></View>
          </View>
        </Box>
      ) : null}
      <Box style={{ gap: 0 }}>
        <T weight="semibold" style={{ fontSize: 16, marginBottom: 8 }}>الزباين اللي معهم نقاط</T>
        {list && list.length > 6 ? (
          <TextInput value={q} onChangeText={setQ} placeholder="دوّر على زبون" placeholderTextColor="#94A3B8" accessibilityLabel="دوّر على زبون"
            style={{ height: 46, borderRadius: 12, borderWidth: 1, borderColor: C.line, paddingHorizontal: 12, fontFamily: F.regular, fontSize: 14, color: C.ink, textAlign: 'right', outlineStyle: 'none', marginBottom: 6 }} />
        ) : null}
        {!list ? <ActivityIndicator color={C.accent} /> : shown.length === 0 ? <Muted style={{ paddingVertical: 6 }}>{shop.loyalty_on ? 'ما في زبون معه نقاط هلأ. لما تبيع، علّم «نقاط الزبون» بشاشة الدفع.' : 'شغّل النقاط عشان الزباين يبلشوا يجمّعوا'}</Muted> : shown.map((c) => (
          <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#EEF1F6' }}>
            <View style={{ flex: 1 }}>
              <T weight="medium" style={{ fontSize: 14 }}>{c.name}</T>
              <Muted>{count(Number(c.points), 'نقطة وحدة', 'نقطتين', 'نقاط', 'نقطة')} · بتسوى {money(Number(c.points) * Number(shop.loyalty_value || 0), cur)}</Muted>
            </View>
            {can('discount') ? (
              <Pressable onPress={() => { setPick(c); setPts(String(Number(c.points))); }} accessibilityRole="button" accessibilityLabel={`استبدل نقاط ${c.name}`}
                style={{ height: 38, paddingHorizontal: 14, borderRadius: 11, backgroundColor: '#FFF8DB', justifyContent: 'center' }}>
                <T weight="semibold" style={{ fontSize: 13, color: '#A16207' }}>استبدل</T>
              </Pressable>
            ) : null}
          </View>
        ))}
      </Box>
    </Screen>
  );
}

// ───────────────────────── سجل العمليات
const KINDS = [['all', 'الكل'], ['void', 'إلغاء'], ['discount', 'خصم'], ['free_price', 'سعر حر'], ['price', 'أسعار'], ['debt', 'ديون'], ['close', 'الدرج'], ['stock', 'بضاعة']];
const STOCK_KINDS = ['count', 'damage', 'supplier_return', 'product'];
const KCOLOR = { void: C.red, discount: '#B45309', free_price: '#B45309', price: '#7C3AED', close: C.accent, damage: C.red, count: C.accent, supplier_return: '#475569', expense: '#B45309', loyalty: '#A16207', debt: C.green, return: C.red };
export function Activity({ close }) {
  const { shop, cur } = useShop();
  const [kind, setKind] = useState('all');
  const [rows, setRows] = useState(null);
  useEffect(() => {
    setRows(null);
    let qb = supabase.from('activity_log').select('*').eq('shop_id', shop.id).order('created_at', { ascending: false }).limit(150);
    if (kind === 'stock') qb = qb.in('kind', STOCK_KINDS); else if (kind !== 'all') qb = qb.eq('kind', kind);
    qb.then(({ data }) => setRows(data || []));
  }, [kind, shop.id]);
  const groups = [];
  for (const r of rows || []) {
    const d = new Date(r.created_at).toLocaleDateString('ar-JO-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' });
    if (!groups.length || groups[groups.length - 1][0] !== d) groups.push([d, []]);
    groups[groups.length - 1][1].push(r);
  }
  return (
    <Screen bg={C.page}>
      <Head title="سجل العمليات" sub="الإلغاءات والخصومات والأسعار والديون والدرج والمرتجعات" close={close} />
      <Pills items={KINDS} value={kind} onChange={setKind} />
      {!rows ? <ActivityIndicator color={C.accent} /> : rows.length === 0 ? <Box><Empty art="book" text="ما في عمليات هون لسا" /></Box> : groups.map(([d, list]) => (
        <View key={d} style={{ gap: 8 }}>
          <T weight="semibold" style={{ fontSize: 13, color: C.muted }}>{d}</T>
          <Box style={{ gap: 0, paddingVertical: 4 }}>
            {list.map((r) => (
              <View key={r.id} style={{ flexDirection: 'row', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#EEF1F6', alignItems: 'center' }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: KCOLOR[r.kind] || C.muted }} />
                <View style={{ flex: 1 }}>
                  <T style={{ fontSize: 14 }}>{String(r.text || '').replace(/^(مصروف: )(\w+)/, (m, a, k) => a + (EXP[k] ? EXP[k][0] : k))}</T>
                  <Muted>{r.who || '—'} · {new Date(r.created_at).toLocaleTimeString('ar-JO-u-nu-latn', { hour: 'numeric', minute: '2-digit' })}</Muted>
                </View>
                {r.amount != null ? <T weight="semibold" style={{ fontSize: 13 }}>{money(Math.abs(Number(r.amount)), cur)}</T> : null}
              </View>
            ))}
          </Box>
        </View>
      ))}
    </Screen>
  );
}

// ───────────────────────── تصدير ونسخة
const xesc = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function sheet(name, head, rows) {
  const cell = (v) => (typeof v === 'number' && isFinite(v) ? `<Cell><Data ss:Type="Number">${v}</Data></Cell>` : `<Cell><Data ss:Type="String">${xesc(v)}</Data></Cell>`);
  return `<Worksheet ss:Name="${xesc(name)}"><Table><Row>${head.map((h) => `<Cell ss:StyleID="h"><Data ss:Type="String">${xesc(h)}</Data></Cell>`).join('')}</Row>${rows.map((r) => `<Row>${r.map(cell).join('')}</Row>`).join('')}</Table><WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel"><DisplayRightToLeft/></WorksheetOptions></Worksheet>`;
}
function download(name, text, type) {
  if (Platform.OS !== 'web') return;
  const blob = new Blob(['\ufeff' + text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
export function Export({ close }) {
  const { shop, products, categories } = useShop();
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState(['', '']);
  const [months, setMonths] = useState(3);
  async function fetchAll() {
    const from = ago(months * 30).toISOString();
    const [sales, custs, sups, exps] = await Promise.all([
      supabase.from('sales').select('invoice_no, created_at, subtotal, discount, total, credit_used, method, voided_at, sale_items(name, qty, price, cost)').eq('shop_id', shop.id).gte('created_at', from).order('created_at').limit(5000),
      supabase.from('customer_balances').select('*').eq('shop_id', shop.id),
      supabase.from('supplier_balances').select('*').eq('shop_id', shop.id),
      supabase.from('expenses').select('*').eq('shop_id', shop.id).gte('created_at', from).order('created_at'),
    ]);
    const e = [sales, custs, sups, exps].find((x) => x.error);
    if (e) throw e.error;
    return { sales: sales.data || [], custs: custs.data || [], sups: sups.data || [], exps: exps.data || [] };
  }
  const day = (x) => new Date(x).toLocaleString('en-GB', { timeZone: 'Asia/Gaza' });
  async function excel() {
    setMsg(['', '']); setBusy('x');
    try {
      const d = await fetchAll();
      const cat = Object.fromEntries(categories.map((c) => [c.id, c.name]));
      // اللي إله ألوان ومقاسات بيطلع كل واحد بسطر
      const rows = products.flatMap((p) => (p.has_variants && (p.variants || []).length ? p.variants.map((v) => ({ ...p, name: `${p.name} - ${v.name}`, barcode: v.barcode, qty: v.qty, sell_price: v.price != null ? v.price : p.sell_price })) : [p]));
      const M = { cash: 'كاش', transfer: 'تحويل', debt: 'دين' };
      const xml = `<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Styles><Style ss:ID="h"><Font ss:Bold="1"/><Interior ss:Color="#ECECF8" ss:Pattern="Solid"/></Style></Styles>`
        + sheet('البضاعة', ['الصنف', 'القسم', 'الباركود', 'الكمية', 'سعر الشراء', 'سعر البيع', 'قيمة البضاعة'], rows.map((p) => [p.name, cat[p.category_id] || '', p.barcode || '', Number(p.qty), Number(p.buy_price), Number(p.sell_price), Math.round(Number(p.qty) * Number(p.buy_price) * 100) / 100]))
        + sheet('الفواتير', ['رقم', 'التاريخ', 'قبل الخصم', 'الخصم', 'المجموع', 'الدفع', 'ملغية؟'], d.sales.map((s) => [Number(s.invoice_no), day(s.created_at), Number(s.subtotal), Number(s.discount), Number(s.total), Number(s.credit_used) > 0 && Number(s.credit_used) >= Number(s.total) ? 'من الرصيد' : M[s.method] || s.method, s.voided_at ? 'آه' : '']))
        + sheet('تفاصيل البيع', ['رقم الفاتورة', 'الصنف', 'الكمية', 'السعر', 'التكلفة', 'الربح'], d.sales.filter((s) => !s.voided_at).flatMap((s) => (s.sale_items || []).map((i) => [Number(s.invoice_no), i.name, Number(i.qty), Number(i.price), Number(i.cost || 0), Math.round(Number(i.qty) * (Number(i.price) - Number(i.cost || 0)) * 100) / 100])))
        + sheet('ديون الزباين', ['الزبون', 'الجوال', 'عليه'], d.custs.map((c) => [c.name, c.phone || '', Number(c.balance)]))
        + sheet('الموردين', ['المورد', 'الجوال', 'إله عليك'], d.sups.map((c) => [c.name, c.phone || '', Number(c.balance)]))
        + sheet('المصاريف', ['التاريخ', 'النوع', 'المبلغ', 'ملاحظة'], d.exps.map((x) => [x.spent_on || day(x.created_at), x.kind, Number(x.amount), x.note || '']))
        + '</Workbook>';
      download(`معلم-${shop.name}-${iso(new Date())}.xls`, xml, 'application/vnd.ms-excel');
      setMsg(['ok', 'نزل ملف الإكسل ✓ تلاقيه بالتنزيلات']);
    } catch (e) { setMsg(['error', niceError(e)]); }
    setBusy('');
  }
  async function backup() {
    setMsg(['', '']); setBusy('b');
    try {
      const d = await fetchAll();
      const json = JSON.stringify({ app: 'daftari', at: new Date().toISOString(), shop: { name: shop.name, currency: shop.currency }, categories, products, ...d }, null, 1);
      download(`نسخة-معلم-${iso(new Date())}.json`, json, 'application/json');
      setMsg(['ok', 'نزلت النسخة ✓ احفظها بمكان آمن']);
    } catch (e) { setMsg(['error', niceError(e)]); }
    setBusy('');
  }
  return (
    <Screen bg={C.page}>
      <Head title="تصدير ونسخة" close={close} />
      <Box>
        <T weight="semibold" style={{ fontSize: 15 }}>كم شهر بدك من المبيعات والمصاريف؟</T>
        <Pills items={[[1, 'شهر'], [3, '3 شهور'], [12, 'سنة']]} value={months} onChange={setMonths} />
      </Box>
      <Box>
        <T weight="semibold" style={{ fontSize: 16 }}>ملف إكسل</T>
        <Muted style={{ fontSize: 13 }}>البضاعة، الفواتير، تفاصيل البيع والربح، ديون الزباين، الموردين، والمصاريف. كل وحدة بصفحة لحالها.</Muted>
        <Button title="نزّل ملف إكسل" onPress={excel} loading={busy === 'x'} disabled={!!busy} />
      </Box>
      <Box>
        <T weight="semibold" style={{ fontSize: 16 }}>نسخة احتياطية</T>
        <Muted style={{ fontSize: 13 }}>ملف فيه كل بياناتك، احتفظ فيه عندك للأمان.</Muted>
        <Button title="نزّل نسخة" kind="secondary" onPress={backup} loading={busy === 'b'} disabled={!!busy} />
      </Box>
      <Notice kind={msg[0] || 'error'} text={msg[1]} />
    </Screen>
  );
}
