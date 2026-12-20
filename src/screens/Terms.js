import React, { useState } from 'react';
import { View, Pressable, ScrollView } from 'react-native';
import { C, T, Screen, BackButton, Button, Notice } from '../ui';
import { supabase, niceError } from '../supabase';

export const TERMS = [
  ['شو هو دفتري', 'دفتري تطبيق بيساعدك تدير محلك: البيع، البضاعة، الديون، المصاريف والتقارير. التطبيق أداة مساعدة، والمسؤول عن صحة الأرقام اللي بتدخلها هو صاحب المحل.'],
  ['حسابك', 'بتدخل برقم جوالك وكلمة سر. ما تعطي كلمة السر لحدا. كل كاشير إله حساب لحاله، وصاحب المحل بيحدد شو بقدر يعمل. إذا نسيت كلمة السر تواصل مع إدارة دفتري وبنعطيك كلمة سر مؤقتة بعد ما نتأكد إنه إنت.'],
  ['بياناتك إلك', 'مبيعاتك وبضاعتك وزباينك ومورديك وأرقامك خاصة فيك. إدارة دفتري بتشوف بس معلومات المحل (الاسم، صاحب المحل، الجوال، نوع المحل)، وأيام الشغل عشان الحساب اليومي، وعدد الفواتير بدون مبالغ، وعدد الأصناف، وآخر مرة فتحت التطبيق، عشان نعرف مين محتاج مساعدة. ما بتشوف مبالغ مبيعاتك ولا أرباحك ولا أصنافك ولا زباينك. ما بنبيع بياناتك ولا بنعطيها لحدا.'],
  ['الدفع', 'السعر يومي، وبينحسب بس على الأيام اللي بعت فيها، وبتدفعه مرة بالأسبوع. السعر بيتفق عليه مع كل تاجر. إذا تأخر الدفع، ممكن الحساب يتوقف لحد ما ينْدفع، وبياناتك بتضل محفوظة.'],
  ['الشغل بدون نت', 'بتقدر تبيع وإنت بدون نت، والعمليات بتنحفظ على جهازك وبتنبعت لحالها لما يرجع النت. ما تمسح بيانات المتصفح قبل ما يرجع النت عشان ما تضيع.'],
  ['حذف الحساب', 'بتقدر تطلب حذف حسابك وكل بياناتك بأي وقت من خلال التواصل مع إدارة دفتري.'],
  ['التعديلات', 'ممكن نعدّل هالشروط، وإذا صار تعديل مهم بنبلغك جوا التطبيق.'],
];

export function TermsText() {
  return (
    <View style={{ gap: 16 }}>
      {TERMS.map(([h, b]) => (
        <View key={h} style={{ gap: 4 }}>
          <T weight="semibold" style={{ fontSize: 15 }}>{h}</T>
          <T style={{ fontSize: 14, lineHeight: 24, color: '#334155' }}>{b}</T>
        </View>
      ))}
    </View>
  );
}

export function TermsScreen({ close }) {
  return (
    <Screen bg={C.page}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <BackButton onPress={close} />
        <T weight="semibold" style={{ fontSize: 22 }} accessibilityRole="header">شروط الاستخدام</T>
      </View>
      <View style={{ backgroundColor: '#fff', borderRadius: 22, padding: 18 }}><TermsText /></View>
    </Screen>
  );
}

// مربع الموافقة بصفحة التسجيل
export function AgreeBox({ on, toggle, openTerms }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Pressable onPress={toggle} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel="موافق على شروط الاستخدام"
        style={{ width: 24, height: 24, borderRadius: 7, borderWidth: 2, borderColor: C.blue, backgroundColor: on ? C.blue : '#fff', alignItems: 'center', justifyContent: 'center' }}>
        {on ? <T style={{ color: '#fff', fontSize: 14 }}>✓</T> : null}
      </Pressable>
      <T style={{ fontSize: 13, flex: 1 }}>
        قرأت وموافق على <T weight="semibold" style={{ fontSize: 13, color: C.blue }} onPress={openTerms} accessibilityRole="link">شروط الاستخدام</T>
      </T>
    </View>
  );
}

// للحسابات القديمة اللي لسا ما وافقت: بتطلع مرة وحدة
export function TermsGate({ onDone }) {
  const [on, setOn] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function accept() {
    if (!on) return setErr('علّم على المربع عشان تكمّل');
    setBusy(true);
    const { error } = await supabase.rpc('accept_terms');
    setBusy(false);
    if (error) return setErr(niceError(error));
    onDone();
  }
  return (
    <View style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 950, backgroundColor: 'rgba(15,23,42,0.5)', justifyContent: 'flex-end' }} accessibilityViewIsModal>
      <View style={{ backgroundColor: '#fff', borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 20, gap: 14, maxHeight: '88%', maxWidth: 560, width: '100%', alignSelf: 'center' }}>
        <T weight="semibold" style={{ fontSize: 19 }}>شروط استخدام دفتري</T>
        <ScrollView style={{ flexGrow: 0 }}><TermsText /></ScrollView>
        <AgreeBox on={on} toggle={() => setOn(!on)} openTerms={() => {}} />
        <Notice text={err} />
        <Button title="موافق، كمّل" onPress={accept} loading={busy} />
      </View>
    </View>
  );
}
