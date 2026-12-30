import { CurrencyPicker } from '../CurrencyPicker';
import React, { useEffect, useState } from 'react';
import { View, Pressable, Linking } from 'react-native';
import { C, T, Screen, BackButton, Title, Steps, Field, Button, LinkText, Notice, Svg, Path } from '../ui';
import { Logo } from '../Logo';
import { supabase, phoneKey, phoneToLogin, niceError, ADMIN_WHATSAPP } from '../supabase';
import { AgreeBox } from './Terms';
import { fixCode, latin } from '../text';

function openWhatsApp(text) {
  const base = ADMIN_WHATSAPP ? `https://wa.me/${ADMIN_WHATSAPP}` : 'https://wa.me/';
  Linking.openURL(`${base}?text=${encodeURIComponent(text)}`);
}

const Icon = ({ d, size = 20, color = C.accent }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><Path d={d} /></Svg>
);

export function Welcome({ go }) {
  const feats = [
    ['M4 3h16v18H4zM8 7h8M8 11h2M14 11h2M8 15h2M14 15h2', 'بيع أسرع بالكاشير'],
    ['M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8', 'بضاعتك تحت عينك دايماً'],
    ['M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9l-6-6zM14 3v6h6M8 13h8', 'ديونك مسجّلة وما بتضيع'],
  ];
  return (
    <Screen narrow footer={<><Button title="حساب جديد" onPress={() => go('signup')} /><Button title="عندي حساب" kind="ghost" onPress={() => go('login')} /></>}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, paddingVertical: 24 }}>
        <Logo size={104} />
        <View style={{ gap: 8 }}>
          <T weight="bold" style={{ fontSize: 40, lineHeight: 62, textAlign: 'center' }}>معلّم</T>
          <T weight="semibold" style={{ fontSize: 15, color: C.accent, textAlign: 'center' }}>كاشير ومحاسب محلك</T>
        </View>
        <T style={{ fontSize: 16, color: C.muted, textAlign: 'center', lineHeight: 26 }}>حسابات محلك كلها بمكان واحد،{'\n'}سهلة وواضحة</T>
      </View>
      <View style={{ backgroundColor: C.page, borderRadius: 22, padding: 18, gap: 14 }}>
        {feats.map(([d, t]) => (
          <View key={t} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: C.accentSoft, alignItems: 'center', justifyContent: 'center' }}><Icon d={d} /></View>
            <T style={{ fontSize: 15, flex: 1 }}>{t}</T>
          </View>
        ))}
      </View>
    </Screen>
  );
}

const BLOCKED = 'حسابك مش مربوط بمحل هلأ. لو إنت كاشير، صاحب المحل وقّف حسابك؛ احكي معه.';
export function Login({ go, blocked }) {
  const [phone, setPhone] = useState('');
  const [pass, setPass] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (blocked && Date.now() - blocked < 60000) setErr(BLOCKED); }, [blocked]);

  async function submit() {
    setErr('');
    if (phoneKey(phone).length < 9) return setErr('اكتب رقم جوالك كامل');
    if (!pass) return setErr('اكتب كلمة المرور');
    setBusy(true);
    const { data, error } = await supabase.auth.signInWithPassword({ email: phoneToLogin(phone), password: pass });
    if (error) { setBusy(false); return setErr(niceError(error)); }
    // حساب بدون محل شغّال (مثلاً كاشير صاحب المحل وقّفه)
    const { data: m } = await supabase.from('shop_members').select('id').eq('user_id', data.user.id).eq('active', true).limit(1);
    const { data: adm } = (!m || !m.length) ? await supabase.from('admins').select('user_id').eq('user_id', data.user.id).limit(1) : { data: null };
    setBusy(false);
    if ((!m || !m.length) && !(adm && adm.length)) {
      await supabase.auth.signOut();
      setErr(BLOCKED);
    }
  }

  return (
    <Screen narrow>
      <View style={{ flexDirection: 'row' }}><BackButton onPress={() => go('welcome')} /></View>
      <Title title="أهلاً فيك من جديد" sub="ادخل برقم جوالك وكلمة المرور" />
      <View style={{ gap: 14 }}>
        <Field label="رقم الجوال" value={phone} onChangeText={setPhone} placeholder="059x xxx xxx" ltr keyboardType="phone-pad" />
        <Field label="كلمة المرور" value={pass} onChangeText={setPass} secure />
        <View style={{ alignItems: 'flex-start' }}>
          <LinkText title="نسيت كلمة المرور؟" onPress={() => openWhatsApp(`مرحبا، نسيت كلمة المرور تبعت تطبيق معلّم. رقمي: ${phone}`)} />
        </View>
        <Notice text={err} />
      </View>
      <View style={{ marginTop: 'auto', gap: 8, alignItems: 'center' }}>
        <View style={{ alignSelf: 'stretch' }}><Button title="دخول" onPress={submit} loading={busy} /></View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <T style={{ fontSize: 14, color: C.muted }}>ما عندك حساب؟</T>
          <LinkText title="حساب جديد" onPress={() => go('signup')} />
        </View>
      </View>
    </Screen>
  );
}

export function Signup({ go, draft, setDraft, onRegistered }) {
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(draft.password || '');
  const set = (k) => (v) => setDraft({ ...draft, [k]: v });

  async function next() {
    setErr('');
    if (phoneKey(draft.phone).length < 9) return setErr('اكتب رقم جوالك كامل');
    if (!draft.code || draft.code.trim().length < 6) return setErr('اكتب كود التفعيل');
    if ((draft.password || '').length < 6) return setErr('كلمة المرور لازم تكون 6 أحرف أو أكتر');
    if (draft.password !== confirm) return setErr('كلمتين المرور مش متطابقات');
    if (!draft.agree) return setErr('لازم توافق على شروط الاستخدام');
    setBusy(true);
    const { data: info, error } = await supabase.rpc('code_info', { p_code: fixCode(draft.code), p_phone: draft.phone });
    setBusy(false);
    if (error) return setErr(niceError(error));
    const data = info && info.status;
    const msg = { wrong: 'الكود مش صحيح أو مش لهاد الرقم', used: 'الكود انستخدم من قبل', expired: 'الكود انتهت مدته، اطلب كود جديد' }[data];
    if (msg) return setErr(msg);
    if (data === 'staff') return joinAsCashier();
    if (data === 'admin') return joinAsAdmin();
    setDraft({ ...draft, codeType: info.shop_type || null, shopType: info.shop_type || draft.shopType });
    go('shopInfo');
  }

  // كود إدارة: حساب بدون محل، بيفتح على لوحة التحكم
  async function joinAsAdmin() {
    setBusy(true);
    try {
      const email = phoneToLogin(draft.phone);
      let { data, error } = await supabase.auth.signUp({ email, password: draft.password });
      if (error && /already registered|already exists/i.test(error.message)) {
        ({ data, error } = await supabase.auth.signInWithPassword({ email, password: draft.password }));
      }
      if (error) throw error;
      if (!data.session) throw new Error('Email not confirmed');
      const { error: e2 } = await supabase.rpc('join_admin', { p_code: fixCode(draft.code), p_phone: draft.phone });
      if (e2) throw e2;
      await onRegistered();
    } catch (e) {
      setErr(niceError(e));
    } finally {
      setBusy(false);
    }
  }

  // كود كاشير: بنعمل الحساب وبنربطه بالمحل على طول
  async function joinAsCashier() {
    setBusy(true);
    try {
      const email = phoneToLogin(draft.phone);
      let { data, error } = await supabase.auth.signUp({ email, password: draft.password });
      if (error && /already registered|already exists/i.test(error.message)) {
        ({ data, error } = await supabase.auth.signInWithPassword({ email, password: draft.password }));
      }
      if (error) throw error;
      if (!data.session) throw new Error('Email not confirmed');
      const { error: e2 } = await supabase.rpc('join_shop', { p_code: fixCode(draft.code), p_phone: draft.phone });
      if (e2) throw e2;
      await onRegistered();
      go('ready');
    } catch (e) {
      setErr(niceError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen narrow>
      <View style={{ flexDirection: 'row' }}><BackButton onPress={() => go('welcome')} /></View>
      <Title title="حساب جديد" sub="بتحتاج كود من إدارة معلّم، أو من صاحب المحل لو إنت كاشير" />
      <View style={{ gap: 14 }}>
        <Field label="رقم الجوال" value={draft.phone} onChangeText={set('phone')} placeholder="059x xxx xxx" ltr keyboardType="phone-pad" />
        <View style={{ gap: 4 }}>
          <Field label="كود التفعيل" value={draft.code} onChangeText={(v) => set('code')(latin(v).toUpperCase())} placeholder="K4R-82M" ltr autoCapitalize="characters" />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <T style={{ fontSize: 13, color: C.muted }}>ما عندك كود؟</T>
            <LinkText title="تواصل معنا" color={C.green} onPress={() => openWhatsApp(`مرحبا، بدي كود تفعيل لتطبيق معلّم. رقمي: ${draft.phone || ''}`)} />
          </View>
        </View>
        <Field label="كلمة المرور" value={draft.password} onChangeText={set('password')} secure />
        <Field label="أكّد كلمة المرور" value={confirm} onChangeText={setConfirm} placeholder="اكتبها مرة تانية" secure />
        <AgreeBox on={!!draft.agree} toggle={() => setDraft({ ...draft, agree: !draft.agree })} openTerms={() => go('terms')} />
        <Notice text={err} />
      </View>
      <View style={{ marginTop: 'auto' }}><Button title="كمّل" onPress={next} loading={busy} /></View>
    </Screen>
  );
}

export function ShopInfo({ go, draft, setDraft }) {
  const [err, setErr] = useState('');
  const set = (k) => (v) => setDraft({ ...draft, [k]: v });
  function next() {
    if (!(draft.shopName || '').trim()) return setErr('اكتب اسم المحل');
    if (!(draft.ownerName || '').trim()) return setErr('اكتب اسم صاحب المحل');
    go(draft.codeType ? 'currency' : 'shopType');
  }
  return (
    <Screen narrow>
      <Steps n={1} of={draft.codeType ? 2 : 3} onBack={() => go('signup')} />
      <Title title="عرّفنا على محلك" sub="الاسم رح يطلع على الفواتير" />
      {draft.codeType ? <CodeTypeCard type={draft.codeType} /> : null}
      <View style={{ gap: 14 }}>
        <Field label="اسم المحل" value={draft.shopName} onChangeText={set('shopName')} placeholder="مثلاً: سوبرماركت الأمل" autoCapitalize="words" />
        <Field label="اسم صاحب المحل" value={draft.ownerName} onChangeText={set('ownerName')} placeholder="اسمك الكامل" autoCapitalize="words" />
        <Notice text={err} />
      </View>
      <View style={{ marginTop: 'auto' }}><Button title="كمّل" onPress={next} /></View>
    </Screen>
  );
}

export const TYPE_NAMES = { market: 'سوبرماركت', clothes: 'ملابس وأحذية', food: 'مطعم أو كافيه', pharma: 'صيدلية', home: 'أدوات منزلية', tech: 'إلكترونيات', other: 'محل' };
function CodeTypeCard({ type }) {
  const d = (TYPES.find((t) => t[0] === type) || TYPES[0])[2];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.greenSoft, borderRadius: 16, padding: 12 }}>
      <View style={{ width: 44, height: 44, borderRadius: 13, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}><Icon d={d} size={22} color={C.green} /></View>
      <View style={{ flex: 1 }}>
        <T weight="bold" style={{ fontSize: 15, color: '#166534' }}>الكود شغّال · {TYPE_NAMES[type] || ''}</T>
        <T style={{ fontSize: 12, color: '#166534' }}>التطبيق رح يفتحلك بأدوات {TYPE_NAMES[type] || 'محلك'}</T>
      </View>
    </View>
  );
}

const TYPES = [
  ['market', 'سوبرماركت', 'M3 4h2l2 11h11l2-8H6M9 20a1 1 0 100-2 1 1 0 000 2zM17 20a1 1 0 100-2 1 1 0 000 2z'],
  ['clothes', 'ملابس', 'M8 3l-5 3 2 5 3-1v11h8V10l3 1 2-5-5-3a4 4 0 01-8 0z'],
  ['home', 'أدوات منزلية', 'M3 10l9-7 9 7v10a1 1 0 01-1 1H4a1 1 0 01-1-1zM9 21v-6h6v6'],
  ['pharma', 'صيدلية', 'M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7z'],
  ['food', 'مطعم أو كافيه', 'M7 3v8a2 2 0 002 2v8M5 3v5M9 3v5M17 21V3c-2 0-3 3-3 7h3'],
  ['tech', 'إلكترونيات', 'M7 2h10a1 1 0 011 1v18a1 1 0 01-1 1H7a1 1 0 01-1-1V3a1 1 0 011-1zM11 18h2'],
  ['other', 'غير هيك', 'M5 12h.01M12 12h.01M19 12h.01'],
];

export function ShopType({ go, draft, setDraft }) {
  const pick = draft.shopType || 'market';
  return (
    <Screen narrow>
      <Steps n={2} onBack={() => go('shopInfo')} />
      <Title title="شو نوع محلك؟" sub="عشان نزبطلك التطبيق على قد محلك" />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {TYPES.filter((t) => ['market', 'clothes'].includes(t[0])).map(([id, label, d]) => {
          const on = id === pick;
          return (
            <Pressable key={id} onPress={() => setDraft({ ...draft, shopType: id })} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: on }}
              style={{ width: '48%', flexGrow: 1, height: 104, borderRadius: 18, borderWidth: on ? 2 : 1, borderColor: on ? C.accent : C.lineSoft, backgroundColor: on ? C.accentTint : C.bg, alignItems: 'center', justifyContent: 'center', gap: 10 }}>
              <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: on ? C.brand : C.accentSoft, alignItems: 'center', justifyContent: 'center' }}><Icon d={d} size={22} color={on ? '#fff' : C.accent} /></View>
              <T weight="medium" style={{ fontSize: 14, textAlign: 'center' }}>{label}</T>
            </Pressable>
          );
        })}
      </View>
      <View style={{ marginTop: 'auto' }}><Button title="كمّل" onPress={() => { if (!draft.shopType) setDraft({ ...draft, shopType: 'market' }); go('currency'); }} /></View>
    </Screen>
  );
}

export function Currency({ go, draft, setDraft, onRegistered }) {
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const cur = draft.currency || 'ILS';

  async function finish() {
    setErr('');
    setBusy(true);
    try {
      const email = phoneToLogin(draft.phone);
      let { data, error } = await supabase.auth.signUp({ email, password: draft.password });
      if (error && /already registered|already exists/i.test(error.message)) {
        ({ data, error } = await supabase.auth.signInWithPassword({ email, password: draft.password }));
      }
      if (error) throw error;
      if (!data.session) throw new Error('Email not confirmed');
      const { error: e2 } = await supabase.rpc('register_shop', {
        p_code: fixCode(draft.code), p_phone: draft.phone, p_shop_name: draft.shopName.trim(),
        p_owner_name: draft.ownerName.trim(), p_shop_type: draft.codeType || draft.shopType || 'market', p_currency: cur,
      });
      if (e2) throw e2;
      await onRegistered();
      go('ready');
    } catch (e) {
      setErr(niceError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen narrow>
      <Steps n={draft.codeType ? 2 : 3} of={draft.codeType ? 2 : 3} onBack={() => go(draft.codeType ? 'shopInfo' : 'shopType')} />
      <Title title="العملة" sub="بتقدر تغيّرها بعدين من الإعدادات" />
      <View style={{ gap: 10 }}>
        <T weight="semibold" style={{ fontSize: 14 }}>بأي عملة بتبيع؟</T>
        <CurrencyPicker value={cur} onChange={(c) => setDraft({ ...draft, currency: c })} />
      </View>
      <Notice kind="info" text="حسابات البنك والمحفظة اللي بتوصلك عليها التحويلات بتضيفها بعدين من الإعدادات." />
      <Notice text={err} />
      <View style={{ marginTop: 'auto' }}><Button title="خلّص التسجيل" onPress={finish} loading={busy} /></View>
    </Screen>
  );
}

export function Ready({ go, shop, member }) {
  const cashier = member && member.role === 'cashier';
  return (
    <Screen narrow>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 }}>
        <View style={{ width: 112, height: 112, borderRadius: 56, backgroundColor: C.greenSoft, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 76, height: 76, borderRadius: 38, backgroundColor: C.green, alignItems: 'center', justifyContent: 'center' }}>
            <Icon d="M5 12l5 5L20 7" size={40} color="#fff" />
          </View>
        </View>
        <T weight="bold" style={{ fontSize: 28, textAlign: 'center' }}>{cashier ? 'أهلاً فيك!' : 'محلك جاهز!'}</T>
        <T style={{ fontSize: 15, color: C.muted, textAlign: 'center', lineHeight: 26 }}>{cashier ? `صرت كاشير في ${shop ? shop.name : 'المحل'}.\nبتقدر تبلش بيع.` : `${shop ? shop.name : 'محلك'} صار على معلّم.\nضيف بضاعتك وابلش بيع.`}</T>
      </View>
      <Button title="روح للرئيسية" onPress={() => go('home')} />
    </Screen>
  );
}
