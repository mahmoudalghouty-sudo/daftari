import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { C, T, Screen, Button, Notice } from '../ui';
import { supabase } from '../supabase';

const SYM = { ILS: '₪', USD: '$', JOD: 'د.أ' };

// الرئيسية (مرحلة أولى): بتتأكد إنه الدخول والمحل شغالين. باقي الشاشات بالخطوة الجاية.
export function Home({ shop, member, onSignOut }) {
  const [sum, setSum] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!shop) return;
    supabase.rpc('today_summary', { p_shop: shop.id }).then(({ data, error }) => {
      if (error) setErr('ما قدرت أجيب ملخص اليوم');
      else setSum(data);
    });
  }, [shop]);
  const sym = SYM[(shop && shop.currency) || 'ILS'];
  return (
    <Screen bg={C.page}>
      <View style={{ gap: 2 }}>
        <T style={{ fontSize: 13, color: C.muted }}>{member ? `أهلاً ${member.name}` : 'أهلاً'}</T>
        <T weight="semibold" style={{ fontSize: 22 }}>{shop ? shop.name : 'محلك'}</T>
      </View>
      <View style={{ backgroundColor: C.blue, borderRadius: 24, padding: 20, gap: 8 }}>
        <T style={{ fontSize: 14, color: '#DCE6FF' }}>مبيعات اليوم</T>
        <T weight="bold" style={{ fontSize: 34, color: '#fff' }}>{sym} {sum ? Number(sum.sales).toLocaleString('en-US') : '0'}</T>
        <T style={{ fontSize: 13, color: '#DCE6FF' }}>{sum ? `${sum.invoices} فاتورة اليوم` : ' '}</T>
      </View>
      <Notice text={err} />
      <Notice kind="info" text="تسجيلك ودخولك شغالين ✓ الكاشير والبضاعة والديون جايين بالخطوة الجاية." />
      <View style={{ marginTop: 'auto' }}><Button title="تسجيل الخروج" kind="ghost" onPress={onSignOut} /></View>
    </Screen>
  );
}
