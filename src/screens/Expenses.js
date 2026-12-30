import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Pressable } from 'react-native';
import { C, F, T, Screen, BackButton, Field, Button, Notice, Svg, Path, useClear, CountUp } from '../ui';
import { anim } from '../fx';
import { Empty } from '../Empty';
import { supabase, niceError } from '../supabase';
import { useShop, money, num } from '../store';
import { saveRow, cacheGet, cacheSet, isNetErr, markOffline, isOnline } from '../offline';
import { Card, Toggle } from './Inventory';
import { TextInput } from '../Input';
import { parseDate, showDate, DATE_HINT } from '../text';

export const KINDS = {
  goods: ['بضاعة', 'M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8', '#33337F', '#ECECF8'],
  rent: ['إيجار', 'M3 10l9-7 9 7v10a1 1 0 01-1 1H4a1 1 0 01-1-1zM9 21v-6h6v6', '#B45309', '#FFFBEB'],
  power: ['كهربا', 'M13 2L4 14h7l-1 8 9-12h-7z', '#15803D', '#F0FDF4'],
  water: ['مي', 'M12 3s6 7 6 11a6 6 0 01-12 0c0-4 6-11 6-11z', '#0369A1', '#F0F9FF'],
  pay: ['رواتب', 'M16 11a4 4 0 10-8 0M4 21a8 8 0 0116 0', '#7C3AED', '#F5F3FF'],
  truck: ['مواصلات', 'M3 6h11v10H3zM14 10h4l3 3v3h-7M7 19a2 2 0 100-4 2 2 0 000 4zM17 19a2 2 0 100-4 2 2 0 000 4z', '#475569', '#F1F5F9'],
  fix: ['صيانة', 'M14 6a4 4 0 00-5 5l-6 6 3 3 6-6a4 4 0 005-5l-3 3-3-3z', '#BE185D', '#FDF2F8'],
  other: ['غيره', 'M5 12h.01M12 12h.01M19 12h.01', '#64748B', '#F1F5F9'],
};

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// المصاريف اللي بتتكرر كل شهر: السيرفر بيسجلها لحاله كل ليلة، وهون بس احتياط
async function fillRecurring(shopId) {
  const { data } = await supabase.rpc('fill_recurring', { p_shop: shopId });
  return data || 0;
}

export function Expenses({ close, openAdd, openEdit, tick }) {
  const { shop, cur } = useShop();
  const [range, setRange] = useState('month');
  const [rows, setRows] = useState(null);
  const [prev, setPrev] = useState([]); // مصاريف الشهر الماضي
  const lastMonth = prev.reduce((a, e) => a + Number(e.amount), 0);

  const load = useCallback(async () => {
    const key = 'expenses:' + shop.id;
    if (isOnline()) { try { await fillRecurring(shop.id); } catch (e) {} }
    const now = new Date();
    const lmStart = ymd(new Date(now.getFullYear(), now.getMonth() - 1, 1));
    let data = null;
    if (isOnline()) try {
      const r = await supabase.from('expenses').select('*').eq('shop_id', shop.id).gte('spent_on', lmStart).order('spent_on', { ascending: false }).order('created_at', { ascending: false });
      if (r.error) { if (isNetErr(r.error)) markOffline(); } else { data = r.data || []; cacheSet(key, data); }
    } catch (e) { markOffline(); }
    if (!data) data = ((await cacheGet(key, [])) || []).filter((e) => e.spent_on >= lmStart);
    const mStart = ymd(new Date(now.getFullYear(), now.getMonth(), 1));
    setRows((data || []).filter((e) => e.spent_on >= mStart));
    setPrev((data || []).filter((e) => e.spent_on < mStart));
  }, [shop.id]);
  useEffect(() => { load(); }, [load, tick]);

  const now = new Date();
  const today = ymd(now);
  const weekStart = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6));
  const list = useMemo(() => (range === 'last' ? prev : range === 'week' ? [...(rows || []), ...prev].filter((e) => e.spent_on >= weekStart) : (rows || []).filter((e) => range === 'month' || e.spent_on === today)), [rows, prev, range]);
  const shown = list;
  const monthTotal = shown.reduce((a, e) => a + Number(e.amount), 0);
  const parts = Object.entries(shown.reduce((m, e) => ({ ...m, [e.kind]: (m[e.kind] || 0) + Number(e.amount) }), {})).sort((a, b) => b[1] - a[1]);
  const diff = range === 'month' && lastMonth > 0 ? Math.round(((monthTotal - lastMonth) / lastMonth) * 100) : null;

  return (
    <Screen bg={C.page}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <BackButton onPress={close} />
        <T weight="semibold" style={{ fontSize: 22 }} accessibilityRole="header">المصاريف</T>
      </View>
      <View style={{ backgroundColor: '#fff', borderRadius: 24, padding: 20, gap: 16 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
          <View style={{ gap: 6 }}>
            <T style={{ fontSize: 14, color: C.muted }}>{{ day: 'مصاريف اليوم', week: 'مصاريف آخر 7 أيام', month: 'مصاريف هالشهر', last: 'مصاريف الشهر الماضي' }[range]}</T>
            <CountUp weight="bold" style={{ fontSize: 30 }} value={monthTotal} format={(x) => money(x, cur)} />
          </View>
          {diff !== null ? (
            <View style={{ backgroundColor: diff <= 0 ? C.greenSoft : C.redSoft, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6, flexShrink: 1 }}>
              <T weight="semibold" style={{ fontSize: 12, textAlign: 'center', color: diff <= 0 ? C.green : C.red }}>{diff <= 0 ? `↓ أقل بـ ${-diff}%` : `↑ أكتر بـ ${diff}%`} عن الشهر الماضي</T>
            </View>
          ) : null}
        </View>
        {parts.length ? (
          <>
            <View key={range} style={[{ flexDirection: 'row', height: 14, borderRadius: 99, overflow: 'hidden', gap: 2 }, anim.grow]}>
              {parts.map(([k, v]) => <View key={k} style={{ flex: v, backgroundColor: KINDS[k][2] }} />)}
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 }}>
              {parts.map(([k, v]) => (
                <View key={k} style={{ width: '50%', flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 8 }}>
                  <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: KINDS[k][2] }} />
                  <T style={{ fontSize: 13, color: '#334155' }}>{KINDS[k][0]}</T>
                  <T weight="semibold" style={{ fontSize: 13 }}>{money(v, cur)}</T>
                </View>
              ))}
            </View>
          </>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', gap: 4, backgroundColor: '#E9EEF6', borderRadius: 14, padding: 4 }}>
        {[['day', 'اليوم'], ['week', 'آخر 7 أيام'], ['month', 'هالشهر'], ['last', 'الشهر الماضي']].map(([id, l]) => (
          <Pressable key={id} onPress={() => setRange(id)} accessibilityRole="tab" accessibilityState={{ selected: id === range }}
            style={{ flexGrow: 1, flexShrink: 1, flexBasis: 'auto', paddingHorizontal: 4, height: 40, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: id === range ? '#fff' : 'transparent' }}>
            <T numberOfLines={1} weight={id === range ? 'semibold' : 'regular'} style={{ fontSize: 12, textAlign: 'center', color: id === range ? C.ink : C.muted }}>{l}</T>
          </Pressable>
        ))}
      </View>
      <View style={{ backgroundColor: '#fff', borderRadius: 22, paddingHorizontal: 16 }}>
        {rows === null ? <T style={{ color: C.muted, textAlign: 'center', paddingVertical: 24 }}>لحظة…</T> :
          list.length === 0 ? <Empty art="coin" text="ما في مصاريف هون" /> :
          list.map((e, i) => {
            const k = KINDS[e.kind] || KINDS.other;
            return (
              <Pressable key={e.id} onPress={() => openEdit && !e.offline && openEdit(e)} accessibilityRole="button" accessibilityLabel={`${e.note || k[0]} ${e.amount}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: i < list.length - 1 ? 1 : 0, borderBottomColor: '#EEF1F6' }}>
                <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: k[3], alignItems: 'center', justifyContent: 'center' }}>
                  <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={k[2]} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><Path d={k[1]} /></Svg>
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <T weight="medium" style={{ fontSize: 14 }}>{e.note || k[0]}</T>
                  <T style={{ fontSize: 12, color: C.muted }}>{new Date(e.spent_on + 'T12:00:00').toLocaleDateString('ar-JO-u-nu-latn', { day: 'numeric', month: 'long' })} · {e.method === 'cash' ? 'كاش' : 'تحويل'}</T>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <T weight="semibold" style={{ fontSize: 15 }}>{money(e.amount, cur)}</T>
                  {e.recurring ? <T weight="semibold" style={{ fontSize: 11, color: C.accent, backgroundColor: C.accentSoft, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 99, overflow: 'hidden' }}>كل شهر</T> : null}
                </View>
              </Pressable>
            );
          })}
      </View>
      <Button title="+ مصروف جديد" onPress={openAdd} />
    </Screen>
  );
}

let draft = null; // مصروف انكتب نصه وراح التاجر على شاشة تانية: بيلاقيه لما يرجع
export function AddExpense({ close: close0, item }) {
  const { shop, cur } = useShop();
  const d0 = !item && draft && draft.shop === shop.id ? draft : {};
  const [amount, setAmount] = useState(item ? String(Number(item.amount)) : d0.amount || '');
  const [kind, setKind] = useState(item ? item.kind : d0.kind || 'goods');
  const [method, setMethod] = useState(item ? item.method || 'cash' : d0.method || 'cash');
  const [note, setNote] = useState(item ? item.note || '' : d0.note || '');
  // اليوم اللي اندفع فيه: اليوم، مبارح، أو أي يوم من أول الشهر الماضي
  const now = new Date(); const back = (n) => ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n));
  const quick = [[back(0), 'اليوم'], [back(1), 'مبارح'], [back(2), 'قبل يومين']];
  const day0 = item ? item.spent_on : d0.day || back(0);
  const [day, setDay] = useState(day0);
  const [other, setOther] = useState(!quick.some(([d]) => d === day0));
  const [txt, setTxt] = useState(quick.some(([d]) => d === day0) ? '' : showDate(day0));
  const first = ymd(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  const spent = other ? parseDate(txt) : day;
  const dayErr = () => (!spent ? DATE_HINT : spent > back(0) ? 'هاد التاريخ لسا ما إجا' : spent < first && !(item && spent === item.spent_on) ? `بتقدر ترجع لحد ${showDate(first)} بس` : '');
  useEffect(() => { if (!item) draft = amount || note ? { shop: shop.id, amount, kind, method, note, day: spent || day } : null; }, [amount, kind, method, note, spent]);
  const close = (x) => { if (!item) draft = null; close0(x); };
  const [recurring, setRecurring] = useState(item ? !!item.recurring : false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const [sup, setSup] = useState(null); // دفعة لمورد: تعديلها هون بيعدّل حسابه كمان
  useEffect(() => {
    if (item) supabase.from('supplier_moves').select('suppliers(name)').eq('expense_id', item.id).limit(1).then(({ data }) => { if (data && data[0]) setSup((data[0].suppliers || {}).name || 'المورد'); }, () => {});
  }, []);
  useClear(setErr, [amount, day, txt, other]);

  async function update() {
    setErr('');
    if (num(amount) <= 0) return setErr('اكتب المبلغ');
    if (dayErr()) return setErr(dayErr());
    setBusy(true);
    const { error } = await supabase.from('expenses').update({ kind, amount: num(amount), method, note: note.trim() || null, recurring, spent_on: spent }).eq('id', item.id);
    setBusy(false);
    if (error) return setErr(niceError(error));
    close(true);
  }
  async function remove() {
    if (!sure) return setSure(true);
    setBusy(true);
    const { error } = await supabase.from('expenses').delete().eq('id', item.id);
    setBusy(false);
    if (error) return setErr(niceError(error));
    close(true);
  }

  async function save() {
    setErr('');
    if (num(amount) <= 0) return setErr('اكتب المبلغ');
    if (dayErr()) return setErr(dayErr());
    setBusy(true);
    const r = await saveRow('expenses', { shop_id: shop.id, kind, amount: num(amount), method, note: note.trim() || null, recurring, spent_on: spent, created_at: new Date().toISOString() });
    setBusy(false);
    if (r.error) return setErr(niceError(r.error));
    if (r.offline) {
      const key = 'expenses:' + shop.id;
      cacheSet(key, [{ ...r.row, offline: true }, ...((await cacheGet(key, [])) || [])]);
    }
    close(true);
  }

  return (
    <Screen bg={C.page}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <BackButton onPress={() => close(false)} />
        <T weight="semibold" style={{ fontSize: 22 }} accessibilityRole="header">{item ? 'تعديل المصروف' : 'مصروف جديد'}</T>
      </View>
      {sup ? <Notice kind="info" text={`هاي دفعة لـ«${sup}». لو غيّرت المبلغ هون، بيتغيّر بحسابه كمان.`} /> : null}
      <TextInput value={amount} onChangeText={setAmount} amount={cur} keyboardType="decimal-pad" placeholder={cur === 'ILS' ? '₪ 0' : '0'} autoFocus={!item} accessibilityLabel="المبلغ"
        style={{ height: 72, borderRadius: 18, borderWidth: 2, borderColor: C.accent, backgroundColor: '#fff', fontFamily: F.bold, fontSize: 32, color: C.ink, textAlign: 'center', outlineStyle: 'none' }} />
      <Card title="شو نوعه؟">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {Object.entries(KINDS).map(([id, [label, d, color]]) => {
            const on = id === kind;
            return (
              <Pressable key={id} onPress={() => setKind(id)} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: on }}
                style={{ width: '23%', flexGrow: 1, height: 76, borderRadius: 16, borderWidth: on ? 2 : 1, borderColor: on ? C.accent : C.lineSoft, backgroundColor: on ? C.accentTint : '#fff', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={on ? C.accent : C.muted} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><Path d={d} /></Svg>
                <T style={{ fontSize: 12, textAlign: 'center' }}>{label}</T>
              </Pressable>
            );
          })}
        </View>
      </Card>
      <Card title="أي يوم دفعته؟">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {[...quick, ['other', 'يوم تاني']].map(([d, l]) => {
            const on = d === 'other' ? other : !other && day === d;
            return (
              <Pressable key={d} onPress={() => { if (d === 'other') setOther(true); else { setOther(false); setDay(d); } }} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={l}
                style={{ flexGrow: 1, height: 44, paddingHorizontal: 12, borderRadius: 13, borderWidth: on ? 2 : 1, borderColor: on ? C.accent : C.lineSoft, backgroundColor: on ? C.accentTint : '#fff', alignItems: 'center', justifyContent: 'center' }}>
                <T weight={on ? 'semibold' : 'regular'} style={{ fontSize: 13, color: on ? C.accent : C.ink }}>{l}</T>
              </Pressable>
            );
          })}
        </View>
        {other ? <Field label="التاريخ" value={txt} onChangeText={setTxt} placeholder={showDate(back(3))} ltr keyboardType="numbers-and-punctuation" /> : null}
        {!item && method === 'cash' && (other || day < back(0)) ? <T style={{ fontSize: 12, color: C.muted, lineHeight: 19 }}>مصروف من يوم سابق ما بينقص من درج اليوم، إلا إذا الدرج مفتوح من يومها. وبالتقارير بينحسب على يومه.</T> : null}
      </Card>
      <Card title="دفعته كيف؟">
        <View style={{ flexDirection: 'row', gap: 4, backgroundColor: C.page, borderRadius: 14, padding: 4 }}>
          {[['transfer', 'تحويل'], ['cash', 'كاش']].map(([id, l]) => (
            <Pressable key={id} onPress={() => setMethod(id)} accessibilityRole="radio" accessibilityState={{ checked: id === method }} accessibilityLabel={l} style={{ flex: 1, height: 42, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: id === method ? '#fff' : 'transparent' }}>
              <T weight={id === method ? 'semibold' : 'regular'} style={{ fontSize: 14, color: id === method ? C.accent : C.muted }}>{l}</T>
            </Pressable>
          ))}
        </View>
        <Field label="ملاحظة (اختياري)" value={note} onChangeText={setNote} placeholder="مثلاً: فاتورة كهربا كانون الأول" autoCapitalize="sentences" />
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, backgroundColor: C.accentTint, borderRadius: 16, padding: 14 }}>
          <View style={{ flex: 1 }}>
            <T weight="medium" style={{ fontSize: 14 }}>بيتكرر كل شهر؟</T>
            <T style={{ fontSize: 12, color: C.muted }}>بنسجله لحاله كل شهر بنفس التاريخ</T>
          </View>
          <Toggle on={recurring} onPress={() => setRecurring(!recurring)} label="مصروف بيتكرر كل شهر" />
        </View>
      </Card>
      <Notice text={err} />
      <Button title={item ? 'احفظ التعديل' : 'احفظ المصروف'} onPress={item ? update : save} loading={busy && !sure} />
      {item ? <Button title={sure ? (sup ? 'بينمسح من المصاريف بس، والدفعة بتضل عند المورد. متأكد؟' : 'متأكد؟ اكبس مرة تانية للمسح') : 'امسح المصروف'} kind="secondary" onPress={remove} loading={busy && sure} /> : null}
    </Screen>
  );
}
