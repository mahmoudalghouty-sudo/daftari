import React, { useEffect, useState } from 'react';
import { View, Pressable } from 'react-native';
import { C, T, Screen, Svg, Path, useWide } from '../ui';
import { ShopProvider, useShop } from '../store';
import { supabase, ADMIN_WHATSAPP } from '../supabase';
import { AdminPanel, Blocked } from './Admin';
import { useSync, flush, dismissFailed } from '../offline';
import { useBack } from '../back';
import { Stage } from '../stage';

const JOB = { customers: 'زبون جديد', debt_moves: 'حركة دين', expenses: 'مصروف' };
function SyncBar() {
  const { online, syncing, queue, failed } = useSync();
  if (online && !queue.length && !failed.length) return null;
  if (failed.length) {
    const f = failed[0];
    const what = f.type === 'sale' ? (f.label || 'بيعة') : (JOB[f.table] || 'عملية');
    return (
      <View style={{ backgroundColor: C.redSoft, paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <T style={{ flex: 1, fontSize: 13, color: C.red }}>{failed.length === 1 ? `${what} ما انحفظت` : `${failed.length} عمليات ما انحفظت`}: {f.reason}</T>
        <Pressable onPress={dismissFailed} accessibilityRole="button" style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, backgroundColor: '#fff' }}>
          <T weight="semibold" style={{ fontSize: 12, color: C.red }}>تمام</T>
        </Pressable>
      </View>
    );
  }
  const n = queue.length;
  const text = !online
    ? (n ? `ما في نت · ${n === 1 ? 'عملية وحدة محفوظة' : `${n} عمليات محفوظة`} على الجهاز ورح تنبعت لحالها` : 'ما في نت · بتقدر تكمل بيع عادي، كل إشي بينحفظ على الجهاز')
    : syncing ? `رجع النت · عم نبعت ${n === 1 ? 'العملية' : `${n} عمليات`}…` : `في ${n} عمليات بستنو يِنبعتو`;
  return (
    <View style={{ backgroundColor: online ? C.accentSoft : '#FFF7ED', paddingHorizontal: 16, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: online ? C.brand : '#D97706' }} />
      <T style={{ flex: 1, fontSize: 13, color: online ? C.accent : '#9A3412' }}>{text}</T>
      {online && n && !syncing ? (
        <Pressable onPress={flush} accessibilityRole="button" style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, backgroundColor: '#fff' }}>
          <T weight="semibold" style={{ fontSize: 12, color: C.accent }}>ابعت هلأ</T>
        </Pressable>
      ) : null}
    </View>
  );
}
import { Home } from './Home';
import { Cashier } from './Cashier';
import { MarketCashier } from './MarketCashier';
import { CloseDay } from './CloseDay';
import { Offers } from './Offers';
import { Inventory, ItemEditor } from './Inventory';
import { Debts, NewDebt, CustomerPage } from './Debts';
import { Expenses, AddExpense } from './Expenses';
import { Settings } from './Settings';
import { SalesList, SaleDetail } from './Sales';
import { Reports } from './Reports';
import { Receive } from './Receive';
import { SuppliersList, SupplierPage, NewSupplier } from './Suppliers';
import { TermsGate } from './Terms';
import { CatProfit, SlowItems, Loyalty, Activity, Export } from './Numbers';
import { More, Stocktake, Damaged, Reorder, SupplierReturn, Prices } from './OwnerTools';
import { isOnline, cacheGet, cacheSet } from '../offline';
import { anim, play } from '../fx';
import { ClothesSell } from './ClothesSell';
import { Exchange, Reservations, ClothesCustomers, ClothesNumbers, NewArrivals } from './ClothesTools';
import { ClothesProducts, ModelEditor, StockView, Markdown, Tags } from './ClothesStock';

const TABS = [
  ['home', 'الرئيسية', 'M3 10l9-7 9 7v10a1 1 0 01-1 1h-5v-6h-6v6H4a1 1 0 01-1-1z'],
  ['cashier', 'الكاشير', 'M4 3h16v18H4zM8 7h8M8 11h2M14 11h2M8 15h2M14 15h2'],
  ['inventory', 'البضاعة', 'M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8'],
  ['debts', 'الديون', 'M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9l-6-6zM14 3v6h6M8 13h8M8 17h5'],
];
const MORE_TAB = ['more', 'المزيد', 'M4 6h16M4 12h16M4 18h16'];
const CL_TABS = [
  ['home', 'الرئيسية', TABS[0][2]],
  ['cashier', 'البيع', 'M6 7h12l-1 13H7zM9 7a3 3 0 016 0'],
  ['inventory', 'البضاعة', TABS[2][2]],
  ['debts', 'الزباين', 'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21a7 7 0 0114 0M17 11a3 3 0 100-6M22 21a6 6 0 00-5-6'],
  MORE_TAB,
];

// لو شاشة وقعت: بدل الصفحة البيضا، رسالة وزر رجوع
class Catch extends React.Component {
  constructor(p) { super(p); this.state = { err: null }; }
  static getDerivedStateFromError(err) { return { err }; }
  componentDidUpdate(prev) { if (prev.k !== this.props.k && this.state.err) this.setState({ err: null }); }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 }}>
        <T weight="bold" style={{ fontSize: 19, textAlign: 'center' }}>صار خطأ بهاي الشاشة</T>
        <T style={{ color: C.muted, textAlign: 'center' }}>شغلك محفوظ. ارجع وجرّب كمان مرة.</T>
        <Pressable onPress={() => { this.setState({ err: null }); this.props.onBack(); }} accessibilityRole="button" style={{ height: 50, paddingHorizontal: 26, borderRadius: 16, backgroundColor: C.brand, justifyContent: 'center' }}>
          <T weight="semibold" style={{ color: '#fff' }}>ارجع</T>
        </Pressable>
      </View>
    );
  }
}

export function Main({ shop, member, onSignOut }) {
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  useEffect(() => {
    supabase.from('admins').select('user_id').limit(1).then(({ data }) => setIsAdmin(!!(data && data.length)), () => {});
  }, []);
  if (adminOpen) return <AdminPanel close={() => setAdminOpen(false)} />;
  if (shop.status === 'off' && !isAdmin) return <Blocked shop={shop} onSignOut={onSignOut} adminWa={ADMIN_WHATSAPP} />;
  return (
    <ShopProvider shop={shop} member={member}>
      <Tabs onSignOut={onSignOut} openAdmin={isAdmin ? () => setAdminOpen(true) : null} />
    </ShopProvider>
  );
}

// اسم الشاشة المفتوحة: لما يتغيّر، المسرح بيحرّك الانتقال
const kinds = new Map();
function viewKey(el) {
  if (!kinds.has(el.type)) kinds.set(el.type, kinds.size);
  const p = el.props; const it = p.item || p.p;
  return [kinds.get(el.type), p.id || p.saleId || p.preset || (it && it.id) || '', p.initial || ''].join(':');
}
const ROOTS = [Home, More, Inventory, ClothesProducts, ClothesSell, MarketCashier, Cashier, Debts, ClothesCustomers];

function Tabs({ onSignOut, openAdmin }) {
  const { can, member, shop, isOwner, products } = useShop();
  const wide = useWide();
  const [termsOk, setTermsOk] = useState(!member || !!member.terms_at);
  // النسخة المحفوظة على الجهاز ممكن تكون قديمة: أول ما توصل من السيرفر إنه وافق، بنسكّر الشروط
  useEffect(() => { if (member && member.terms_at) setTermsOk(true); }, [member && member.terms_at]);
  useEffect(() => { if (isOnline()) supabase.rpc('touch_seen').then(() => {}, () => {}); }, []);
  const [tab, setTab] = useState('home');
  const [editing, setEditing] = useState(undefined); // undefined = مش مفتوح، null = صنف جديد
  const [debtView, setDebtView] = useState(null); // null | 'new' | customer id
  const [expView, setExpView] = useState(null); // null | 'list' | 'add'
  const [settings, setSettings] = useState(false);
  const [sales, setSales] = useState(null); // null | 'all' | 'pending'
  const [saleId, setSaleId] = useState(null);
  const [saleBack, setSaleBack] = useState('home');
  const [reports, setReports] = useState(false);
  const [receiving, setReceiving] = useState(false);
  const [supView, setSupView] = useState(null); // null | 'list' | 'new' | supplier id
  const [closeDay, setCloseDay] = useState(false);
  const [offersView, setOffersView] = useState(false);
  const [invFilter, setInvFilter] = useState(null);
  const [tick, setTick] = useState(0);
  const [tool, setTool] = useState(null);
  const market = shop && shop.shop_type === 'market';
  const clothes = shop && shop.shop_type === 'clothes';

  const go = (t, sub) => {
    setTab(t); setEditing(undefined); setDebtView(null); setExpView(null); setSettings(false); setSales(null); setSaleId(null); setReports(false); setReceiving(false); setSupView(null); setCloseDay(false); setInvFilter(null); setOffersView(false); setTool(null);
    if (t === 'home' && sub === 'reports') setReports(true);
    if (t === 'home' && (sub === 'sales' || sub === 'pending')) setSales(sub === 'pending' ? 'pending' : 'all');
    if (t === 'home' && sub && sub.sale) { setSaleId(sub.sale); setSaleBack(sub.from || 'home'); }
    if (t === 'home' && sub === 'settings') setSettings(true);
    if (t === 'inventory' && sub === 'new') setEditing(null);
    if (t === 'inventory' && sub === 'receive') setReceiving(true);
    if (t === 'debts' && sub === 'new') setDebtView('new');
    if (t === 'debts' && sub === 'suppliers') setSupView('list');
    if (t === 'home' && sub === 'expenses') setExpView('list');
    if (t === 'home' && sub === 'expense') setExpView('add');
    if (sub === 'closeday') setCloseDay(true);
    if (sub === 'offers') setOffersView(true);
    if (t === 'inventory' && (sub === 'low' || sub === 'expiring' || sub === 'gaps')) setInvFilter(sub);
    setTick((x) => x + 1);
  };

  const openTool = (k) => {
    if (k === 'offers') return setOffersView(true);
    if (k === 'reports') return setReports(true);
    if (k === 'expenses') return setExpView('list');
    if (k === 'closeday') return go('more', 'closeday');
    if (k === 'settings') return setSettings(true);
    setTool(k);
  };
  const back = () => setTool(null);
  useBack(() => go('home'), 0, tab !== 'home');
  const byId = (id) => products.find((p) => p.id === id);
  const tk = typeof tool === 'string' ? tool.split(':') : [];
  let body;
  if (tk[0] === 'exchange') body = <Exchange close={back} saleId={tk[1] || null} />;
  else if (tool === 'reserve') body = <Reservations close={back} />;
  else if (tk[0] === 'markdown') body = <Markdown close={back} preset={tk[1] || null} />;
  else if (tk[0] === 'tags') body = <Tags close={back} preset={tk[1] || null} />;
  else if (tool === 'clnumbers') body = <ClothesNumbers close={back} openStock={(id) => setTool('stock:' + id)} />;
  else if (tool === 'arrivals') body = <NewArrivals close={back} />;
  else if (tk[0] === 'stock' && byId(tk[1])) body = <StockView p={byId(tk[1])} close={back} openEdit={() => setTool('model:' + tk[1])} openTags={() => setTool('tags:' + tk[1])} openMarkdown={() => setTool('markdown:' + tk[1])} />;
  else if (tk[0] === 'model') body = <ModelEditor item={tk[1] ? byId(tk[1]) : null} close={(id, gone) => setTool(gone || !id ? null : 'stock:' + id)} />;
  else if (tool === 'stocktake') body = <Stocktake close={back} />;
  else if (tool === 'damage') body = <Damaged close={back} />;
  else if (tool === 'reorder') body = <Reorder close={back} />;
  else if (tool === 'sreturn') body = <SupplierReturn close={back} />;
  else if (tool === 'prices') body = <Prices close={back} />;
  else if (tool === 'catprofit') body = <CatProfit close={back} />;
  else if (tool === 'slow') body = <SlowItems close={back} openOffers={() => { setTool(null); setOffersView(true); }} />;
  else if (tool === 'loyalty') body = <Loyalty close={back} />;
  else if (tool === 'activity') body = <Activity close={back} />;
  else if (tool === 'export') body = <Export close={back} />;
  else if (closeDay) body = <CloseDay close={() => go(tab === 'more' ? 'more' : 'home')} home={() => go('home')} />;
  else if (offersView) body = <Offers close={() => setOffersView(false)} />;
  else if (tab === 'more' && reports) body = <Reports close={() => setReports(false)} />;
  else if (tab === 'more' && settings) body = <Settings close={() => setSettings(false)} onSignOut={onSignOut} />;
  else if (tab === 'more' && expView === 'list') body = <Expenses tick={tick} close={() => setExpView(null)} openAdd={() => setExpView('add')} openEdit={can('expense') ? (e) => setExpView({ edit: e }) : null} />;
  else if (tab === 'more' && !expView) body = <More open={openTool} clothes={clothes} />;
  else if (reports) body = <Reports close={() => go('home')} />;
  else if (saleId) body = <SaleDetail id={saleId} onExchange={clothes ? (id) => setTool('exchange:' + id) : null} close={() => { setSaleId(null); if (saleBack === 'list' && !sales) setSales('all'); setTick((x) => x + 1); }} />;
  else if (sales) body = <SalesList initial={sales} close={() => go('home')} openSale={(id) => { setSaleId(id); setSaleBack('list'); }} />;
  else if (settings) body = <Settings close={() => go('home')} onSignOut={onSignOut} />;
  else if (tab === 'inventory' && receiving) body = <Receive close={() => setReceiving(false)} />;
  else if (tab === 'inventory' && editing !== undefined) body = clothes && !(editing && !editing.has_variants) ? <ModelEditor item={editing} close={(id) => { setEditing(undefined); if (id) setTool('stock:' + id); }} /> : <ItemEditor item={editing} close={() => setEditing(undefined)} />;
  else if (tab === 'inventory' && clothes) body = <ClothesProducts initialFilter={invFilter} openModel={(p) => (p.has_variants ? setTool('stock:' + p.id) : setEditing(p))} openNew={() => setEditing(null)} openReceive={() => setReceiving(true)} />;
  else if (tab === 'inventory') body = <Inventory initialFilter={invFilter} openItem={(p) => setEditing(p)} openReceive={() => setReceiving(true)} openOffers={shop && shop.shop_type === 'market' ? () => setOffersView(true) : null} />;
  else if (tab === 'cashier' && clothes) body = <ClothesSell goInventory={() => go('inventory')} openTool={setTool} />;
  else if (tab === 'cashier') body = shop && shop.shop_type === 'market' ? <MarketCashier goInventory={() => go('inventory')} /> : <Cashier goInventory={() => go('inventory')} />;
  else if (tab === 'debts' && supView === 'new') body = <NewSupplier close={(id) => setSupView(id || 'list')} />;
  else if (tab === 'debts' && supView && supView !== 'list') body = <SupplierPage id={supView} close={() => setSupView('list')} />;
  else if (tab === 'debts' && supView === 'list') body = <SuppliersList openSupplier={setSupView} newSupplier={() => setSupView('new')} toCustomers={() => setSupView(null)} />;
  else if (tab === 'debts' && debtView === 'new') body = <NewDebt close={(id) => setDebtView(id || null)} />;
  else if (tab === 'debts' && debtView) body = <CustomerPage id={debtView} close={() => setDebtView(null)} />;
  else if (tab === 'debts' && clothes) body = <ClothesCustomers openCustomer={setDebtView} newDebt={() => setDebtView('new')} toSuppliers={() => setSupView('list')} />;
  else if (tab === 'debts') body = <Debts openCustomer={setDebtView} newDebt={() => setDebtView('new')} toSuppliers={() => setSupView('list')} />;
  else if (expView === 'add' || (expView && expView.edit)) body = <AddExpense key={expView.edit ? expView.edit.id : 'new'} item={expView.edit || null} close={() => { setExpView('list'); setTick((x) => x + 1); }} />;
  else if (expView === 'list') body = <Expenses tick={tick} close={() => setExpView(null)} openAdd={() => setExpView('add')} openEdit={can('expense') ? (e) => setExpView({ edit: e }) : null} />;
  else body = <Home go={go} tick={tick} onSignOut={onSignOut} openAdmin={openAdmin} openTool={setTool} />;

  const bar = clothes ? CL_TABS : market && (isOwner || can('stock') || can('reports') || can('expense')) ? [...TABS, MORE_TAB] : TABS;
  const at = Math.max(0, bar.findIndex(([id]) => id === tab));

  return (
    <View style={{ flex: 1, backgroundColor: C.page }}>
      <SyncBar />
      <Stage k={viewKey(body)} depth={ROOTS.includes(body.type) ? 0 : 1} tab={at}><Catch k={`${tab}|${tool}|${tick}`} onBack={() => go(tab)}>{body}</Catch></Stage>
      {!termsOk && isOnline() ? <TermsGate onDone={() => { setTermsOk(true); if (member) cacheGet('me:' + member.user_id).then((m) => m && cacheSet('me:' + member.user_id, { ...m, terms_at: new Date().toISOString() })); }} /> : null}
      <View style={{ backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: '#EEF1F6', paddingTop: 8, paddingBottom: 18, flexDirection: 'row' }}>
        <View style={{ flexDirection: 'row', width: '100%', maxWidth: wide ? 760 : 480, alignSelf: 'center', marginHorizontal: 'auto' }}>
          <View pointerEvents="none" style={{ position: 'absolute', top: 4, right: 0, width: `${100 / bar.length}%`, alignItems: 'center', transform: [{ translateX: `${-100 * at}%` }], transitionProperty: 'transform', transitionDuration: '360ms', transitionTimingFunction: 'cubic-bezier(.3,1.35,.5,1)' }}>
            <View key={at} style={[{ width: 48, height: 30, borderRadius: 99, backgroundColor: C.goldSoft }, anim.stretch]} />
          </View>
          {bar.map(([id, label, d], i) => {
            const on = id === tab;
            return (
              <Pressable key={id} onPress={() => { play('tab', i); go(id); }} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: on }} style={{ flex: 1, alignItems: 'center', gap: 4, paddingVertical: 4 }}>
                <View key={on ? 'on' : 'off'} style={[{ width: 48, height: 30, borderRadius: 99, alignItems: 'center', justifyContent: 'center' }, on ? anim.pop : null]}>
                  <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={on ? C.accent : C.muted} strokeWidth={on ? 2 : 1.8} strokeLinecap="round" strokeLinejoin="round"><Path d={d} /></Svg>
                </View>
                <T weight={on ? 'semibold' : 'regular'} style={{ fontSize: 11, color: on ? C.accent : C.muted, textAlign: 'center' }}>{label}</T>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}
