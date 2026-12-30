import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Pressable, Linking, ActivityIndicator, Platform } from 'react-native';
import { C, F, T, Screen, BackButton, Field, Button, Notice, Svg, Path } from '../ui';
import { supabase, niceError, phoneKey } from '../supabase';
import { money } from '../store';
import { waNumber } from './Debts';
import { TempPassword } from './Settings';
import { TextInput } from '../Input';
import { has, initial } from '../text';
import { Stage } from '../stage';

const APP_LINK = 'https://mahmoudalghouty-sudo.github.io/daftari/';
const STATUS = {
  trial: ['تجربة', C.accent, C.accentSoft],
  active: ['شغّال', C.green, C.greenSoft],
  late: ['متأخر', '#9A3412', '#FFF7ED'],
  off: ['موقوف', C.red, C.redSoft],
};
const TYPES = { market: 'سوبرماركت', clothes: 'ملابس', food: 'مطعم',  home: 'أدوات منزلية', pharma: 'صيدلية', tech: 'إلكترونيات', other: 'غيره' };

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const weekStart = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 1) % 7));
const dateAr = (s, opt = { day: 'numeric', month: 'long' }) => (s ? new Date(String(s).length === 10 ? s + 'T12:00:00' : s).toLocaleDateString('ar-JO-u-nu-latn', opt) : '');
const daysLeft = (s) => Math.ceil((new Date(s + 'T23:59:59') - new Date()) / 86400000);
const nDays = (n) => (Number(n) === 0 ? 'ولا يوم' : Number(n) === 1 ? 'يوم واحد' : Number(n) === 2 ? 'يومين' : Number(n) <= 10 ? `${n} أيام` : `${n} يوم`);
const seenAgo = (t) => {
  if (!t) return 'ما فتح لسا';
  const m = Math.floor((Date.now() - new Date(t)) / 60000);
  if (m < 10) return 'فاتح هلأ';
  if (m < 60) return `قبل ${m} دقيقة`;
  const h = Math.floor(m / 60);
  if (h < 24) return h === 1 ? 'قبل ساعة' : h === 2 ? 'قبل ساعتين' : `قبل ${h} ساعات`;
  const d = Math.floor(h / 24);
  return d === 1 ? 'مبارح' : d === 2 ? 'قبل يومين' : `قبل ${d} ${d <= 10 ? 'أيام' : 'يوم'}`;
};
const nInv = (n) => (Number(n) === 0 ? 'ولا فاتورة' : Number(n) === 1 ? 'فاتورة وحدة' : Number(n) === 2 ? 'فاتورتين' : Number(n) <= 10 ? `${n} فواتير` : `${n} فاتورة`);
const openWa = (phone, text) => Linking.openURL(`https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(text)}`);

const I = ({ d, size = 20, color = C.accent }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round"><Path d={d} /></Svg>
);
const Card = ({ children, style }) => <View style={[{ backgroundColor: '#fff', borderRadius: 22, padding: 18, gap: 12 }, style]}>{children}</View>;
const Badge = ({ status }) => {
  const [label, fg, bg] = STATUS[status] || STATUS.trial;
  return <T weight="medium" style={{ fontSize: 12, color: fg, backgroundColor: bg, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 99, overflow: 'hidden', textAlign: 'center' }}>{label}</T>;
};
const Head = ({ title, sub, onBack, right }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
    {onBack ? <BackButton onPress={onBack} /> : null}
    <View style={{ flex: 1, gap: 2 }}>
      <T weight="semibold" style={{ fontSize: 22 }} accessibilityRole="header">{title}</T>
      {sub ? <T style={{ fontSize: 13, color: C.muted }}>{sub}</T> : null}
    </View>
    {right}
  </View>
);
const Chips = ({ items, value, onChange }) => (
  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
    {items.map(([id, label]) => {
      const on = id === value;
      return (
        <Pressable key={id} onPress={() => onChange(id)} accessibilityRole="button" accessibilityState={{ selected: on }}
          style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 99, backgroundColor: on ? C.ink : '#fff', borderWidth: 1, borderColor: on ? C.ink : C.lineSoft }}>
          <T weight="medium" style={{ fontSize: 13, color: on ? '#fff' : C.ink }}>{label}</T>
        </Pressable>
      );
    })}
  </View>
);
const Mini = ({ label, value }) => (
  <View style={{ flex: 1, backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 14, paddingVertical: 10, paddingHorizontal: 6, gap: 2 }}>
    <T style={{ fontSize: 11, color: '#D9D9EC' }}>{label}</T>
    <T weight="semibold" style={{ fontSize: 17, color: '#fff' }}>{value}</T>
  </View>
);
const Small = ({ title, onPress, color = C.accent, bg = C.accentSoft, label }) => (
  <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label || title}
    style={{ paddingHorizontal: 14, paddingVertical: 9, borderRadius: 12, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
    <T weight="semibold" style={{ fontSize: 13, color, textAlign: 'center' }}>{title}</T>
  </Pressable>
);

// ───────────────────────── اللوحة كلها
export function AdminPanel({ close, standalone }) {
  const [view, setView] = useState('home');
  const [shops, setShops] = useState(null);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_shops');
    if (error) setErr(niceError(error)); else { setErr(''); setShops(data || []); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const back = () => { setView('home'); load(); };
  const show = (el) => <Stage k={view} depth={view === 'home' ? 0 : view.startsWith('shop:') ? 2 : 1}>{el}</Stage>;
  if (view === 'codes') return show(<Codes back={back} shops={shops || []} />);
  if (view === 'bills') return show(<Bills back={back} shops={shops || []} />);
  if (view === 'shops') return show(<Shops back={back} shops={shops} open={(id) => setView('shop:' + id)} />);
  if (view.startsWith('shop:')) {
    const shop = (shops || []).find((s) => s.id === view.slice(5));
    if (shop) return show(<ShopPage shop={shop} back={() => { setView('shops'); load(); }} reload={load} />);
  }
  return show(<AdminHome close={close} shops={shops} err={err} go={setView} standalone={standalone} />);
}

// ───────────────────────── الرئيسية
function AdminHome({ close, shops, err, go, standalone }) {
  const list = shops || [];
  const by = (st) => list.filter((s) => s.status === st).length;
  const owed = list.reduce((a, s) => a + Number(s.owed || 0), 0);
  const weekMoney = list.filter((s) => s.status !== 'trial' && s.status !== 'off').reduce((a, s) => a + Number(s.days_week) * Number(s.daily_price), 0);
  const attention = list.filter((s) => s.status === 'late' || Number(s.pending) > 0 || (s.status === 'trial' && daysLeft(s.trial_until) <= 3) || (s.status !== 'trial' && Number(s.daily_price) === 0));

  return (
    <Screen bg={C.page}>
      <Head title="لوحة التحكم" sub="معلّم · إلك إنت بس" onBack={standalone ? null : close}
        right={standalone ? <Small title="خروج" color={C.red} bg={C.redSoft} onPress={close} label="تسجيل الخروج" /> : null} />
      {err ? <Notice text={err} /> : null}
      {!shops && !err ? <ActivityIndicator color={C.accent} /> : null}

      <View style={{ backgroundColor: C.brand, borderRadius: 24, padding: 20, gap: 14 }}>
        <View style={{ gap: 4 }}>
          <T style={{ fontSize: 14, color: '#D9D9EC' }}>إلك عند التجار (مش مدفوع)</T>
          <T weight="bold" style={{ fontSize: 32, color: '#fff' }}>{money(owed)}</T>
          <T style={{ fontSize: 13, color: '#D9D9EC' }}>هالأسبوع لحد هلأ: {money(weekMoney)}</T>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Mini label="شغّالين" value={String(by('active'))} />
          <Mini label="تجربة" value={String(by('trial'))} />
          <Mini label="متأخرين" value={String(by('late'))} />
          <Mini label="موقوفين" value={String(by('off'))} />
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        {[
          ['codes', 'كود جديد', 'M15 7a4 4 0 11-3.9 4.9L3 20v-3h3v-3h3l2.1-2.1A4 4 0 0115 7z'],
          ['shops', 'التجار', 'M3 9l1.5-5h15L21 9M4 9v11h16V9M9 20v-6h6v6'],
          ['bills', 'الدفعات', 'M3 6h18v13H3zM3 10h18M7 15h4'],
        ].map(([id, label, d], i) => (
          <Pressable key={id} onPress={() => go(id)} accessibilityRole="button" accessibilityLabel={label}
            style={{ flex: 1, backgroundColor: '#fff', borderRadius: 18, paddingVertical: 14, alignItems: 'center', gap: 8 }}>
            <View style={{ width: 42, height: 42, borderRadius: 13, backgroundColor: i === 0 ? C.brand : C.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
              <I d={d} color={i === 0 ? '#fff' : C.accent} />
            </View>
            <T weight="medium" style={{ fontSize: 13, textAlign: 'center' }}>{label}</T>
          </Pressable>
        ))}
      </View>

      <Card>
        <T weight="semibold" style={{ fontSize: 16 }}>بدهم انتباهك</T>
        {attention.length === 0 ? <T style={{ fontSize: 13, color: C.muted }}>كل إشي تمام، ما في إشي مستعجل.</T> : null}
        {attention.slice(0, 6).map((s) => {
          const why = Number(s.pending) > 0 ? 'بعت إنه دفع، أكّد الدفعة'
            : s.status === 'late' ? `متأخر · عليه ${money(s.owed)}`
            : s.status === 'trial' ? (daysLeft(s.trial_until) < 0 ? 'خلصت التجربة' : `التجربة بتخلص بعد ${Math.max(0, daysLeft(s.trial_until))} يوم`)
            : 'ما حطيت سعر يومي إله';
          return (
            <Pressable key={s.id} onPress={() => go('shop:' + s.id)} accessibilityRole="button"
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, borderTopWidth: 1, borderTopColor: '#F1F4F9' }}>
              <View style={{ flex: 1, gap: 2 }}>
                <T weight="medium" style={{ fontSize: 14 }}>{s.name}</T>
                <T style={{ fontSize: 12, color: '#9A3412' }}>{why}</T>
              </View>
              <Badge status={s.status} />
            </Pressable>
          );
        })}
      </Card>
    </Screen>
  );
}

// ───────────────────────── الأكواد
const CODE_TYPES = [
  ['market', 'سوبرماركت', 'M3 4h2l2.4 11h11l2-8H6.2M9 20.5a1 1 0 100-2 1 1 0 000 2zM18 20.5a1 1 0 100-2 1 1 0 000 2z', '#33337F', '#ECECF8'],
  ['clothes', 'ملابس وأحذية', 'M8 3l-5 3 2 5 3-1v11h8V10l3 1 2-5-5-3a4 4 0 01-8 0z', '#BE185D', '#FDF2F8'],
  ['food', 'مطعم أو كافيه', 'M7 3v8a2 2 0 002 2v8M5 3v5M9 3v5M17 21V3c-2 0-3 3-3 7h3', '#B45309', '#FFF4E5'],
  ['pharma', 'صيدلية', 'M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z', '#15803D', '#ECFDF3'],
];
// النسخ الجاهزة بس. لما تجهز نسخة جديدة بنضيف نوعها هون
const READY_TYPES = CODE_TYPES.filter((t) => ['market', 'clothes'].includes(t[0]));
const CODE_TYPE_NAME = Object.fromEntries(CODE_TYPES.map((t) => [t[0], t[1]]));

function Codes({ back, shops }) {
  const [phone, setPhone] = useState('');
  const [days, setDays] = useState('3');
  const [forAdmin, setForAdmin] = useState(false);
  const [type, setType] = useState('market');
  const [trial, setTrial] = useState('7');
  const [price, setPrice] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [made, setMade] = useState(null);
  const [list, setList] = useState(null);
  const [copied, setCopied] = useState(false);
  const [sureNo, setSureNo] = useState('');

  const load = useCallback(async () => {
    const { data } = await supabase.from('activation_codes').select('*').order('created_at', { ascending: false }).limit(50);
    setList(data || []);
  }, []);
  useEffect(() => { load(); }, [load]);

  const make = async () => {
    setErr('');
    if (phoneKey(phone).length < 9) return setErr('اكتب رقم الجوال كامل');
    const has1 = !forAdmin && shops.find((s) => phoneKey(s.phone) === phoneKey(phone));
    if (has1 && sureNo !== phone) { setSureNo(phone); return setErr(`هاد الرقم إله محل عنا: «${has1.name}». إذا بدك كود ثاني إله، اكبس كمان مرة.`); }
    setBusy(true);
    const { data, error } = forAdmin
      ? await supabase.rpc('new_admin_code', { p_phone: phone.trim() })
      : await supabase.rpc('new_shop_code', { p_phone: phone.trim(), p_type: type, p_trial: Number(trial), p_price: Number(price) || 0 });
    setBusy(false);
    if (error) return setErr(niceError(error));
    setMade({ code: data, phone: phone.trim(), admin: forAdmin, type, trial, price: Number(price) || 0 }); setCopied(false); setPhone(''); setPrice(''); setSureNo(''); setForAdmin(false); load();
  };
  const msg = (c) => `أهلاً فيك بمعلّم 👋\nهاد كود التفعيل تبعك: ${c.code}\nافتح الرابط وسجّل برقم جوالك نفسه:\n${APP_LINK}`;
  const copy = async (text) => { try { await navigator.clipboard.writeText(text); setCopied(true); } catch (e) {} };
  const [sureId, setSureId] = useState(null);
  const cancel = async (id, code) => { if (sureId !== id) return setSureId(id); await supabase.from('activation_codes').update({ cancelled: true }).eq('id', id); if (made && made.code === code) setMade(null); load(); };
  const state = (c) => (c.used_at ? ['انستعمل', C.green, C.greenSoft] : c.cancelled ? ['ملغي', C.muted, '#F1F4F9'] : new Date(c.expires_at) < new Date() ? ['انتهى', C.red, C.redSoft] : ['بستنى', C.accent, C.accentSoft]);

  return (
    <Screen bg={C.page}>
      <Head title="أكواد التفعيل" sub="كل كود لتاجر واحد وبرقمه بس" onBack={back} />
      <Card>
        <Field label={forAdmin ? 'رقم الجوال' : 'رقم جوال التاجر'} value={phone} onChangeText={setPhone} placeholder="059x xxx xxx" keyboardType="phone-pad" ltr />
        <Chips items={[['shop', 'لتاجر'], ['admin', 'لحساب إدارة (إلك)']]} value={forAdmin ? 'admin' : 'shop'} onChange={(v) => setForAdmin(v === 'admin')} />
        {forAdmin ? <T style={{ fontSize: 12, color: C.muted, lineHeight: 20 }}>كود لحساب إدارة بس، بدون محل. بيشتغل يوم واحد. سجّل فيه من «حساب جديد» بالرقم اللي كتبته.</T> : (
          <>
            <T weight="medium" style={{ fontSize: 14 }}>شو نوع محله؟</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {READY_TYPES.map(([id, label, d, fg, bg]) => {
                const on = type === id;
                return (
                  <Pressable key={id} onPress={() => setType(id)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={label}
                    style={{ width: '48%', flexGrow: 1, minHeight: 84, borderRadius: 18, borderWidth: on ? 2 : 1, borderColor: on ? C.accent : C.lineSoft, backgroundColor: on ? C.accentSoft : '#fff', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                    <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: on ? '#fff' : bg, alignItems: 'center', justifyContent: 'center' }}><I d={d} color={on ? C.accent : fg} /></View>
                    <T weight="semibold" style={{ fontSize: 14, color: on ? C.accent : C.ink, textAlign: 'center' }}>{label}</T>
                  </Pressable>
                );
              })}
            </View>
            <T style={{ fontSize: 12, color: C.muted }}>التاجر ما بيختار النوع: بيوصله مع الكود، والتطبيق بيفتح بأدوات نوعه بس.</T>
            <T weight="medium" style={{ fontSize: 14 }}>كم يوم تجربة؟</T>
            <Chips items={[['0', 'بدون'], ['7', 'أسبوع'], ['14', 'أسبوعين'], ['30', 'شهر']]} value={trial} onChange={setTrial} />
            <Field label="سعر اليوم بعد التجربة (اختياري)" value={price} onChangeText={setPrice} placeholder="بتقدر تحطه بعدين" keyboardType="decimal-pad" ltr />
          </>
        )}
        {err ? <Notice text={err} /> : null}
        <Button title="طلّع كود" onPress={make} loading={busy} />
      </Card>

      {made ? <Notice kind="ok" text={`طلع الكود ✓  \u2066${made.code}\u2069`} /> : null}
      {made ? (
        <Card style={{ alignItems: 'center', borderWidth: 1.5, borderColor: C.accent }}>
          <T style={{ fontSize: 13, color: C.muted, textAlign: 'center' }}>{made.admin ? 'كود حساب إدارة لـ ' : 'الكود الجديد لـ '}{'\u2066' + made.phone + '\u2069'}{made.admin ? '' : ` · ${CODE_TYPE_NAME[made.type]} · ${made.trial === '0' ? 'بدون تجربة' : `تجربة ${{ 7: 'أسبوع', 14: 'أسبوعين', 30: 'شهر' }[made.trial]}`}${made.price > 0 ? ` · ${money(made.price)} باليوم` : ''}`}</T>
          {made.admin ? null : <T style={{ fontSize: 12, color: C.muted, textAlign: 'center' }}>بيشتغل مرة وحدة بس، لتاجر واحد، خلال يومين</T>}
          <T weight="bold" selectable style={{ fontSize: 34, letterSpacing: 3, textAlign: 'center', writingDirection: 'ltr' }}>{made.code}</T>
          <View style={{ flexDirection: 'row', gap: 10, alignSelf: 'stretch' }}>
            <View style={{ flex: 1 }}><Button title="ابعته واتساب" onPress={() => openWa(made.phone, msg(made))} /></View>
            {Platform.OS === 'web' ? <View style={{ flex: 1 }}><Button title={copied ? 'انتسخ ✓' : 'انسخ الرسالة'} kind="secondary" onPress={() => copy(msg(made))} /></View> : null}
          </View>
        </Card>
      ) : null}

      <Card>
        <T weight="semibold" style={{ fontSize: 16 }}>آخر الأكواد</T>
        {!list ? <ActivityIndicator color={C.accent} /> : null}
        {list && list.length === 0 ? <T style={{ fontSize: 13, color: C.muted }}>لسا ما طلّعت ولا كود.</T> : null}
        {(list || []).map((c) => {
          const [label, fg, bg] = state(c);
          return (
            <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, borderTopWidth: 1, borderTopColor: '#F1F4F9' }}>
              <View style={{ flex: 1, gap: 2 }}>
                <T weight="semibold" style={{ fontSize: 15, letterSpacing: 1 }}>{'\u2066' + c.code + '\u2069'}</T>
                <T style={{ fontSize: 12, color: C.muted }}>{'\u2066' + c.phone + '\u2069'} · {dateAr(c.created_at)}{c.kind === 'admin' ? ' · إدارة' : c.shop_type ? ` · ${CODE_TYPE_NAME[c.shop_type] || ''}` : ''}</T>
              </View>
              {label === 'بستنى' ? <Small title={sureId === c.id ? 'متأكد؟' : 'ألغيه'} color={C.red} bg={C.redSoft} onPress={() => cancel(c.id, c.code)} label={`ألغي الكود ${c.code}`} /> : null}
              <T weight="medium" style={{ fontSize: 12, color: fg, backgroundColor: bg, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 99, overflow: 'hidden' }}>{label}</T>
            </View>
          );
        })}
      </Card>
    </Screen>
  );
}

// ───────────────────────── قائمة التجار
let lastQ = ''; // البحث بيضل لما يرجع من صفحة التاجر
function Shops({ back, shops, open }) {
  const [q, setQ] = useState(lastQ);
  useEffect(() => { lastQ = q; }, [q]);
  const [f, setF] = useState('all');
  const list = useMemo(() => (shops || []).filter((s) => (f === 'all' || s.status === f) && (!q || has(s.name, q) || has(s.owner_name, q) || phoneKey(s.phone).includes(phoneKey(q) || '##'))), [shops, q, f]);
  return (
    <Screen bg={C.page}>
      <Head title="التجار" sub={`${(shops || []).length} محل`} onBack={() => { lastQ = ''; back(); }} />
      <View style={{ backgroundColor: '#fff', borderRadius: 16, borderWidth: 1, borderColor: C.lineSoft, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 8 }}>
        <I d="M11 18a7 7 0 100-14 7 7 0 000 14zM21 21l-4.3-4.3" color={C.muted} />
        <TextInput value={q} onChangeText={setQ} placeholder="اسم المحل أو صاحبه أو رقمه" placeholderTextColor="#98A2B3" accessibilityLabel="دوّر على تاجر"
          style={{ flex: 1, minWidth: 0, paddingVertical: 13, fontFamily: F.regular, fontSize: 15, textAlign: 'right', color: C.ink, outlineStyle: 'none' }} />
      </View>
      <Chips items={[['all', 'الكل'], ['trial', 'تجربة'], ['active', 'شغّالين'], ['late', 'متأخرين'], ['off', 'موقوفين']]} value={f} onChange={setF} />
      {!shops ? <ActivityIndicator color={C.accent} /> : null}
      <View style={{ backgroundColor: '#fff', borderRadius: 22, paddingHorizontal: 16 }}>
        {shops && list.length === 0 ? <T style={{ fontSize: 13, color: C.muted, paddingVertical: 18 }}>ما في تجار هون.</T> : null}
        {list.map((s, i) => (
          <Pressable key={s.id} onPress={() => open(s.id)} accessibilityRole="button" accessibilityLabel={s.name}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderTopWidth: i ? 1 : 0, borderTopColor: '#F1F4F9' }}>
            <View style={{ width: 42, height: 42, borderRadius: 13, backgroundColor: C.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
              <T weight="semibold" style={{ color: C.accent, fontSize: 16, textAlign: 'center' }}>{initial(s.name)}</T>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <T weight="medium" style={{ fontSize: 15 }}>{s.name}</T>
              <T style={{ fontSize: 12, color: C.muted }}>{s.owner_name} · {'\u2066' + s.phone + '\u2069'}</T>
              <T style={{ fontSize: 12, color: C.muted }}>{TYPES[s.shop_type] || ''} · اشتغل {nDays(s.days_week)} هالأسبوع</T>
              <T style={{ fontSize: 12, color: Number(s.inv_today) ? C.green : C.muted }}>اليوم: {nInv(s.inv_today)} · {seenAgo(s.last_seen)}</T>
            </View>
            <View style={{ alignItems: 'flex-start', gap: 4 }}>
              <Badge status={s.status} />
              {Number(s.owed) > 0 ? <T style={{ fontSize: 12, color: C.red }}>عليه {money(s.owed)}</T> : null}
            </View>
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}

// ───────────────────────── نشاط المحل (عدد بس، بدون مبالغ)
function Activity({ s }) {
  const days = s.inv_days || [];
  const max = Math.max(1, ...days.map(Number));
  const names = ['أحد', 'اثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];
  const today = new Date();
  return (
    <Card>
      <T weight="semibold" style={{ fontSize: 16 }}>نشاطه</T>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Box label="فواتير اليوم" value={String(s.inv_today || 0)} />
        <Box label="هالأسبوع" value={String(s.inv_week || 0)} />
        <Box label="أصناف" value={String(s.products || 0)} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 90, paddingTop: 6 }}>
        {days.map((c, i) => {
          const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (6 - i));
          return (
            <View key={i} style={{ flex: 1, alignItems: 'center', gap: 4, justifyContent: 'flex-end', height: '100%' }}>
              <T style={{ fontSize: 10, color: C.muted }}>{Number(c) || ''}</T>
              <View style={{ width: '70%', height: Math.max(3, (Number(c) / max) * 52), borderRadius: 5, backgroundColor: i === 6 ? C.brand : Number(c) ? '#A9A9D6' : '#E6EBF4' }} />
              <T style={{ fontSize: 10, color: i === 6 ? C.accent : C.muted }}>{i === 6 ? 'اليوم' : names[d.getDay()]}</T>
            </View>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <T style={{ fontSize: 13, color: C.muted }}>آخر مرة فتح التطبيق</T>
        <T weight="medium" style={{ fontSize: 13 }}>{seenAgo(s.last_seen)}</T>
      </View>
      <T style={{ fontSize: 11, color: C.muted }}>بتشوف عدد الفواتير بس، بدون مبالغ ولا أصناف ولا زباين.</T>
    </Card>
  );
}
const Box = ({ label, value }) => (
  <View style={{ flex: 1, backgroundColor: C.page, borderRadius: 14, padding: 10, gap: 2, alignItems: 'center' }}>
    <T weight="bold" style={{ fontSize: 20 }}>{value}</T>
    <T style={{ fontSize: 11, color: C.muted }}>{label}</T>
  </View>
);

// ───────────────────────── صفحة تاجر
function ShopPage({ shop: s, back, reload }) {
  const [price, setPrice] = useState(String(Number(s.daily_price) || ''));
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState('');
  const [bills, setBills] = useState(null);
  const [at, setAt] = useState('');
  const [sure, setSure] = useState('');

  const loadBills = useCallback(async () => {
    const { data } = await supabase.from('weekly_bills').select('*').eq('shop_id', s.id).order('week_start', { ascending: false }).limit(12);
    setBills(data || []);
  }, [s.id]);
  useEffect(() => { loadBills(); }, [loadBills]);

  const update = async (patch, ok, key, place) => {
    setErr(''); setMsg(''); setBusy(key); setAt(place || ''); setSure('');
    const { error } = await supabase.from('shops').update(patch).eq('id', s.id);
    setBusy('');
    if (error) return setErr(niceError(error));
    setMsg(ok); reload();
  };
  const savePrice = () => {
    const n = Number(String(price).replace(',', '.'));
    if (!(n >= 0)) { setMsg(''); setAt('price'); return setErr('اكتب السعر رقم'); }
    update({ daily_price: n }, 'انحفظ السعر اليومي', 'price', 'price');
  };
  const extend = () => {
    const base = s.trial_until && daysLeft(s.trial_until) > 0 ? new Date(s.trial_until + 'T12:00:00') : new Date();
    base.setDate(base.getDate() + 7);
    update({ trial_until: ymd(base), status: 'trial' }, 'زدت التجربة أسبوع', 'trial', 'status');
  };
  const mark = async (b, paid) => {
    setBusy(b.id);
    const { error } = await supabase.rpc('admin_mark_bill', { p_bill: b.id, p_paid: paid });
    setBusy('');
    if (error) return setErr(niceError(error));
    loadBills(); reload();
  };

  const info = [
    ['صاحب المحل', s.owner_name], ['الجوال', s.phone], ['نوع المحل', TYPES[s.shop_type] || s.shop_type], ['العملة', s.currency === 'ILS' ? 'شيكل ₪' : s.currency],
    ['سجّل من', dateAr(s.created_at, { day: 'numeric', month: 'long', year: 'numeric' })],
    ['آخر يوم اشتغل', s.last_day ? dateAr(s.last_day) : 'لسا ما باع'], ['اشتغل هالأسبوع', nDays(s.days_week)], ['عدد الحسابات', String(s.members)],
  ];

  return (
    <Screen bg={C.page}>
      <Head title={s.name} sub={s.owner_name} onBack={back} right={<Badge status={s.status} />} />

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Button title="واتساب" onPress={() => openWa(s.phone, `مرحبا ${s.owner_name || ''}، معك إدارة معلّم.`)} /></View>
        <View style={{ flex: 1 }}><Button title="اتصال" kind="secondary" onPress={() => Linking.openURL(`tel:${s.phone}`)} /></View>
      </View>

      {!at && msg ? <Notice text={msg} kind="ok" /> : null}
      {!at && err ? <Notice text={err} /> : null}

      <Activity s={s} />

      <Card>
        <T weight="semibold" style={{ fontSize: 16 }}>السعر اليومي</T>
        <T style={{ fontSize: 12, color: C.muted }}>بينحسب بس على الأيام اللي باع فيها، وبتدفعه كل أسبوع.</T>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}><Field label={`المبلغ لليوم (₪)`} value={price} onChangeText={setPrice} placeholder="مثلاً 3" keyboardType="decimal-pad" ltr /></View>
          <View style={{ width: 110 }}><Button title="احفظ" onPress={savePrice} loading={busy === 'price'} /></View>
        </View>
        {at === 'price' && msg ? <Notice text={msg} kind="ok" /> : null}
        {at === 'price' && err ? <Notice text={err} /> : null}
      </Card>

      <Card>
        <T weight="semibold" style={{ fontSize: 16 }}>حالة الحساب</T>
        {s.status === 'trial' ? (
          <T style={{ fontSize: 13, color: C.muted }}>
            {daysLeft(s.trial_until) < 0 ? `خلصت التجربة يوم ${dateAr(s.trial_until)}` : `بالتجربة لحد ${dateAr(s.trial_until)} (ضايل ${nDays(daysLeft(s.trial_until))})`}
          </T>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {['active', 'late', 'off'].map((st) => {
            const [label, fg, bg] = STATUS[st];
            const on = s.status === st;
            return (
              <Pressable key={st} disabled={on || !!busy} onPress={() => (st !== 'active' && sure !== st ? setSure(st) : update({ status: st === 'active' && s.status === 'off' && s.trial_until && daysLeft(s.trial_until) >= 0 ? 'trial' : st }, st === 'off' ? 'انوقف الحساب، التاجر ما بقدر يستعمل التطبيق' : st === 'active' && s.status === 'off' && s.trial_until && daysLeft(s.trial_until) >= 0 ? 'رجع الحساب للتجربة، لسا ضايل منها' : `صار الحساب ${label}`, st, 'status'))}
                accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`خلّي الحساب ${label}`}
                style={{ flex: 1, minWidth: 90, paddingVertical: 11, borderRadius: 12, backgroundColor: on ? bg : '#fff', borderWidth: 1.5, borderColor: on ? fg : C.lineSoft, alignItems: 'center' }}>
                <T weight="semibold" style={{ fontSize: 13, color: on ? fg : sure === st ? C.red : C.ink, textAlign: 'center' }}>{on ? `${label} ✓` : sure === st ? 'متأكد؟ اكبس كمان' : label}</T>
              </Pressable>
            );
          })}
        </View>
        {sure === 'off' ? <T style={{ fontSize: 12, color: C.red }}>لما توقفه، التاجر وكاشيريته ما بقدروا يستعملوا التطبيق لحد ما ترجّعه.</T> : null}
        <Button title={sure === 'trial' ? 'متأكد؟ اكبس كمان مرة' : 'زيد التجربة أسبوع'} kind="secondary" onPress={() => (sure === 'trial' ? extend() : setSure('trial'))} loading={busy === 'trial'} />
        {at === 'status' && msg ? <Notice text={msg} kind="ok" /> : null}
        {at === 'status' && err ? <Notice text={err} /> : null}
      </Card>

      <Card>
        <T weight="semibold" style={{ fontSize: 16 }}>معلومات المحل</T>
        {info.map(([k, v]) => (
          <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
            <T style={{ fontSize: 13, color: C.muted }}>{k}</T>
            <T weight="medium" style={{ fontSize: 13, writingDirection: k === 'الجوال' ? 'ltr' : 'rtl' }}>{v}</T>
          </View>
        ))}
        <T style={{ fontSize: 11, color: C.muted }}>مبيعات وبضاعة وزباين المحل خاصة بالتاجر وما بتطلع هون.</T>
      </Card>

      <TempPassword title="نسي كلمة المرور؟" sub="لما التاجر يحكيلك إنه نسي كلمة المرور، تأكد إنه هو، وبعدين اعمله كلمة مرور جديدة وابعتله إياها." phone={s.phone}
        run={() => supabase.rpc('admin_reset_password', { p_shop: s.id })}
        msg={(pw) => `مرحبا ${s.owner_name || ''}، معك إدارة معلّم. كلمة المرور الجديدة لحسابك: ${pw}\nادخل فيها وغيّرها من الإعدادات ← غيّر كلمة المرور.`} />

      <Card>
        <T weight="semibold" style={{ fontSize: 16 }}>دفعاته الأسبوعية</T>
        {!bills ? <ActivityIndicator color={C.accent} /> : null}
        {bills && bills.length === 0 ? <T style={{ fontSize: 13, color: C.muted }}>لسا ما في فواتير إله.</T> : null}
        {(bills || []).map((b) => <BillRow key={b.id} b={b} busy={busy === b.id} mark={mark} />)}
      </Card>
    </Screen>
  );
}

function BillRow({ b, busy, mark, name }) {
  const end = new Date(b.week_start + 'T12:00:00'); end.setDate(end.getDate() + 6);
  const st = { paid: ['مدفوعة', C.green, C.greenSoft], pending: ['بعت إنه دفع', C.accent, C.accentSoft], unpaid: ['مش مدفوعة', '#9A3412', '#FFF7ED'], rejected: ['مرفوضة', C.red, C.redSoft] }[b.status];
  return (
    <View style={{ gap: 8, paddingVertical: 8, borderTopWidth: 1, borderTopColor: '#F1F4F9' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1, gap: 2 }}>
          {name ? <T weight="medium" style={{ fontSize: 14 }}>{name}</T> : null}
          <T style={{ fontSize: 12, color: C.muted }}>{dateAr(b.week_start)} – {dateAr(ymd(end))} · {nDays(b.days)} × {money(b.daily_price)}</T>
        </View>
        <View style={{ alignItems: 'flex-start', gap: 4 }}>
          <T weight="semibold" style={{ fontSize: 15 }}>{money(b.amount)}</T>
          <T weight="medium" style={{ fontSize: 11, color: st[1], backgroundColor: st[2], paddingHorizontal: 8, paddingVertical: 2, borderRadius: 99, overflow: 'hidden' }}>{st[0]}</T>
        </View>
      </View>
      {busy ? <ActivityIndicator color={C.accent} /> : b.status === 'paid'
        ? <Small title="رجّعها مش مدفوعة" color={C.muted} bg="#F1F4F9" onPress={() => mark(b, false)} />
        : <Small title="وصلني المبلغ ✓" color={C.green} bg={C.greenSoft} onPress={() => mark(b, true)} />}
    </View>
  );
}

// ───────────────────────── الدفعات
function Bills({ back, shops }) {
  const [f, setF] = useState('open');
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const names = useMemo(() => Object.fromEntries(shops.map((s) => [s.id, s.name])), [shops]);

  const load = useCallback(async () => {
    let q = supabase.from('weekly_bills').select('*').order('week_start', { ascending: false }).limit(100);
    q = f === 'open' ? q.neq('status', 'paid') : q.eq('status', 'paid');
    const { data } = await q;
    setList(data || []);
  }, [f]);
  useEffect(() => { load(); }, [load]);

  const lastWeek = weekStart(); lastWeek.setDate(lastWeek.getDate() - 7);
  const build = async () => {
    setErr(''); setMsg(''); setBusy('build');
    const { data, error } = await supabase.rpc('build_weekly_bills', { p_week_start: ymd(lastWeek) });
    setBusy('');
    if (error) return setErr(niceError(error));
    setMsg(data ? `طلعت ${nInv(data)} للأسبوع الماضي` : 'ما في فواتير جديدة عن الأسبوع الماضي. الفاتورة بتطلع بس للتاجر الشغّال اللي باع فيه وإله سعر يومي.');
    load();
  };
  const mark = async (b, paid) => {
    setBusy(b.id);
    const { error } = await supabase.rpc('admin_mark_bill', { p_bill: b.id, p_paid: paid });
    setBusy('');
    if (error) return setErr(niceError(error));
    load();
  };
  const total = (list || []).reduce((a, b) => a + Number(b.amount), 0);

  return (
    <Screen bg={C.page}>
      <Head title="الدفعات" sub="فواتير التجار كل أسبوع (من السبت للجمعة)" onBack={back} />
      <Card>
        <T style={{ fontSize: 13, color: C.muted }}>كل سبت اكبس هون عشان تطلع فواتير الأسبوع اللي خلص (من {dateAr(ymd(lastWeek))} لـ{dateAr(ymd(new Date(lastWeek.getFullYear(), lastWeek.getMonth(), lastWeek.getDate() + 6)))}). التاجر بيندفع بس عن الأيام اللي باع فيها.</T>
        <Button title="طلّع فواتير الأسبوع الماضي" onPress={build} loading={busy === 'build'} />
        {msg ? <Notice text={msg} kind="ok" /> : null}
        {err ? <Notice text={err} /> : null}
      </Card>
      <Chips items={[['open', 'مش مدفوعة'], ['paid', 'مدفوعة']]} value={f} onChange={setF} />
      <Card>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <T weight="semibold" style={{ fontSize: 16 }}>{f === 'open' ? 'لسا ما وصلت' : 'وصلت'}</T>
          <T weight="semibold" style={{ fontSize: 16, color: f === 'open' ? C.red : C.green }}>{money(total)}</T>
        </View>
        {!list ? <ActivityIndicator color={C.accent} /> : null}
        {list && list.length === 0 ? <T style={{ fontSize: 13, color: C.muted }}>ما في إشي هون.</T> : null}
        {(list || []).map((b) => <BillRow key={b.id} b={b} name={names[b.shop_id] || 'محل'} busy={busy === b.id} mark={mark} />)}
      </Card>
    </Screen>
  );
}

// ───────────────────────── شاشة الحساب الموقوف (للتاجر)
export function Blocked({ shop, onSignOut, adminWa }) {
  return (
    <Screen>
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: 14, paddingVertical: 40 }}>
        <View style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: C.redSoft, alignItems: 'center', justifyContent: 'center' }}>
          <I d="M12 3a9 9 0 100 18 9 9 0 000-18zM5.6 5.6l12.8 12.8" size={36} color={C.red} />
        </View>
        <T weight="semibold" style={{ fontSize: 22, textAlign: 'center' }}>الحساب موقوف مؤقتاً</T>
        <T style={{ fontSize: 14, color: C.muted, textAlign: 'center', lineHeight: 22 }}>حساب {shop.name} موقوف هلأ. بياناتك كلها محفوظة وما راح إشي.{'\n'}تواصل معنا عشان نرجّعه.</T>
      </View>
      <View style={{ gap: 10 }}>
        <Button title="تواصل معنا واتساب" onPress={() => Linking.openURL(`https://wa.me/${adminWa}?text=${encodeURIComponent(`مرحبا، أنا صاحب ${shop.name} وحسابي بمعلّم موقوف.`)}`)} />
        <Button title="تسجيل الخروج" kind="secondary" onPress={onSignOut} />
      </View>
    </Screen>
  );
}
