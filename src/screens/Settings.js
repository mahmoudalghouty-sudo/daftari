import React, { useCallback, useEffect, useState } from 'react';
import { View, Pressable, Linking, ActivityIndicator, Platform } from 'react-native';
import { C, T, Screen, BackButton, Field, Button, Notice, Svg, Path } from '../ui';
import { supabase, niceError, phoneKey, ADMIN_WHATSAPP } from '../supabase';
import { useShop, money } from '../store';
import { CurrencyPicker } from '../CurrencyPicker';
import { TYPE_NAMES } from './Auth';
import { Chips, Card, Toggle } from './Inventory';
import { waNumber } from './Debts';
import { TermsScreen } from './Terms';
import { soundOn, setSound, motionSetting, setMotion, phoneStill } from '../fx';
import { Stage } from '../stage';
import { ClothesSettings } from './ClothesTools';

const APP_LINK = 'https://mahmoudalghouty-sudo.github.io/daftari/';
const TYPES = [['market', 'سوبرماركت'], ['clothes', 'ملابس'], ['home', 'أدوات منزلية'], ['pharma', 'صيدلية'], ['tech', 'إلكترونيات'], ['other', 'غير هيك']];
const CURS = [['ILS', 'شيكل ₪'], ['USD', 'دولار $'], ['JOD', 'دينار د.أ']];
const PERMS = [
  ['discount', 'يعمل خصم', 'يقدر ينزّل من سعر الفاتورة'],
  ['debt', 'يسجّل ديون', 'يبيع على الدين ويسجّل دفعات الزباين'],
  ['stock', 'يعدّل البضاعة', 'يضيف أصناف ويغيّر الأسعار والكميات'],
  ['expense', 'يسجّل مصاريف', 'يضيف مصروف للمحل'],
  ['reports', 'يشوف الأرباح', 'يشوف الربح والمصاريف بالرئيسية'],
];
const STATUS = { trial: ['تجربة', C.accent, C.accentSoft], active: ['شغّال', C.green, C.greenSoft], late: ['متأخر', '#9A3412', '#FFF7ED'], off: ['موقوف', C.red, C.redSoft] };

const ltr = (s) => '\u2066' + (s || '') + '\u2069';
const dateAr = (s) => (s ? new Date(String(s).length === 10 ? s + 'T12:00:00' : s).toLocaleDateString('ar-JO-u-nu-latn', { day: 'numeric', month: 'long' }) : '');
const nDays = (n) => (Number(n) === 0 ? 'ولا يوم' : Number(n) === 1 ? 'يوم واحد' : Number(n) === 2 ? 'يومين' : Number(n) <= 10 ? `${n} أيام` : `${n} يوم`);
const I = ({ d, color = C.accent, size = 20 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round"><Path d={d} /></Svg>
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
const Badge = ({ label, fg, bg }) => (
  <T weight="medium" style={{ fontSize: 12, color: fg, backgroundColor: bg, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 99, overflow: 'hidden' }}>{label}</T>
);
const Row = ({ icon, title, sub, right, onPress, danger }) => (
  <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title}
    style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }}>
    <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: danger ? C.redSoft : C.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
      <I d={icon} color={danger ? C.red : C.accent} />
    </View>
    <View style={{ flex: 1, gap: 2 }}>
      <T weight="medium" style={{ fontSize: 15, color: danger ? C.red : C.ink }}>{title}</T>
      {sub ? <T style={{ fontSize: 12, color: C.muted }}>{sub}</T> : null}
    </View>
    {right}
    {danger ? null : <T style={{ color: C.muted, fontSize: 18 }}>‹</T>}
  </Pressable>
);
const Line = () => <View style={{ height: 1, backgroundColor: '#F1F4F9' }} />;

// ───────────────────────── الإعدادات
export function Settings(props) {
  const [view, setView] = useState('main');
  return <Stage k={view} depth={view === 'main' ? 0 : 1}><SettingsView {...props} view={view} setView={setView} /></Stage>;
}

function SettingsView({ close, onSignOut, view, setView }) {
  const { shop, member, isOwner, refresh } = useShop();
  const [counts, setCounts] = useState({ staff: 0, accounts: 0 });

  const load = useCallback(async () => {
    if (!isOwner) return;
    const [m, a] = await Promise.all([
      supabase.from('shop_members').select('id', { count: 'exact', head: true }).eq('shop_id', shop.id).eq('role', 'cashier').eq('active', true),
      supabase.from('payment_accounts').select('id', { count: 'exact', head: true }).eq('shop_id', shop.id),
    ]);
    setCounts({ staff: m.count || 0, accounts: a.count || 0 });
  }, [shop.id, isOwner]);
  useEffect(() => { load(); }, [load]);

  const back = () => { setView('main'); load(); refresh(); };
  if (view === 'shop') return <ShopEdit back={back} />;
  if (view === 'staff') return <Staff back={back} />;
  if (view === 'accounts') return <Accounts back={back} />;
  if (view === 'billing') return <Billing back={back} />;
  if (view === 'password') return <Password back={back} />;
  if (view === 'terms') return <TermsScreen close={back} />;

  const st = STATUS[shop.status] || STATUS.trial;
  return (
    <Screen bg={C.page}>
      <Head title="الإعدادات" onBack={close} />
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center' }}>
            <T weight="bold" style={{ color: '#fff', fontSize: 22, textAlign: 'center' }}>{shop.name.trim()[0]}</T>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <T weight="semibold" style={{ fontSize: 17 }}>{shop.name}</T>
            <T style={{ fontSize: 13, color: C.muted }}>{member ? member.name : ''} · {isOwner ? 'صاحب المحل' : 'كاشير'}</T>
          </View>
        </View>
      </Card>

      {isOwner ? (
        <View style={{ backgroundColor: '#fff', borderRadius: 22, paddingHorizontal: 16 }}>
          <Row icon="M3 9l1.5-5h15L21 9M4 9v11h16V9M9 20v-6h6v6" title="معلومات المحل" sub={shop.shop_type === 'clothes' ? 'الاسم، البيّاعين، مدة التبديل' : 'الاسم، نوع المحل، العملة'} onPress={() => setView('shop')} />
          <Line />
          <Row icon="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8zM22 21v-2a4 4 0 00-3-3.9M16 3.1a4 4 0 010 7.8" title="الكاشيرية" sub={counts.staff ? `${counts.staff === 1 ? 'كاشير واحد' : counts.staff === 2 ? 'كاشيرين' : `${counts.staff} كاشيرية`} · وصلاحياتهم` : 'ضيف حدا يبيع معك'} onPress={() => setView('staff')} />
          <Line />
          <Row icon="M3 6h18v13H3zM3 10h18M7 15h4" title="حسابات التحويل" sub={counts.accounts ? `${counts.accounts} حساب بنك أو محفظة` : 'البنوك والمحافظ اللي بتستقبل عليها'} onPress={() => setView('accounts')} />
          <Line />
          <Row icon="M12 2v20M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6" title="حسابي مع معلّم" sub="الدفعات الأسبوعية" right={<Badge label={st[0]} fg={st[1]} bg={st[2]} />} onPress={() => setView('billing')} />
        </View>
      ) : null}

      <SoundCard />

      <View style={{ backgroundColor: '#fff', borderRadius: 22, paddingHorizontal: 16 }}>
        <Row icon="M5 11h14v10H5zM8 11V7a4 4 0 018 0v4" title="غيّر كلمة المرور" onPress={() => setView('password')} />
        <Line />
        <Row icon="M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9l-6-6zM14 3v6h6M8 13h8M8 17h5" title="شروط الاستخدام" onPress={() => setView('terms')} />
        <Line />
        <Row icon="M21 12a8 8 0 01-11.6 7.1L3 21l1.9-6.4A8 8 0 1121 12z" title="تواصل مع إدارة معلّم" sub="واتساب" onPress={() => Linking.openURL(`https://wa.me/${ADMIN_WHATSAPP}?text=${encodeURIComponent(`مرحبا، أنا من ${shop.name}.`)}`)} />
        <Line />
        <Row icon="M15 4h3a2 2 0 012 2v12a2 2 0 01-2 2h-3M10 17l-5-5 5-5M5 12h11" title="تسجيل الخروج" danger onPress={onSignOut} />
      </View>
    </Screen>
  );
}

// الميزان مأجّل لمرحلة الذكاء الاصطناعي، الكود موجود بس مخفي
const SHOW_SCALE = false;

// ───────────────────────── معلومات المحل
function ShopEdit({ back }) {
  const { shop } = useShop();
  const [name, setName] = useState(shop.name);
  const [owner, setOwner] = useState(shop.owner_name || '');
  const [type, setType] = useState(shop.shop_type);
  const [cur, setCur] = useState(shop.currency);
  const [sellPack, setSellPack] = useState(!!shop.sell_pack);
  const [scale, setScale] = useState(shop.scale_mode || '');
  const [codeLen, setCodeLen] = useState(String(shop.scale_code_len || 5));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');

  async function save() {
    setErr(''); setOk('');
    if (!name.trim()) return setErr('اكتب اسم المحل');
    setBusy(true);
    const { error } = await supabase.from('shops').update({ name: name.trim(), owner_name: owner.trim(), currency: cur, sell_pack: sellPack, scale_mode: scale || null, scale_code_len: Number(codeLen) }).eq('id', shop.id);
    setBusy(false);
    if (error) return setErr(niceError(error));
    setOk('انحفظ ✓');
  }
  return (
    <Screen bg={C.page}>
      <Head title="معلومات المحل" onBack={back} />
      <Card>
        <Field label="اسم المحل" value={name} onChangeText={setName} autoCapitalize="words" />
        <Field label="اسم صاحب المحل" value={owner} onChangeText={setOwner} autoCapitalize="words" />
        <View style={{ gap: 4 }}>
          <T weight="medium" style={{ fontSize: 14 }}>رقم الجوال</T>
          <T style={{ fontSize: 15, color: C.muted }}>{ltr(shop.phone)}</T>
          <T style={{ fontSize: 12, color: C.muted }}>الرقم ما بيتغير لأنه هو اللي بتدخل فيه. لو بدك تغيره تواصل معنا.</T>
        </View>
      </Card>
      {shop.shop_type === 'clothes' ? <ClothesSettings /> : null}
      <Card title="نوع المحل">
        <T style={{ fontSize: 15 }}>{TYPE_NAMES[shop.shop_type] || 'محل'}</T>
        <T style={{ fontSize: 12, color: C.muted }}>نوع المحل بيجي مع كود التفعيل. لو بدك تغيره تواصل معنا.</T>
        {shop.shop_type === 'market' ? (
          <Pressable onPress={() => setSellPack(!sellPack)} accessibilityRole="switch" accessibilityState={{ checked: sellPack }} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 6 }}>
            <View style={{ flex: 1 }}>
              <T style={{ fontSize: 14 }}>بتبيع كراتين كاملة كمان؟</T>
              <T style={{ fontSize: 12, color: C.muted }}>شغّلها لو بتبيع جملة، بيطلعلك سعر الكرتونة وزرها بالكاشير</T>
            </View>
            <View style={{ width: 50, height: 30, borderRadius: 99, backgroundColor: sellPack ? C.brand : '#CBD3E1', justifyContent: 'center', paddingHorizontal: 3, alignItems: sellPack ? 'flex-end' : 'flex-start' }}><View style={{ width: 24, height: 24, borderRadius: 99, backgroundColor: '#fff' }} /></View>
          </Pressable>
        ) : null}
      </Card>
      <Card title="العملة">
        <CurrencyPicker value={cur} onChange={setCur} />
        {cur !== shop.currency ? <Notice kind="info" text="انتبه: تغيير العملة بغيّر الرمز بس، الأسعار القديمة ما بتتحوّل لحالها." /> : null}
      </Card>
      {SHOW_SCALE ? <Card title="ميزان بيطبع باركود">
        <T style={{ fontSize: 12, color: C.muted, marginTop: -6, lineHeight: 20 }}>إذا عندك ميزان (ملحمة، خضرة، مكسرات) بيطبع ملصق عليه باركود، الكاشير بيقرأ منه الوزن والسعر لحاله.</T>
        <Chips items={[['', 'ما عندي'], ['weight', 'الباركود فيه الوزن'], ['price', 'الباركود فيه السعر']]} value={scale} onChange={setScale} />
        {scale ? (
          <>
            <T style={{ fontSize: 13 }}>كم رقم لكود الصنف بالباركود؟</T>
            <Chips items={[['4', '4 أرقام'], ['5', '5 أرقام (الأشهر)'], ['6', '6 أرقام']]} value={codeLen} onChange={setCodeLen} />
            <T style={{ fontSize: 12, color: C.muted, lineHeight: 20 }}>بعدها بكل صنف بالوزن اكتب «رقم الصنف على الميزان». إذا مش متأكد، امسح ملصق من الميزان عند الكاشير وبنحكيلك إذا انقرأ صح.</T>
          </>
        ) : null}
      </Card> : null}
      <Notice text={err} />
      <Notice text={ok} kind="ok" />
      <Button title="احفظ" onPress={save} loading={busy} />
    </Screen>
  );
}

// ───────────────────────── الكاشيرية
function Staff({ back }) {
  const { shop } = useShop();
  const [list, setList] = useState(null);
  const [invites, setInvites] = useState([]);
  const [edit, setEdit] = useState(undefined); // undefined = القائمة، null = كاشير جديد، object = تعديل
  const load = useCallback(async () => {
    const [m, i] = await Promise.all([
      supabase.from('shop_members').select('*').eq('shop_id', shop.id).eq('role', 'cashier').order('created_at'),
      supabase.from('staff_invites').select('*').eq('shop_id', shop.id).is('used_at', null).eq('cancelled', false).gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }),
    ]);
    setList(m.data || []); setInvites(i.data || []);
  }, [shop.id]);
  useEffect(() => { load(); }, [load]);

  if (edit !== undefined) return <StaffEditor member={edit} back={() => { setEdit(undefined); load(); }} />;
  const cancel = async (id) => { await supabase.from('staff_invites').update({ cancelled: true }).eq('id', id); load(); };
  const perms = (m) => {
    const p = PERMS.filter(([k]) => m['can_' + k]).map(([, l]) => l);
    return p.length ? p.join('، ') : 'بيع بس';
  };

  return (
    <Screen bg={C.page}>
      <Head title="الكاشيرية" sub="اللي بيبيعوا معك بالمحل" onBack={back} />
      <Notice kind="info" text="كل كاشير بيدخل من جواله برقمه وكلمة مرور خاصة فيه. إنت بتحدد شو بقدر يعمل." />
      {!list ? <ActivityIndicator color={C.accent} /> : null}
      {list && list.length === 0 && invites.length === 0 ? <T style={{ fontSize: 14, color: C.muted, textAlign: 'center', paddingVertical: 16 }}>لسا ما في كاشيرية.</T> : null}

      {list && list.length ? (
        <View style={{ backgroundColor: '#fff', borderRadius: 22, paddingHorizontal: 16 }}>
          {list.map((m, i) => (
            <Pressable key={m.id} onPress={() => setEdit(m)} accessibilityRole="button" accessibilityLabel={m.name}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, borderTopWidth: i ? 1 : 0, borderTopColor: '#F1F4F9', opacity: m.active ? 1 : 0.6 }}>
              <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: C.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
                <T weight="semibold" style={{ color: C.accent, fontSize: 16, textAlign: 'center' }}>{(m.name || '؟').trim()[0]}</T>
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <T weight="medium" style={{ fontSize: 15 }}>{m.name}</T>
                <T style={{ fontSize: 12, color: C.muted }}>{perms(m)}</T>
              </View>
              {m.active ? <Badge label="شغّال" fg={C.green} bg={C.greenSoft} /> : <Badge label="موقوف" fg={C.red} bg={C.redSoft} />}
            </Pressable>
          ))}
        </View>
      ) : null}

      {invites.length ? (
        <Card title="بستنوا يسجّلوا">
          {invites.map((v) => (
            <View key={v.id} style={{ gap: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#F1F4F9' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <T weight="medium" style={{ fontSize: 14 }}>{v.name}</T>
                  <T style={{ fontSize: 12, color: C.muted }}>{ltr(v.phone)} · الكود: {v.code}</T>
                </View>
                <Pressable onPress={() => cancel(v.id)} accessibilityRole="button" accessibilityLabel={`ألغي كود ${v.name}`} style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10, backgroundColor: C.redSoft }}>
                  <T weight="semibold" style={{ fontSize: 12, color: C.red }}>ألغيه</T>
                </Pressable>
              </View>
              <Pressable onPress={() => sendCode(v, shop)} accessibilityRole="button" style={{ paddingVertical: 9, borderRadius: 10, backgroundColor: C.greenSoft, alignItems: 'center' }}>
                <T weight="semibold" style={{ fontSize: 13, color: C.green }}>ابعتله الكود واتساب</T>
              </Pressable>
            </View>
          ))}
        </Card>
      ) : null}

      <Button title="+ كاشير جديد" onPress={() => setEdit(null)} />
    </Screen>
  );
}

const codeMsg = (v, shop) => `أهلاً ${v.name} 👋\nصاحب محل ${shop.name} ضافك كاشير على تطبيق معلّم.\nكود التسجيل تبعك: ${v.code}\n\n1) افتح الرابط: ${APP_LINK}\n2) اكبس "حساب جديد"\n3) اكتب رقم جوالك نفسه والكود، واختار كلمة مرور\nالكود بيضل شغّال 3 أيام.`;
const sendCode = (v, shop) => Linking.openURL(`https://wa.me/${waNumber(v.phone)}?text=${encodeURIComponent(codeMsg(v, shop))}`);

function StaffEditor({ member, back }) {
  const { shop } = useShop();
  const isNew = !member;
  const [name, setName] = useState(member ? member.name : '');
  const [phone, setPhone] = useState(member ? member.phone || '' : '');
  const [sureOff, setSureOff] = useState(false);
  const [p, setP] = useState(() => Object.fromEntries(PERMS.map(([k]) => [k, member ? !!member['can_' + k] : false])));
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [made, setMade] = useState(null);
  const [copied, setCopied] = useState(false);

  async function create() {
    setErr('');
    if (!name.trim()) return setErr('اكتب اسم الكاشير');
    if (phoneKey(phone).length < 9) return setErr('اكتب رقم جوال الكاشير كامل');
    setBusy('save');
    const { data, error } = await supabase.rpc('new_staff_code', {
      p_shop: shop.id, p_name: name.trim(), p_phone: phone.trim(),
      p_discount: p.discount, p_debt: p.debt, p_stock: p.stock, p_reports: p.reports, p_expense: p.expense,
    });
    setBusy('');
    if (error) return setErr(niceError(error));
    setMade({ code: data, name: name.trim(), phone: phone.trim() });
  }
  async function save(patch, key) {
    setErr(''); setBusy(key);
    const { error } = await supabase.from('shop_members').update(patch).eq('id', member.id);
    setBusy('');
    if (error) return setErr(niceError(error));
    back();
  }
  const copy = async (text) => { try { await navigator.clipboard.writeText(text); setCopied(true); } catch (e) {} };

  if (made) {
    return (
      <Screen bg={C.page}>
        <Head title="الكود جاهز" sub={`لـ ${made.name}`} onBack={back} />
        <Card>
          <View style={{ alignItems: 'center', gap: 10, paddingVertical: 8 }}>
            <T style={{ fontSize: 13, color: C.muted, textAlign: 'center' }}>كود التسجيل لرقم {ltr(made.phone)}</T>
            <T weight="bold" selectable style={{ fontSize: 34, letterSpacing: 3, textAlign: 'center', writingDirection: 'ltr' }}>{made.code}</T>
            <T style={{ fontSize: 12, color: C.muted, textAlign: 'center' }}>بيضل شغّال 3 أيام، وبيشتغل على رقمه بس.</T>
          </View>
          <Button title="ابعتله الكود واتساب" onPress={() => sendCode(made, shop)} />
          {Platform.OS === 'web' ? <Button title={copied ? 'انتسخ ✓' : 'انسخ الرسالة'} kind="secondary" onPress={() => copy(codeMsg(made, shop))} /> : null}
        </Card>
        <Notice kind="info" text={'الكاشير بيفتح الرابط، بيكبس "حساب جديد"، وبيكتب رقمه والكود. بعدها بيطلع عندك بقائمة الكاشيرية.'} />
        <Button title="تمام" kind="secondary" onPress={back} />
      </Screen>
    );
  }

  return (
    <Screen bg={C.page}>
      <Head title={isNew ? 'كاشير جديد' : member.name} sub={isNew ? 'بنطلعله كود يسجّل فيه' : ltr(member.phone)} onBack={back} />
      {isNew ? (
        <Card>
          <Field label="اسم الكاشير" value={name} onChangeText={setName} placeholder="مثلاً: أحمد" autoCapitalize="words" />
          <Field label="رقم جواله" value={phone} onChangeText={setPhone} placeholder="059x xxx xxx" ltr keyboardType="phone-pad" />
        </Card>
      ) : null}
      <Card title="شو بقدر يعمل؟">
        <T style={{ fontSize: 12, color: C.muted, marginTop: -6 }}>البيع مسموح دايماً. الباقي إنت بتقرر.</T>
        {PERMS.map(([k, label, sub]) => (
          <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1, gap: 2 }}>
              <T weight="medium" style={{ fontSize: 14 }}>{label}</T>
              <T style={{ fontSize: 12, color: C.muted }}>{sub}</T>
            </View>
            <Toggle on={p[k]} label={label} onPress={() => setP({ ...p, [k]: !p[k] })} />
          </View>
        ))}
      </Card>
      <Notice text={err} />
      {isNew ? <Button title="طلّع كود للكاشير" onPress={create} loading={busy === 'save'} /> : (
        <>
          <Button title="احفظ الصلاحيات" loading={busy === 'save'} onPress={() => save(Object.fromEntries(PERMS.map(([k]) => ['can_' + k, p[k]])), 'save')} />
          {member.active
            ? <Button title={sureOff ? 'متأكد؟ اكبس كمان مرة' : 'وقّف هاد الكاشير'} kind="danger" loading={busy === 'off'} onPress={() => (sureOff ? save({ active: false }, 'off') : setSureOff(true))} />
            : <Button title="رجّعه يشتغل" kind="secondary" loading={busy === 'on'} onPress={() => save({ active: true }, 'on')} />}
          {member.active ? <T style={{ fontSize: 12, color: C.muted, textAlign: 'center' }}>لما توقفه ما بقدر يدخل على المحل، بس كل اللي باعه بيضل محفوظ.</T> : null}
          {member.active ? <TempPassword title="نسي كلمة المرور؟" sub="بنعمله كلمة مرور جديدة من 6 أرقام وبتبعتله إياها." phone={member.phone}
            run={() => supabase.rpc('reset_staff_password', { p_member: member.id })}
            msg={(pw) => `مرحبا ${member.name}، كلمة المرور الجديدة لتطبيق معلّم (${shop.name}): ${pw}\nادخل فيها وغيّرها من الإعدادات.`} /> : null}
        </>
      )}
    </Screen>
  );
}


// كلمة مرور مؤقتة: كبستين، وبعدها بتبين الكلمة وزر واتساب
export function TempPassword({ title, sub, run, phone, msg }) {
  const [step, setStep] = React.useState(0);
  const [pw, setPw] = React.useState('');
  const [err, setErr] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  async function go() {
    if (step === 0) return setStep(1);
    setErr(''); setBusy(true);
    const { data, error } = await run();
    setBusy(false);
    if (error) return setErr(niceError(error));
    setPw(data); setStep(2);
  }
  return (
    <View style={{ backgroundColor: '#fff', borderRadius: 22, padding: 18, gap: 12 }}>
      <T weight="semibold" style={{ fontSize: 16 }}>{title}</T>
      {step < 2 ? <T style={{ fontSize: 12, color: C.muted, lineHeight: 20 }}>{sub}</T> : null}
      {step === 2 ? (
        <>
          <View style={{ alignItems: 'center', gap: 6, paddingVertical: 6 }}>
            <T style={{ fontSize: 13, color: C.muted }}>كلمة المرور الجديدة</T>
            <T weight="bold" selectable style={{ fontSize: 34, letterSpacing: 4, writingDirection: 'ltr' }}>{pw}</T>
            <T style={{ fontSize: 12, color: C.muted, textAlign: 'center' }}>الكلمة القديمة ما عادت تشتغل. خلّيه يغيّرها من الإعدادات بعد ما يدخل.</T>
          </View>
          {phone ? <Button title="ابعتها واتساب" onPress={() => Linking.openURL(`https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(msg(pw))}`)} /> : null}
        </>
      ) : (
        <Button title={step === 1 ? 'متأكد؟ اكبس كمان مرة' : 'اعمل كلمة مرور جديدة'} kind={step === 1 ? 'primary' : 'secondary'} onPress={go} loading={busy} />
      )}
      <Notice text={err} />
    </View>
  );
}

// ───────────────────────── حسابات التحويل
function Accounts({ back }) {
  const { shop, refresh } = useShop();
  const [list, setList] = useState(null);
  const [edit, setEdit] = useState(undefined);
  const load = useCallback(async () => {
    const { data } = await supabase.from('payment_accounts').select('*').eq('shop_id', shop.id).order('created_at');
    setList(data || []);
  }, [shop.id]);
  useEffect(() => { load(); }, [load]);
  if (edit !== undefined) return <AccountEditor acc={edit} back={() => { setEdit(undefined); load(); refresh(); }} />;
  return (
    <Screen bg={C.page}>
      <Head title="حسابات التحويل" sub="بتطلع بالكاشير لما الزبون يدفع تحويل" onBack={back} />
      {!list ? <ActivityIndicator color={C.accent} /> : null}
      {list && list.length === 0 ? <T style={{ fontSize: 14, color: C.muted, textAlign: 'center', paddingVertical: 16 }}>لسا ما ضفت ولا حساب.</T> : null}
      {list && list.length ? (
        <View style={{ backgroundColor: '#fff', borderRadius: 22, paddingHorizontal: 16 }}>
          {list.map((a, i) => (
            <View key={a.id}>
              {i ? <Line /> : null}
              <Row icon={a.kind === 'wallet' ? 'M5 7h14a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V7zM16 13h2M3 9l12-5 2 3' : 'M3 21h18M5 21V10M19 21V10M9 21v-7M15 21v-7M2 10l10-6 10 6z'}
                title={a.label} sub={`${a.kind === 'wallet' ? 'محفظة' : 'بنك'}${a.number ? ' · ' + ltr(a.number) : ''}`} onPress={() => setEdit(a)} />
            </View>
          ))}
        </View>
      ) : null}
      <Button title="+ حساب جديد" onPress={() => setEdit(null)} />
    </Screen>
  );
}

function AccountEditor({ acc, back }) {
  const { shop } = useShop();
  const [kind, setKind] = useState(acc ? acc.kind : 'bank');
  const [label, setLabel] = useState(acc ? acc.label : '');
  const [number, setNumber] = useState(acc ? acc.number || '' : '');
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [sure, setSure] = useState(false);
  async function save() {
    setErr('');
    if (!label.trim()) return setErr(kind === 'bank' ? 'اكتب اسم البنك' : 'اكتب اسم المحفظة');
    setBusy('save');
    const row = { shop_id: shop.id, kind, label: label.trim(), number: number.trim() || null };
    const { error } = acc ? await supabase.from('payment_accounts').update(row).eq('id', acc.id) : await supabase.from('payment_accounts').insert(row);
    setBusy('');
    if (error) return setErr(niceError(error));
    back();
  }
  async function remove() {
    if (!sure) return setSure(true);
    setBusy('del');
    const { error } = await supabase.from('payment_accounts').delete().eq('id', acc.id);
    setBusy('');
    if (error) return setErr(niceError(error));
    back();
  }
  return (
    <Screen bg={C.page}>
      <Head title={acc ? 'تعديل الحساب' : 'حساب جديد'} onBack={back} />
      <Card title="شو نوعه؟">
        <Chips items={[['bank', 'بنك'], ['wallet', 'محفظة إلكترونية']]} value={kind} onChange={setKind} />
      </Card>
      <Card>
        <Field label={kind === 'bank' ? 'اسم البنك' : 'اسم المحفظة'} value={label} onChangeText={setLabel} placeholder={kind === 'bank' ? 'مثلاً: بنك فلسطين' : 'مثلاً: جوال باي'} autoCapitalize="words" />
        <Field label="رقم الحساب أو الجوال (اختياري)" value={number} onChangeText={setNumber} placeholder="عشان تعرف وين وصلت المصاري" ltr />
      </Card>
      <Notice text={err} />
      <Button title="احفظ" onPress={save} loading={busy === 'save'} />
      {acc ? <Button title={sure ? 'متأكد؟ اكبس مرة تانية للمسح' : 'امسح الحساب'} kind="secondary" onPress={remove} loading={busy === 'del'} /> : null}
      {acc && sure ? <T style={{ fontSize: 12, color: C.muted, textAlign: 'center' }}>المبيعات القديمة اللي على هاد الحساب بتضل محفوظة.</T> : null}
    </Screen>
  );
}

// ───────────────────────── حسابي مع معلّم
function Billing({ back }) {
  const { shop } = useShop();
  const [bills, setBills] = useState(null);
  const [week, setWeek] = useState(null);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const load = useCallback(async () => {
    const [b, w] = await Promise.all([
      supabase.from('weekly_bills').select('*').eq('shop_id', shop.id).order('week_start', { ascending: false }).limit(12),
      supabase.rpc('my_week', { p_shop: shop.id }),
    ]);
    setBills(b.data || []); if (!w.error) setWeek(w.data);
  }, [shop.id]);
  useEffect(() => { load(); }, [load]);

  const st = STATUS[shop.status] || STATUS.trial;
  const price = Number(shop.daily_price || 0);
  const trialLeft = shop.trial_until ? Math.ceil((new Date(shop.trial_until + 'T23:59:59') - new Date()) / 86400000) : 0;
  const owed = (bills || []).filter((b) => b.status !== 'paid').reduce((a, b) => a + Number(b.amount), 0);

  async function paid(b) {
    setErr(''); setBusy(b.id);
    const { error } = await supabase.from('weekly_bills').update({ status: 'pending' }).eq('id', b.id);
    setBusy('');
    if (error) return setErr(niceError(error));
    Linking.openURL(`https://wa.me/${ADMIN_WHATSAPP}?text=${encodeURIComponent(`مرحبا، أنا صاحب ${shop.name}. دفعت فاتورة تطبيق معلّم ${money(b.amount)} عن أسبوع ${dateAr(b.week_start)}.`)}`);
    load();
  }

  return (
    <Screen bg={C.page}>
      <Head title="حسابي مع معلّم" sub="بتدفع بس عن الأيام اللي بعت فيها" onBack={back} />
      <View style={{ backgroundColor: C.brand, borderRadius: 24, padding: 20, gap: 10 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <T style={{ fontSize: 14, color: '#D9D9EC' }}>حالة الحساب</T>
          <Badge label={st[0]} fg={st[1]} bg={st[2]} />
        </View>
        {shop.status === 'trial' ? (
          <T weight="semibold" style={{ fontSize: 20, color: '#fff' }}>{trialLeft > 0 ? `بالتجربة المجانية · ضايل ${nDays(trialLeft)}` : 'خلصت التجربة المجانية'}</T>
        ) : (
          <T weight="semibold" style={{ fontSize: 20, color: '#fff' }}>{owed > 0 ? `عليك ${money(owed)}` : 'ما عليك إشي ✓'}</T>
        )}
        <T style={{ fontSize: 13, color: '#D9D9EC' }}>
          {price > 0 ? `السعر ${money(price)} عن كل يوم بتبيع فيه` : 'السعر اليومي بتتفق عليه مع إدارة معلّم'}
          {week ? (Number(week.days) > 0 ? ` · هالأسبوع بعت ${nDays(week.days)}` : ' · هالأسبوع لسا ما بعت') : ''}
          {week && price > 0 && shop.status !== 'trial' ? ` = ${money(week.days * price)}` : ''}
        </T>
      </View>

      <Card title="الفواتير الأسبوعية">
        {!bills ? <ActivityIndicator color={C.accent} /> : null}
        {bills && bills.length === 0 ? <T style={{ fontSize: 13, color: C.muted }}>لسا ما في فواتير. أول فاتورة بتطلع بعد ما تخلص التجربة.</T> : null}
        {(bills || []).map((b) => {
          const end = new Date(b.week_start + 'T12:00:00'); end.setDate(end.getDate() + 6);
          const s = { paid: ['مدفوعة ✓', C.green, C.greenSoft], pending: ['بستنى تأكيد الإدارة', C.accent, C.accentSoft], unpaid: ['مش مدفوعة', '#9A3412', '#FFF7ED'], rejected: ['ما وصلت، تواصل معنا', C.red, C.redSoft] }[b.status];
          return (
            <View key={b.id} style={{ gap: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#F1F4F9' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <T weight="medium" style={{ fontSize: 14 }}>{dateAr(b.week_start)} – {dateAr(end.toISOString().slice(0, 10))}</T>
                  <T style={{ fontSize: 12, color: C.muted }}>{nDays(b.days)} × {money(b.daily_price)}</T>
                </View>
                <View style={{ alignItems: 'flex-start', gap: 4 }}>
                  <T weight="semibold" style={{ fontSize: 15 }}>{money(b.amount)}</T>
                  <Badge label={s[0]} fg={s[1]} bg={s[2]} />
                </View>
              </View>
              {b.status === 'unpaid' || b.status === 'rejected' ? (
                busy === b.id ? <ActivityIndicator color={C.accent} /> : (
                  <Pressable onPress={() => paid(b)} accessibilityRole="button" style={{ paddingVertical: 10, borderRadius: 12, backgroundColor: C.greenSoft, alignItems: 'center' }}>
                    <T weight="semibold" style={{ fontSize: 13, color: C.green }}>دفعتها، بلّغ الإدارة</T>
                  </Pressable>
                )
              ) : null}
            </View>
          );
        })}
      </Card>
      <Notice text={err} />
      <Notice kind="info" text="بتحوّل المبلغ لإدارة معلّم، وبعدها بتكبس «دفعتها». الإدارة بتأكد لما توصلها المصاري." />
    </Screen>
  );
}

// ───────────────────────── كلمة المرور
function Password({ back }) {
  const [p0, setP0] = useState('');
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');
  async function save() {
    setErr(''); setOk('');
    if (!p0) return setErr('اكتب كلمة المرور الحالية');
    if (p1.length < 6) return setErr('كلمة المرور لازم تكون 6 أحرف أو أكتر');
    if (p1 !== p2) return setErr('كلمتين المرور مش متطابقات');
    setBusy(true);
    // لازم يعرف الحالية: عشان اللي بيمسك التلفون وهو مفتوح ما ياخد الحساب
    const { data: u } = await supabase.auth.getUser();
    const chk = u && u.user ? await supabase.auth.signInWithPassword({ email: u.user.email, password: p0 }) : { error: new Error('network') };
    if (chk.error) { setBusy(false); return setErr(/Invalid login credentials/i.test(chk.error.message || '') ? 'كلمة المرور الحالية غلط' : niceError(chk.error)); }
    const { error } = await supabase.auth.updateUser({ password: p1 });
    setBusy(false);
    if (error) return setErr(niceError(error));
    setP1(''); setP2(''); setOk('تغيرت كلمة المرور ✓ المرة الجاية ادخل فيها.');
  }
  return (
    <Screen bg={C.page}>
      <Head title="غيّر كلمة المرور" onBack={back} />
      <Card>
        <Field label="كلمة المرور الحالية" value={p0} onChangeText={setP0} secure />
        <Field label="كلمة المرور الجديدة" value={p1} onChangeText={setP1} secure />
        <Field label="أكّدها" value={p2} onChangeText={setP2} placeholder="اكتبها مرة تانية" secure />
      </Card>
      <Notice text={err} />
      <Notice text={ok} kind="ok" />
      <Button title="احفظ" onPress={save} loading={busy} />
    </Screen>
  );
}

function SoundCard() {
  const [on, setOn] = useState(soundOn());
  const [mv, setMv] = useState(motionSetting());
  return (
    <Card title="الصوت والحركة">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <T style={{ fontSize: 14 }}>أصوات التطبيق</T>
          <T style={{ fontSize: 12, color: C.muted }}>رنّة لكل صنف، وختم بآخر البيعة</T>
        </View>
        <Toggle on={on} label="أصوات التطبيق" onPress={() => { setSound(!on); setOn(!on); }} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <T style={{ fontSize: 14 }}>حركات التطبيق</T>
          <T style={{ fontSize: 12, color: C.muted }}>{phoneStill() && !mv ? 'تلفونك موقّف الحركات. شغّلها من هون لمعلّم بس' : 'طفّيها إذا التلفون بطيء'}</T>
        </View>
        <Toggle on={mv} label="حركات التطبيق" onPress={() => { setMotion(!mv); setMv(!mv); }} />
      </View>
    </Card>
  );
}
