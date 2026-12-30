import React, { useCallback, useEffect, useState } from 'react';
import { View, Pressable, ActivityIndicator, Linking } from 'react-native';
import { C, F, T, Screen, BackButton, Button, Notice, Field, useClear } from '../ui';
import { supabase, niceError } from '../supabase';
import { useShop, money, num, count, fit } from '../store';
import { Stage } from '../stage';
import { ClosingShop } from '../Paper';
import { isOnline } from '../offline';
import { TextInput } from '../Input';

const Line = ({ label, value, strong }) => (
  <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingTop: strong ? 10 : 0, borderTopWidth: strong ? 1 : 0, borderTopColor: '#EEF1F6' }}>
    <T weight={strong ? 'semibold' : 'regular'} style={{ fontSize: strong ? 16 : 14, color: strong ? C.ink : C.muted }}>{label}</T>
    <T weight={strong ? 'bold' : 'regular'} style={{ fontSize: strong ? 16 : 14 }}>{value}</T>
  </View>
);
const Box = ({ children, style }) => <View style={[{ backgroundColor: '#fff', borderRadius: 22, borderWidth: 1, borderColor: C.lineSoft, padding: 16, gap: 10 }, style]}>{children}</View>;

// تسكير اليوم: عدّ الدرج ومقارنته باللي المفروض يكون
export function CloseDay({ close, home }) {
  const { shop, member, cur } = useShop();
  const [st, setSt] = useState(null);
  const [err, setErr] = useState('');
  const [counted, setCounted] = useState('');
  const [left, setLeft] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  useClear(setErr, [counted, left]);

  const load = useCallback(async () => {
    setErr('');
    const { data, error } = await supabase.rpc('drawer_status', { p_shop: shop.id });
    if (error) return setErr(niceError(error));
    setSt(data);
    setLeft((x) => x || String(Number(data.opening) || 0));
  }, [shop.id]);
  useEffect(() => { load(); }, [load]);

  const expected = st ? Number(st.expected) : 0;
  const diff = counted.trim() ? Math.round((num(counted) - expected) * 100) / 100 : null;
  const take = counted.trim() ? Math.round((num(counted) - num(left)) * 100) / 100 : null;

  async function save() {
    setErr('');
    if (!counted.trim()) return setErr('اكتب كم عدّيت بالدرج');
    if (num(left) > num(counted)) return setErr('اللي بتتركه بالدرج لازم يكون أقل من اللي عدّيته');
    setBusy(true);
    const { error } = await supabase.rpc('close_drawer', { p_shop: shop.id, p_counted: num(counted), p_left: num(left), p_note: note.trim() || null });
    setBusy(false);
    if (error) return setErr(niceError(error));
    setDone({ ...st, counted: num(counted), diff, left: num(left), take });
  }

  if (!isOnline()) {
    return (
      <Screen bg={C.page}>
        <Head close={close} />
        <Notice kind="info" text="تسكير اليوم بدو نت، عشان يحسب كل البيع والمصاريف صح. جربه لما يرجع النت." />
      </Screen>
    );
  }

  const show = (k, el) => <Stage k={k} depth={k === 'done' ? 1 : 0}>{el}</Stage>;
  if (done) {
    const msg = `تسكير ${shop.name} · ${new Date().toLocaleDateString('ar-JO-u-nu-latn')}\n` +
      `${member ? member.name + '\n' : ''}بيع اليوم ${money(Number(done.cash_sales) + Number(done.transfer_sales) + Number(done.debt_sales), cur)} (${count(done.invoices, 'فاتورة وحدة', 'فاتورتين', 'فواتير', 'فاتورة')})\n` +
      `كاش ${money(done.cash_sales, cur)} · تحويل ${money(done.transfer_sales, cur)} · دين ${money(done.debt_sales, cur)}\n` +
      `المفروض بالدرج ${money(done.expected, cur)} · عدّيت ${money(done.counted, cur)}\n` +
      `${done.diff === 0 ? 'الدرج مزبوط' : done.diff < 0 ? `ناقص ${money(-done.diff, cur)}` : `زايد ${money(done.diff, cur)}`}\n` +
      `تركت بالدرج ${money(done.left, cur)} · شلت ${money(done.take, cur)}`;
    return show('done', (
      <Screen bg={C.page}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
          <View style={{ marginBottom: 10 }}><ClosingShop exact={done.diff === 0} /></View>
          <T weight="bold" style={{ fontSize: 24, textAlign: 'center' }}>سكّرت اليوم</T>
          <T weight="semibold" style={{ fontSize: 17, textAlign: 'center', color: done.diff === 0 ? C.green : done.diff < 0 ? C.red : C.green }}>
            {done.diff === 0 ? 'الدرج مزبوط' : done.diff < 0 ? `ناقص ${money(-done.diff, cur)}` : `زايد ${money(done.diff, cur)}`}
          </T>
          <T style={{ fontSize: 14, color: C.muted, textAlign: 'center' }}>بتشيل معك {money(done.take, cur)} · وتركت {money(done.left, cur)} لبكرا</T>
        </View>
        <Button title="ابعت الملخص واتساب" kind="secondary" onPress={() => Linking.openURL(`https://wa.me/?text=${encodeURIComponent(msg)}`)} />
        <Button title="رجوع للرئيسية" onPress={home || close} />
      </Screen>
    ));
  }

  return show('count', (
    <Screen bg={C.page}>
      <Head close={close} member={member} />
      {!st ? (err ? <Notice text={err} /> : <ActivityIndicator color={C.accent} />) : (
        <>
          <Box>
            <T weight="semibold" style={{ fontSize: 16 }}>البيع من آخر تسكير</T>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Chip label="تحويل" value={money(st.transfer_sales, cur)} fg={C.accent} bg={C.accentSoft} />
              <Chip label="كاش" value={money(st.cash_sales, cur)} fg={C.green} bg={C.greenSoft} />
              <Chip label="دين" value={money(st.debt_sales, cur)} fg="#B45309" bg="#FFF4E5" />
            </View>
            <Line label={`${shop.shop_type === 'clothes' ? 'المجموع بدون العربون والتبديل' : `المجموع${Number(st.returns_cash) > 0 ? ' قبل المرتجعات' : ''}`} · ${count(st.invoices, 'فاتورة وحدة', 'فاتورتين', 'فواتير', 'فاتورة')}`} value={money(Number(st.cash_sales) + Number(st.transfer_sales) + Number(st.debt_sales), cur)} />
          </Box>
          <Box>
            <T weight="semibold" style={{ fontSize: 16 }}>المفروض يكون بالدرج</T>
            <Line label="فتحت الدرج على" value={money(st.opening, cur)} />
            <Line label="+ بيع كاش" value={money(st.cash_sales, cur)} />
            <Line label="+ دفعات ديون كاش" value={money(st.debt_cash, cur)} />
            {Number(st.deposits_cash) > 0 ? <Line label="+ عربون كاش" value={money(st.deposits_cash, cur)} /> : null}
            {Number(st.supplier_refund_cash) > 0 ? <Line label="+ مصاري رجعت من مورد" value={money(st.supplier_refund_cash, cur)} /> : null}
            <Line label="− مصاريف من الدرج" value={money(st.expenses_cash, cur)} />
            {Number(st.supplier_cash) > 0 ? <Line label="− دفعات للموردين" value={money(st.supplier_cash, cur)} /> : null}
            <Line label="− مرتجعات كاش" value={money(st.returns_cash, cur)} />
            {Number(st.credit_refunds_cash) > 0 ? <Line label="− عربون ورصيد رجّعته كاش" value={money(st.credit_refunds_cash, cur)} /> : null}
            <Line label="المفروض" value={money(expected, cur)} strong />
            {expected < 0 ? <T style={{ fontSize: 12, color: '#9A3412', lineHeight: 19 }}>طلع من الدرج أكتر من اللي انسجّل فيه. يا إما في دفعة كانت من جيبك، يا إما في كاش ما انسجّل.</T> : null}
          </Box>
          <Box>
            <T weight="semibold" style={{ fontSize: 16 }}>كم عدّيت بالدرج؟</T>
            <TextInput value={counted} onChangeText={setCounted} amount={cur} keyboardType="decimal-pad" placeholder="0" placeholderTextColor="#B4BFD0" accessibilityLabel="كم عدّيت بالدرج"
              style={{ height: 60, borderRadius: 16, borderWidth: 2, borderColor: C.accent, paddingHorizontal: 16, fontFamily: F.bold, fontSize: 26, color: C.ink, textAlign: 'right', outlineStyle: 'none', writingDirection: 'ltr' }} />
            {diff !== null ? (
              <View style={{ backgroundColor: diff === 0 ? C.greenSoft : diff < 0 ? C.redSoft : C.greenSoft, borderRadius: 14, padding: 12, gap: 2 }}>
                <T weight="bold" style={{ fontSize: 16, color: diff < 0 ? C.red : C.green }}>{diff === 0 ? 'الدرج مزبوط' : diff < 0 ? `ناقص ${money(-diff, cur)}` : `زايد ${money(diff, cur)}`}</T>
                {diff !== 0 ? <T style={{ fontSize: 12, color: diff < 0 ? '#7F1D1D' : '#166534' }}>بينحفظ مع التسكير، وصاحب المحل بيشوفه</T> : null}
              </View>
            ) : null}
            <Field label="ملاحظة (اختياري)" value={note} onChangeText={setNote} placeholder="مثلاً: أعطيت زبون باقي غلط" />
          </Box>
          <Box>
            <Field label="كم بتترك بالدرج لبكرا؟" value={left} onChangeText={setLeft} amount={cur} placeholder="0" keyboardType="decimal-pad" ltr />
            {take !== null ? (take < 0 ? <T style={{ fontSize: 13, color: C.red }}>هاد أكتر من اللي عدّيته</T> : <Line label="بتشيل معك" value={money(take, cur)} />) : null}
          </Box>
          <Notice text={err} />
          <Button title="سكّر اليوم" onPress={save} loading={busy} />
        </>
      )}
    </Screen>
  ));
}

const Head = ({ close, member }) => (
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
    <BackButton onPress={close} />
    <View style={{ flex: 1 }}>
      <T weight="bold" style={{ fontSize: 21 }} accessibilityRole="header">تسكير اليوم</T>
      <T style={{ fontSize: 13, color: C.muted }}>{new Date().toLocaleDateString('ar-JO-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' })}{member ? ` · ${member.name}` : ''}</T>
    </View>
  </View>
);
const Chip = ({ label, value, fg, bg }) => (
  <View style={{ flex: 1, backgroundColor: bg, borderRadius: 14, padding: 10, gap: 2 }}>
    <T style={{ fontSize: 12, color: fg }}>{label}</T>
    <T weight="bold" numberOfLines={1} style={{ fontSize: fit(value, 16, 8), lineHeight: 24, color: fg }}>{value}</T>
  </View>
);
