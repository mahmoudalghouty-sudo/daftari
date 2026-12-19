import React, { useMemo, useState } from 'react';
import { View, Pressable, TextInput, Platform } from 'react-native';
import { C, F, T, Screen, Button, Notice, Svg, Path } from '../ui';
import { supabase, niceError } from '../supabase';
import { useShop, money, num, count } from '../store';
import { SearchBox, Chips, Card, Toggle } from './Inventory';
import { CustomerPicker, bumpCustomer } from './Debts';
import { sendSale, isOnline } from '../offline';
import { shareReceipt, printReceipt } from '../receipt';
import { BarcodeScanner, ScanButton } from '../Scanner';

export function Cashier({ goInventory }) {
  const { shop, products, categories, accounts, can, cur, refresh } = useShop();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');
  const [cart, setCart] = useState({}); // id -> qty
  const [discount, setDiscount] = useState('');
  const [showDiscount, setShowDiscount] = useState(false);
  const [paying, setPaying] = useState(false);
  const [done, setDone] = useState(null);
  const [scan, setScan] = useState(false);

  const byId = useMemo(() => Object.fromEntries(products.map((p) => [p.id, p])), [products]);
  const shown = useMemo(() => {
    const s = q.trim();
    return products.filter((p) => (cat === 'all' || p.category_id === cat) && (!s || p.name.includes(s) || (p.barcode || '') === s));
  }, [products, q, cat]);
  const lines = Object.entries(cart).filter(([id, n]) => (n > 0 || n === 0) && byId[id] && id in cart).map(([id, n]) => ({ p: byId[id], n }));
  const subtotal = lines.reduce((a, l) => a + l.n * Number(l.p.sell_price), 0);
  const disc = Math.min(num(discount), subtotal);
  const total = subtotal - disc;
  const pieces = lines.reduce((a, l) => a + l.n, 0);

  const add = (id, d = 1) => setCart((c) => { const v = Math.max(0, (c[id] || 0) + d); const n = { ...c }; if (v === 0) delete n[id]; else n[id] = v; return n; });

  // ماسح الباركود (أو كتابة الرقم كامل): إذا لقينا صنف بنفس الباركود بنضيفه فوراً
  function onSearch(v) {
    const hit = v.trim() && products.find((p) => p.barcode && p.barcode === v.trim());
    if (hit) { add(hit.id); setQ(''); } else setQ(v);
  }

  // الكاميرا: كل باركود بنلاقيه بينضاف للفاتورة، والكاشير بيكمّل مسح
  function onScan(code) {
    const hit = products.find((p) => p.barcode && p.barcode === code);
    if (!hit) return { ok: false, text: `ما في صنف بهاد الباركود (${code})` };
    add(hit.id);
    return { ok: true, text: `✓ ${hit.name} · ${money(hit.sell_price, cur)}` };
  }

  function reset() { setCart({}); setDiscount(''); setShowDiscount(false); setPaying(false); setDone(null); }

  if (done) return <Done sale={done} onNew={reset} />;
  if (paying) {
    return <Payment total={total} lines={lines} disc={disc} close={() => setPaying(false)}
      onPaid={async (sale) => { if (!sale.offline) refresh(); setDone(sale); }} />;
  }

  return (
    <Screen bg={C.page}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ gap: 2 }}>
          <T weight="semibold" style={{ fontSize: 22 }} accessibilityRole="header">الكاشير</T>
          <T style={{ fontSize: 13, color: C.muted }}>فاتورة جديدة · رقم {shop.next_invoice}</T>
        </View>
        {pieces ? (
          <Pressable onPress={reset} style={{ height: 44, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: C.lineSoft, backgroundColor: '#fff', justifyContent: 'center' }}>
            <T style={{ fontSize: 13 }}>من جديد</T>
          </Pressable>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <View style={{ flex: 1 }}><SearchBox value={q} onChangeText={onSearch} placeholder="دوّر على صنف أو امسح الباركود…" /></View>
        <ScanButton onPress={() => setScan(true)} label="امسح الباركود بالكاميرا" />
      </View>
      {scan ? <BarcodeScanner continuous title="امسح الأصناف" onCode={onScan} onClose={() => setScan(false)} /> : null}
      {categories.length ? <Chips value={cat} onChange={setCat} items={[['all', 'الكل'], ...categories.map((c) => [c.id, c.name])]} /> : null}

      {products.length === 0 ? (
        <Card>
          <T style={{ textAlign: 'center', color: C.muted, lineHeight: 24 }}>لسا ما في بضاعة. ضيف أصنافك أول من «البضاعة».</T>
          <Button title="روح للبضاعة" kind="ghost" onPress={goInventory} />
        </Card>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {shown.map((p) => {
            const n = cart[p.id] || 0;
            const out = Number(p.qty) <= 0;
            return (
              <Pressable key={p.id} onPress={() => add(p.id)} accessibilityRole="button" accessibilityLabel={`${p.name} ${money(p.sell_price, cur)}`}
                style={{ width: '31%', flexGrow: 1, maxWidth: '33%', backgroundColor: '#fff', borderRadius: 16, padding: 10, gap: 6, borderWidth: n ? 2 : 1, borderColor: n ? C.blue : C.lineSoft, opacity: out ? 0.55 : 1 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: C.blueSoft, alignItems: 'center', justifyContent: 'center' }}>
                    <T weight="semibold" style={{ color: C.blue }}>{p.name.slice(0, 1)}</T>
                  </View>
                  {n ? <View style={{ minWidth: 24, height: 24, borderRadius: 12, backgroundColor: C.blue, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}><T weight="semibold" style={{ color: '#fff', fontSize: 12 }}>{n}</T></View> : null}
                </View>
                <T weight="medium" style={{ fontSize: 13 }} numberOfLines={2}>{p.name}</T>
                <T weight="semibold" style={{ fontSize: 14, color: C.blue }}>{money(p.sell_price, cur)}</T>
                {out ? <T style={{ fontSize: 11, color: C.red }}>خلص</T> : null}
              </Pressable>
            );
          })}
        </View>
      )}

      {lines.length ? (
        <View style={{ backgroundColor: '#fff', borderRadius: 24, padding: 18, gap: 10 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <T weight="semibold" style={{ fontSize: 16 }}>الفاتورة</T>
            <T style={{ fontSize: 13, color: C.muted }}>{count(lines.length, 'صنف واحد', 'صنفين', 'أصناف', 'صنف')} · {count(pieces, 'قطعة وحدة', 'قطعتين', 'قطع', 'قطعة')}</T>
          </View>
          {lines.map(({ p, n }) => (
            <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <T weight="medium" style={{ fontSize: 14 }}>{p.name}</T>
                <T style={{ fontSize: 12, color: C.muted }}>{money(p.sell_price, cur)} للقطعة</T>
                {n > Number(p.qty) ? <T style={{ fontSize: 11, color: '#B45309' }}>{Number(p.qty) > 0 ? `الموجود ${Number(p.qty)} بس، تأكد من البضاعة` : 'مسجّل إنه خالص، تأكد من البضاعة'}</T> : null}
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: C.page, borderRadius: 12, padding: 3 }}>
                <Pressable onPress={() => add(p.id, 1)} accessibilityLabel="زيد واحد" style={qb}><T weight="semibold" style={{ fontSize: 18, color: C.blue }}>+</T></Pressable>
                <TextInput value={String(n)} keyboardType="decimal-pad" selectTextOnFocus accessibilityLabel={`كمية ${p.name}`} onChangeText={(t) => setCart((c) => ({ ...c, [p.id]: Math.max(0, num(t)) }))} style={{ width: 44, height: 32, textAlign: 'center', fontFamily: F.semibold, fontSize: 15, color: C.ink, outlineStyle: 'none' }} />
                <Pressable onPress={() => add(p.id, -1)} accessibilityLabel="نقّص واحد" style={qb}><T weight="semibold" style={{ fontSize: 18, color: C.muted }}>−</T></Pressable>
              </View>
              <T weight="semibold" style={{ width: 70, textAlign: 'left' }}>{money(n * Number(p.sell_price), cur)}</T>
            </View>
          ))}
          <View style={{ borderTopWidth: 1, borderStyle: 'dashed', borderTopColor: C.line, paddingTop: 10, gap: 6 }}>
            <Row label="المجموع" value={money(subtotal, cur)} />
            {can('discount') ? (
              showDiscount ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <T style={{ fontSize: 13, color: C.muted }}>خصم</T>
                  <TextInput value={discount} onChangeText={setDiscount} keyboardType="decimal-pad" placeholder="0" autoFocus accessibilityLabel="الخصم"
                    style={{ width: 90, height: 36, borderRadius: 10, borderWidth: 1, borderColor: C.line, textAlign: 'center', fontFamily: F.medium, color: C.ink, outlineStyle: 'none' }} />
                </View>
              ) : (
                <Pressable onPress={() => setShowDiscount(true)}><T weight="medium" style={{ fontSize: 13, color: C.blue, textAlign: 'left' }}>+ أضف خصم</T></Pressable>
              )
            ) : null}
          </View>
          <Pressable onPress={() => pieces > 0 && setPaying(true)} accessibilityRole="button"
            style={{ height: 56, borderRadius: 18, backgroundColor: C.blue, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, marginTop: 4 }}>
            <T weight="semibold" style={{ fontSize: 17, color: '#fff' }}>ادفع</T>
            <T weight="bold" style={{ fontSize: 19, color: '#fff' }}>{money(total, cur)}</T>
          </Pressable>
        </View>
      ) : null}
    </Screen>
  );
}

const qb = { width: 32, height: 32, borderRadius: 10, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' };
const Row = ({ label, value }) => (
  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
    <T style={{ fontSize: 13, color: C.muted }}>{label}</T><T style={{ fontSize: 13, color: C.muted }}>{value}</T>
  </View>
);

function Payment({ total, lines, disc, close, onPaid }) {
  const { shop, accounts, cur, can, takeStock } = useShop();
  const [method, setMethod] = useState('transfer');
  const [cust, setCust] = useState(null);
  const [account, setAccount] = useState(accounts[0] ? accounts[0].id : null);
  const [arrived, setArrived] = useState(true);
  const [given, setGiven] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const change = num(given) - total;

  async function confirm() {
    setErr('');
    if (method === 'cash' && given && change < 0) return setErr('المبلغ اللي دفعه الزبون أقل من المطلوب');
    if (method === 'debt' && !cust) return setErr('اختار الزبون اللي رح ينسجل عليه الدين');
    setBusy(true);
    const items = lines.filter((l) => l.n > 0).map((l) => ({ product_id: l.p.id, qty: l.n }));
    const res = await sendSale({
      p_shop: shop.id,
      p_items: items,
      p_method: method,
      p_discount: disc,
      p_account: method === 'transfer' ? account : null,
      p_transfer_status: arrived ? 'confirmed' : 'pending',
      p_receipt_url: null,
      p_cash_given: method === 'cash' && given ? num(given) : null,
      p_customer: method === 'debt' ? cust.customer_id : null,
    }, { total, label: `بيعة ${money(total, cur)}` });
    setBusy(false);
    if (res.error) return setErr(niceError(res.error));
    const extra = { change: method === 'cash' && given ? change : null, customerName: method === 'debt' ? cust.name : null, customerPhone: method === 'debt' ? cust.phone : null,
      items: lines.filter((l) => l.n > 0).map((l) => ({ name: l.p.name, qty: l.n, price: l.p.sell_price })), discount: disc };
    if (res.offline) {
      takeStock(items);
      if (method === 'debt') await bumpCustomer(shop.id, cust, total, false);
      return onPaid({ offline: true, total, method, transfer_status: arrived ? 'confirmed' : 'pending', ...extra });
    }
    let sale = null;
    try { ({ data: sale } = await supabase.from('sales').select('*').eq('id', res.id).single()); } catch (e) {}
    onPaid({ ...(sale || { total, method }), ...extra });
  }

  const tab = (id, label) => {
    const on = id === method;
    return (
      <Pressable key={id} onPress={() => setMethod(id)} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: on }}
        style={{ flex: 1, height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? '#fff' : 'transparent' }}>
        <T weight={on ? 'semibold' : 'regular'} style={{ fontSize: 14, color: on ? C.blue : C.muted }}>{label}</T>
      </Pressable>
    );
  };

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <T weight="semibold" style={{ fontSize: 20 }} accessibilityRole="header">الدفع</T>
        <Pressable onPress={close} accessibilityLabel="سكّر" style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: C.page, alignItems: 'center', justifyContent: 'center' }}>
          <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={C.ink} strokeWidth={2} strokeLinecap="round"><Path d="M6 6l12 12M18 6L6 18" /></Svg>
        </Pressable>
      </View>
      <View style={{ backgroundColor: C.page, borderRadius: 18, padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <T style={{ fontSize: 14, color: C.muted }}>{isOnline() ? `المطلوب · فاتورة ${shop.next_invoice}` : 'المطلوب · بدون نت'}</T>
        <T weight="bold" style={{ fontSize: 28 }}>{money(total, cur)}</T>
      </View>
      <View style={{ flexDirection: 'row', gap: 4, backgroundColor: C.page, borderRadius: 16, padding: 4 }}>
        {tab('transfer', 'تحويل')}{tab('cash', 'كاش')}{can('debt') ? tab('debt', 'دين') : null}
      </View>

      {method === 'debt' ? (
        <View style={{ gap: 10 }}>
          <T weight="semibold" style={{ fontSize: 14 }}>على حساب مين؟</T>
          <CustomerPicker value={cust} onChange={setCust} />
        </View>
      ) : method === 'transfer' ? (
        <View style={{ gap: 12 }}>
          {accounts.length ? (
            <>
              <T weight="semibold" style={{ fontSize: 14 }}>وصل على أي حساب؟</T>
              {accounts.map((a) => (
                <Pressable key={a.id} onPress={() => setAccount(a.id)}
                  style={{ borderRadius: 16, padding: 14, borderWidth: account === a.id ? 2 : 1, borderColor: account === a.id ? C.blue : C.lineSoft, backgroundColor: account === a.id ? C.blueTint : '#fff' }}>
                  <T weight="medium" style={{ fontSize: 14 }}>{a.label}</T>
                  {a.number ? <T style={{ fontSize: 12, color: C.muted }}>{a.number}</T> : null}
                </Pressable>
              ))}
            </>
          ) : <Notice kind="info" text="ما ضفت حسابات بنك أو محفظة لسا. بتقدر تضيفهم بعدين من الإعدادات." />}
          <T weight="semibold" style={{ fontSize: 14 }}>المبلغ وصل؟</T>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Choice on={arrived} onPress={() => setArrived(true)} label="آه، وصل" color={C.green} soft={C.greenSoft} />
            <Choice on={!arrived} onPress={() => setArrived(false)} label="بانتظار التأكيد" color="#B45309" soft="#FFF7ED" />
          </View>
        </View>
      ) : (
        <View style={{ gap: 12 }}>
          <T weight="semibold" style={{ fontSize: 14 }}>الزبون دفع قديش؟</T>
          <TextInput value={given} onChangeText={setGiven} keyboardType="decimal-pad" placeholder={String(total)} accessibilityLabel="المبلغ اللي دفعه الزبون"
            style={{ height: 56, borderRadius: 16, borderWidth: 2, borderColor: C.blue, paddingHorizontal: 16, fontFamily: F.semibold, fontSize: 22, color: C.ink, textAlign: 'center', outlineStyle: 'none' }} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {[['مظبوط', total], ['50', 50], ['100', 100], ['200', 200]].map(([l, v]) => (
              <Pressable key={l} onPress={() => setGiven(String(v))} style={{ flex: 1, height: 44, borderRadius: 12, borderWidth: 1, borderColor: C.lineSoft, alignItems: 'center', justifyContent: 'center' }}>
                <T style={{ fontSize: 14 }}>{l}</T>
              </Pressable>
            ))}
          </View>
          {given ? (
            <View style={{ backgroundColor: change >= 0 ? C.greenSoft : C.redSoft, borderRadius: 16, padding: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <T style={{ fontSize: 14, color: change >= 0 ? '#166534' : C.red }}>{change >= 0 ? 'الباقي للزبون' : 'ناقص'}</T>
              <T weight="bold" style={{ fontSize: 24, color: change >= 0 ? C.green : C.red }}>{money(Math.abs(change), cur)}</T>
            </View>
          ) : null}
        </View>
      )}
      <Notice text={err} />
      <View style={{ marginTop: 'auto' }}><Button title="تأكيد البيع" onPress={confirm} loading={busy} /></View>
    </Screen>
  );
}

function Choice({ on, onPress, label, color, soft }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: on }} style={{ flex: 1, height: 46, borderRadius: 14, borderWidth: on ? 2 : 1, borderColor: on ? color : C.lineSoft, backgroundColor: on ? soft : '#fff', alignItems: 'center', justifyContent: 'center' }}>
      <T weight="medium" style={{ fontSize: 14, color }}>{label}</T>
    </Pressable>
  );
}

function Done({ sale, onNew }) {
  const { cur, shop } = useShop();
  const items = sale.items || [];
  const rs = { ...sale, discount: sale.discount != null ? sale.discount : 0, cash_given: sale.change != null ? Number(sale.total) + Number(sale.change) : sale.cash_given };
  return (
    <Screen>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 }}>
        <View style={{ width: 96, height: 96, borderRadius: 48, backgroundColor: C.greenSoft, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: C.green, alignItems: 'center', justifyContent: 'center' }}>
            <Svg width={34} height={34} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"><Path d="M5 12l5 5L20 7" /></Svg>
          </View>
        </View>
        <T weight="bold" style={{ fontSize: 24, textAlign: 'center' }}>انباعت!</T>
        <T style={{ fontSize: 15, color: C.muted, textAlign: 'center' }}>{sale.offline ? money(sale.total, cur) : `فاتورة رقم ${sale.invoice_no || ''} · ${money(sale.total, cur)}`}</T>
        {sale.offline ? <T style={{ fontSize: 13, color: '#B45309', backgroundColor: '#FFF7ED', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12, overflow: 'hidden', textAlign: 'center' }}>انحفظت على الجهاز (ما في نت). رح تنبعت لحالها لما يرجع النت وتاخد رقم فاتورة.</T> : null}
        {sale.change != null ? <T weight="semibold" style={{ fontSize: 18, color: C.green, textAlign: 'center' }}>الباقي للزبون: {money(sale.change, cur)}</T> : null}
        {sale.customerName ? <T style={{ fontSize: 14, color: C.red, textAlign: 'center' }}>انسجل دين على {sale.customerName}</T> : null}
        {sale.method === 'transfer' && sale.transfer_status === 'pending' ? <T style={{ fontSize: 13, color: '#B45309', textAlign: 'center' }}>التحويل بانتظار التأكيد</T> : null}
      </View>
      {items.length ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}><Button title="ابعت الفاتورة واتساب" kind="secondary" onPress={() => shareReceipt(shop, rs, items, sale.customerPhone)} /></View>
          {Platform.OS === 'web' ? <View style={{ flex: 1 }}><Button title="اطبع" kind="secondary" onPress={() => printReceipt(shop, rs, items)} /></View> : null}
        </View>
      ) : null}
      <Button title="بيع جديد" onPress={onNew} />
    </Screen>
  );
}
