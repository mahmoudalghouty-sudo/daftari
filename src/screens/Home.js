import { ClothesHomeBits } from './ClothesTools';
import React, { useCallback, useEffect, useState } from 'react';
import { View, Pressable, Linking } from 'react-native';
import { Sky } from '../Sky';
import { Empty } from '../Empty';
import { C, T, Screen, Svg, Path, CountUp, Split } from '../ui';
import { supabase, ADMIN_WHATSAPP } from '../supabase';
import { useShop, money, stockState, fmtQty, expiringSoon, count, fit } from '../store';
import { cacheGet, cacheSet, useSync, isNetErr, markOffline, isOnline } from '../offline';
import { Logo } from '../Logo';
import { canSuppliers } from './Suppliers';
import { anim } from '../fx';

const I = ({ d, size = 22, color = C.accent }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round"><Path d={d} /></Svg>
);

// «أبو أحمد» بضل «أبو أحمد»، و«سامر علي» بصير «سامر»
function firstName(n) {
  const w = String(n || '').trim().split(/\s+/);
  return /^(أبو|ابو|أم|ام)$/.test(w[0]) && w[1] ? `${w[0]} ${w[1]}` : w[0];
}

// مرة وحدة للتجار القدام: إنه الاسم تغيّر وكل شي زي ما هو
const NAME_DAY = Date.parse('2026-12-29T21:54:00Z');
function NewName({ shop }) {
  const [show, setShow] = useState(false);
  useEffect(() => { if (shop.created_at && Date.parse(shop.created_at) < NAME_DAY) cacheGet('newname').then((x) => setShow(!x)); }, [shop.created_at]);
  if (!show) return null;
  return (
    <View style={{ backgroundColor: C.goldSoft, borderRadius: 18, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Logo size={44} />
      <View style={{ flex: 1, gap: 2 }}>
        <T weight="semibold" style={{ fontSize: 14 }}>دفتري صار اسمه «معلّم»</T>
        <T style={{ fontSize: 12, color: '#6B4A00' }}>نفس حسابك ونفس بياناتك، ما تغيّر عليك إشي.</T>
      </View>
      <Pressable onPress={() => { setShow(false); cacheSet('newname', 1); }} accessibilityRole="button" style={{ height: 38, paddingHorizontal: 14, borderRadius: 12, backgroundColor: C.brand, justifyContent: 'center' }}>
        <T weight="semibold" style={{ fontSize: 13, color: '#fff' }}>تمام</T>
      </Pressable>
    </View>
  );
}

const seen = {};
const last = {}; // آخر أرقام شافها: عشان لما يرجع للرئيسية الرقم يكمّل من مكانه، مش من الصفر
export function Home({ go, tick, onSignOut, openAdmin, openTool }) {
  const { shop, member, products, can, cur } = useShop();
  const who = `${shop.id}:${member ? member.id : ''}`;
  const kept = last[who] && last[who].day === new Date().toDateString() ? last[who] : null;
  const [sum, setSum] = useState(kept ? kept.sum : null);
  const [recent, setRecent] = useState(kept ? kept.recent : []);
  const [drawer, setDrawer] = useState(kept ? kept.drawer : null);
  const [debtSum, setDebtSum] = useState(kept ? kept.debtSum : null);
  const [heldN, setHeldN] = useState(0);
  const market = shop.shop_type === 'market';
  const clothes = shop.shop_type === 'clothes';

  const { queue } = useSync();
  const load = useCallback(async () => {
    const key = 'home:' + shop.id;
    const c = await cacheGet(key);
    if (c && c.day === new Date().toDateString()) { setSum((x) => x || c.sum); setRecent((x) => (x.length ? x : c.recent || [])); }
    if (!isOnline()) return;
    try {
      const [s, r] = await Promise.all([
        supabase.rpc('today_summary', { p_shop: shop.id }),
        supabase.from('sales').select('id, invoice_no, total, credit_used, method, transfer_status, created_at, voided_at').eq('shop_id', shop.id).order('created_at', { ascending: false }).order('invoice_no', { ascending: false }).limit(3),
      ]);
      if ((s.error && isNetErr(s.error)) || (r.error && isNetErr(r.error))) return markOffline();
      if (!s.error) setSum(s.data);
      if (!r.error) setRecent(r.data || []);
      if (!s.error && !r.error) cacheSet(key, { sum: s.data, recent: r.data || [], day: new Date().toDateString() });
      if (shop.shop_type === 'market') {
        const [d, cb, sb] = await Promise.all([
          supabase.rpc('drawer_status', { p_shop: shop.id }),
          supabase.from('customer_balances').select('balance').eq('shop_id', shop.id).gt('balance', 0),
          supabase.from('supplier_balances').select('balance').eq('shop_id', shop.id).gt('balance', 0),
        ]);
        if (!d.error) setDrawer(d.data);
        setDebtSum({
          cust: (cb.data || []).reduce((a, x) => a + Number(x.balance), 0), custN: (cb.data || []).length,
          sup: (sb.data || []).reduce((a, x) => a + Number(x.balance), 0), supN: (sb.data || []).length,
        });
      }
    } catch (e) { markOffline(); }
  }, [shop.id]);
  const pendingSales = queue.filter((j) => j.type === 'sale' && j.args.p_shop === shop.id);
  useEffect(() => { if (!queue.length) load(); }, [queue.length]);
  useEffect(() => { load(); }, [load, tick]);
  useEffect(() => { cacheGet(`held:${shop.id}`, []).then((h) => setHeldN((h || []).length)); }, [shop.id, tick]);
  const expiring = products.filter((p) => !p.has_variants && expiringSoon(p));
  const lowAll = products.filter((p) => stockState(p) !== 'ok');

  const lowItems = products.filter((p) => stockState(p) !== 'ok').slice(0, 3);
  useEffect(() => { if (sum) last[who] = { day: new Date().toDateString(), sum, recent, drawer, debtSum }; }, [who, sum, recent, drawer, debtSum]);
  const showMoney = can('reports');
  // لمعة على الكرت بس لما تكون في بيعة جديدة من آخر مرة شفت الرئيسية
  const [shine, setShine] = useState(0);
  const inv = sum ? Number(sum.invoices) || 0 : 0;
  useEffect(() => { if (inv > (seen[who] || 0)) setShine(inv); if (sum) seen[who] = inv; }, [inv, sum, who]);
  const now = new Date();
  const hour = now.getHours();

  return (
    <Screen bg={C.page}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ gap: 2, flex: 1 }}>
          <T style={{ fontSize: 13, color: C.muted }}>{shop.name}</T>
          <T weight="semibold" style={{ fontSize: 22 }}>{hour >= 4 && hour < 12 ? 'صباح الخير' : 'مساء الخير'}{member ? ` ${firstName(member.name)}` : ''}</T>
        </View>
        <Pressable onPress={() => go('home', 'settings')} accessibilityRole="button" accessibilityLabel="الإعدادات" style={{ width: 44, height: 44, borderRadius: 14, borderWidth: 1, borderColor: C.lineSoft, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
          <I d="M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" size={20} color={C.ink} />
        </Pressable>
      </View>

      <NewName shop={shop} />

      {openAdmin ? (
        <Pressable onPress={openAdmin} accessibilityRole="button" accessibilityLabel="لوحة التحكم" style={{ backgroundColor: C.ink, borderRadius: 18, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <I d="M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" color="#fff" />
          <View style={{ flex: 1, gap: 2 }}>
            <T weight="semibold" style={{ fontSize: 15, color: '#fff' }}>لوحة التحكم</T>
            <T style={{ fontSize: 12, color: '#B8C2D6' }}>الأكواد والتجار والدفعات · إلك إنت بس</T>
          </View>
          <T style={{ color: '#fff', fontSize: 18 }}>‹</T>
        </Pressable>
      ) : null}

      {shop.status === 'late' ? (
        <Pressable onPress={() => Linking.openURL(`https://wa.me/${ADMIN_WHATSAPP}?text=${encodeURIComponent(`مرحبا، أنا صاحب ${shop.name}، بدي أدفع حساب تطبيق معلّم.`)}`)} accessibilityRole="button"
          style={{ backgroundColor: '#FFF7ED', borderRadius: 18, padding: 14, gap: 4 }}>
          <T weight="semibold" style={{ fontSize: 14, color: '#9A3412' }}>عليك دفعة لتطبيق معلّم</T>
          <T style={{ fontSize: 12, color: '#9A3412' }}>ادفعها عشان ما يوقف الحساب. اكبس هون وتواصل معنا واتساب.</T>
        </Pressable>
      ) : null}

      <View style={{ backgroundColor: C.brand, borderRadius: 24, padding: 20, gap: 14, overflow: 'hidden' }}>
        <Sky />
        {shine ? <View key={shine} pointerEvents="none" style={[{ position: 'absolute', top: -20, bottom: -20, left: 0, width: 70, backgroundColor: 'rgba(255,255,255,0.16)' }, anim.sheen]} /> : null}
        <View style={{ gap: 4 }}>
          <T style={{ fontSize: 14, color: '#D9D9EC' }}>مبيعات اليوم</T>
          <CountUp weight="bold" style={{ fontSize: 34, color: '#fff' }} value={sum ? Number(sum.sales) : 0} format={(x) => money(x, cur)} />
          {pendingSales.length ? <T style={{ fontSize: 13, color: '#FDE68A' }}>+ {money(pendingSales.reduce((a, j) => a + Number(j.total || 0), 0), cur)} من {pendingSales.length === 1 ? 'بيعة' : `${pendingSales.length} بيعات`} محفوظة بدون نت</T> : null}
          <T style={{ fontSize: 13, color: '#D9D9EC' }}>تحويل {money(sum ? sum.transfer : 0, cur)} · كاش {money(sum ? sum.cash : 0, cur)}{sum && Number(sum.debt) > 0 ? ` · دين ${money(sum.debt, cur)}` : ''}{clothes && sum && Number(sum.credit) > 0 ? ` · عربون ورصيد ${money(sum.credit, cur)}` : ''}</T>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {showMoney ? <Mini tight={!!clothes && !!sum && Number(sum.deposits) > 0} label="ربح البيع" value={money(sum ? sum.profit : 0, cur)} /> : null}
          {showMoney && !market && !clothes ? <Mini tight={!!clothes && !!sum && Number(sum.deposits) > 0} label="المصاريف" value={money(sum ? sum.expenses : 0, cur)} /> : null}
          {clothes ? <Mini tight={!!clothes && !!sum && Number(sum.deposits) > 0} label="تبديلات" value={String(sum ? sum.exchanges || 0 : 0)} /> : null}
          {clothes && sum && Number(sum.deposits) > 0 ? <Mini tight={!!clothes && !!sum && Number(sum.deposits) > 0} label="عرابين" value={money(sum.deposits, cur)} /> : null}
          <Mini tight={!!clothes && !!sum && Number(sum.deposits) > 0} label="الفواتير" value={String(sum ? sum.invoices : 0)} />
          {market && drawer ? <Mini tight={!!clothes && !!sum && Number(sum.deposits) > 0} label="بالدرج" value={money(drawer.expected, cur)} /> : null}
        </View>
        {market || clothes ? (
          <Pressable onPress={() => go('cashier')} accessibilityRole="button" style={{ height: 54, borderRadius: 16, backgroundColor: C.gold, alignItems: 'center', justifyContent: 'center' }}>
            <T weight="bold" style={{ fontSize: 17, color: C.brand }}>ابدأ البيع</T>
          </Pressable>
        ) : null}
      </View>

      <Split a={<>
      {clothes && openTool ? <ClothesHomeBits go={go} openTool={openTool} sum={sum} /> : null}
      {market ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {can('stock') ? <Quick label="استلام بضاعة" d="M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8" onPress={() => go('inventory', 'receive')} /> : null}
          {can('expense') ? <Quick label="مصروف" d="M12 3v18M17 7H9.5a3 3 0 000 6h5a3 3 0 010 6H6" onPress={() => go('home', 'expense')} /> : null}
          <Quick label="تسكير اليوم" d="M3 7h18v12H3zM3 11h18M8 15h3" onPress={() => go('home', 'closeday')} />
        </View>
      ) : null}
      {market && (expiring.length || lowAll.length || heldN) ? (
        <View style={{ backgroundColor: '#fff', borderRadius: 22, padding: 16, gap: 2 }}>
          <T weight="semibold" style={{ fontSize: 16, marginBottom: 6 }}>انتبه لهدول</T>
          {expiring.length ? <Alert onPress={() => go('inventory', 'expiring')} fg={C.red} bg={C.redSoft} d="M12 7v5l3 2M12 21a9 9 0 100-18 9 9 0 000 18z" text={`${count(expiring.length, 'صنف واحد', 'صنفين', 'أصناف', 'صنف')} ${expiring.length === 1 ? 'صلاحيته' : 'صلاحيتهم'} بتنتهي قريب`} act="شوف" /> : null}
          {lowAll.length ? <Alert onPress={() => go('inventory', 'low')} fg="#B45309" bg="#FFF4E5" d="M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8" text={`${count(lowAll.length, 'صنف واحد', 'صنفين', 'أصناف', 'صنف')} ${lowAll.length === 1 ? 'قرب يخلص' : 'قربوا يخلصوا'} من المحل`} act="شوف" /> : null}
          {heldN ? <Alert onPress={() => go('cashier')} fg={C.accent} bg={C.accentSoft} d="M9 6v12M15 6v12" text={`${heldN === 1 ? 'فاتورة معلّقة' : heldN === 2 ? 'فاتورتين معلّقات' : `${heldN} فواتير معلّقة`}`} act="كمّلها" /> : null}
        </View>
      ) : null}
      {market && debtSum && can('debt') ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Pressable onPress={() => go('debts')} accessibilityRole="button" style={{ flex: 1, backgroundColor: '#fff', borderRadius: 18, padding: 14, gap: 2 }}>
            <T style={{ fontSize: 13, color: C.muted }}>إلك عند الزباين</T>
            <T weight="bold" style={{ fontSize: 20, color: C.green }}>{money(debtSum.cust, cur)}</T>
            <T style={{ fontSize: 12, color: C.muted }}>{count(debtSum.custN, 'زبون واحد', 'زبونين', 'زباين', 'زبون')}</T>
          </Pressable>
{canSuppliers(can) ? (
          <Pressable onPress={() => go('debts', 'suppliers')} accessibilityRole="button" style={{ flex: 1, backgroundColor: '#fff', borderRadius: 18, padding: 14, gap: 2 }}>
            <T style={{ fontSize: 13, color: C.muted }}>عليك للموردين</T>
            <T weight="bold" style={{ fontSize: 20, color: C.red }}>{money(debtSum.sup, cur)}</T>
            <T style={{ fontSize: 12, color: C.muted }}>{count(debtSum.supN, 'مورد واحد', 'موردين', 'موردين', 'مورد')}</T>
          </Pressable>
          ) : null}
        </View>
      ) : null}

      {!market && !clothes ? <View style={{ flexDirection: 'row', gap: 10 }}>
        <Quick label="بيع جديد" d="M12 5v14M5 12h14" primary onPress={() => go('cashier')} />
        {can('stock') ? <Quick label="إضافة صنف" d="M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8" onPress={() => go('inventory', 'new')} /> : null}
        {can('expense') ? <Quick label="مصروف" d="M3 6h18v13H3zM3 10h18M7 15h4" onPress={() => go('home', 'expense')} /> : null}
        {can('debt') ? <Quick label="دين" d="M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9l-6-6zM14 3v6h6M8 13h8M8 17h5" onPress={() => go('debts', 'new')} /> : null}
      </View> : null}
      {clothes ? (
        <Pressable onPress={() => go('home', 'closeday')} accessibilityRole="button" accessibilityLabel="تسكير اليوم" style={{ backgroundColor: '#fff', borderRadius: 18, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <I d="M3 7h18v12H3zM3 11h18M8 15h3" />
          <T weight="medium" style={{ fontSize: 14, flex: 1 }}>تسكير اليوم</T>
          <T style={{ fontSize: 12, color: C.muted }}>عدّ الدرج آخر الدوام</T>
          <T style={{ color: C.muted }}>‹</T>
        </Pressable>
      ) : null}
      {can('expense') || can('reports') ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {can('reports') ? (
            <Pressable onPress={() => go('home', 'reports')} accessibilityRole="button" accessibilityLabel="التقارير" style={{ flex: 1, backgroundColor: '#fff', borderRadius: 18, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <I d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
              <T weight="medium" style={{ fontSize: 14, flex: 1 }}>التقارير</T>
              <T style={{ color: C.muted }}>‹</T>
            </Pressable>
          ) : null}
          <Pressable onPress={() => go('home', 'expenses')} accessibilityRole="button" accessibilityLabel="المصاريف" style={{ flex: 1, backgroundColor: '#fff', borderRadius: 18, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <I d="M3 6h18v13H3zM3 10h18M7 15h4" />
            <T weight="medium" style={{ fontSize: 14, flex: 1 }}>المصاريف</T>
            <T style={{ color: C.muted }}>‹</T>
          </Pressable>
        </View>
      ) : null}

      {sum && Number(sum.pending) > 0 ? (
        <Pressable onPress={() => go('home', 'pending')} accessibilityRole="button" style={{ backgroundColor: '#FFF7ED', borderRadius: 18, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <T weight="semibold" style={{ fontSize: 14, color: '#9A3412' }}>تحويلات بستنى تأكيد · {money(sum.pending, cur)}</T>
            <T style={{ fontSize: 12, color: '#9A3412' }}>لما يوصلك المبلغ على البنك، اكبس هون وأكّده.</T>
          </View>
          <T style={{ color: '#9A3412', fontSize: 18 }}>‹</T>
        </Pressable>
      ) : null}

      {!market && !clothes && lowItems.length ? (
        <View style={{ backgroundColor: '#fff', borderRadius: 22, padding: 18, gap: 10 }}>
          <T weight="semibold" style={{ fontSize: 16 }}>تنبيهات البضاعة</T>
          {lowItems.map((p) => (
            <View key={p.id} style={{ backgroundColor: stockState(p) === 'out' ? C.redSoft : '#FFF7ED', borderRadius: 14, padding: 12, gap: 2 }}>
              <T weight="medium" style={{ fontSize: 14 }}>{p.name} {stockState(p) === 'out' ? 'خلص' : 'قرب يخلص'}</T>
              <T style={{ fontSize: 12, color: stockState(p) === 'out' ? C.red : '#9A3412' }}>{stockState(p) === 'out' ? 'ما ضل منه إشي، اطلب بضاعة' : `ضايل ${fmtQty(p, p.qty)} بس`}</T>
            </View>
          ))}
        </View>
      ) : null}
      </>} b={
      <View style={{ backgroundColor: '#fff', borderRadius: 22, padding: 18, gap: 6 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <T weight="semibold" style={{ fontSize: 16 }}>آخر المبيعات</T>
          <Pressable onPress={() => go('home', 'sales')} accessibilityRole="button" accessibilityLabel="شوف كل المبيعات" style={{ minHeight: 44, marginVertical: -12, paddingStart: 16, justifyContent: 'center' }}><T style={{ fontSize: 13, color: C.accent }}>شوف الكل ‹</T></Pressable>
        </View>
        {recent.length === 0 ? <Empty art="shop" text="المحل جاهز، ناقصه أول بيعة" /> : recent.map((s, i) => (
          <Pressable key={s.id} onPress={() => go('home', { sale: s.id })} accessibilityRole="button" accessibilityLabel={`فاتورة ${s.invoice_no}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: i < recent.length - 1 ? 1 : 0, borderBottomColor: '#EEF1F6', opacity: s.voided_at ? 0.55 : 1 }}>
            <View style={{ flex: 1 }}>
              <T weight="medium" style={{ fontSize: 14 }}>فاتورة {s.invoice_no}{s.voided_at ? ' · ملغية' : ''}</T>
              <T style={{ fontSize: 12, color: C.muted }}>{Number(s.credit_used) > 0 && Number(s.credit_used) >= Number(s.total) ? 'من الرصيد' : s.method === 'cash' ? 'كاش' : s.method === 'transfer' ? (s.transfer_status === 'pending' ? 'تحويل · بانتظار التأكيد' : 'تحويل') : 'دين'} · {dayTag(s.created_at)}{new Date(s.created_at).toLocaleTimeString('ar-JO-u-nu-latn', { hour: 'numeric', minute: '2-digit' })}</T>
            </View>
            <T weight="semibold" style={{ fontSize: 15, textDecorationLine: s.voided_at ? 'line-through' : 'none' }}>{money(s.total, cur)}</T>
          </Pressable>
        ))}
      </View>
      } />
    </Screen>
  );
}

// مبيعات اليوم بالساعة بس، والأقدم معها اليوم
const dayTag = (d) => {
  const day = (x) => Date.parse(new Date(x).toLocaleDateString('en-CA', { timeZone: 'Asia/Gaza' }));
  const diff = Math.round((day(Date.now()) - day(d)) / 86400000);
  if (diff <= 0) return '';
  if (diff === 1) return 'مبارح ';
  return new Date(d).toLocaleDateString('ar-JO-u-nu-latn', { day: 'numeric', month: 'numeric' }) + ' ';
};

const Mini = ({ label, value, tight }) => (
  <View style={{ flex: 1, minWidth: 0, backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 16, padding: tight ? 9 : 11, gap: 4 }}>
    <T style={{ fontSize: 12, color: '#D9D9EC' }}>{label}</T>
    <T weight="semibold" numberOfLines={1} style={{ fontSize: fit(value, 16, tight ? 5 : 8.3), lineHeight: 24, color: '#fff' }}>{value}</T>
  </View>
);

const Alert = ({ onPress, fg, bg, d, text, act }) => (
  <Pressable onPress={onPress} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9 }}>
    <View style={{ width: 36, height: 36, borderRadius: 11, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}><I d={d} size={19} color={fg} /></View>
    <T style={{ flex: 1, fontSize: 14 }}>{text}</T>
    <T style={{ fontSize: 13, color: C.accent }}>{act}</T>
  </Pressable>
);

const Quick = ({ label, d, primary, onPress }) => (
  <Pressable onPress={onPress} accessibilityRole="button" style={{ flex: 1, backgroundColor: '#fff', borderRadius: 18, paddingVertical: 14, paddingHorizontal: 2, alignItems: 'center', gap: 8 }}>
    <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: primary ? C.brand : C.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
      <I d={d} color={primary ? '#fff' : C.accent} />
    </View>
    <T weight="medium" style={{ fontSize: 13, textAlign: 'center' }}>{label}</T>
  </Pressable>
);
