import React, { useCallback, useEffect, useState } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { C, T, Screen, BackButton, Notice, CountUp } from '../ui';
import { anim } from '../fx';
import { supabase, niceError } from '../supabase';
import { useShop, money, count, kg } from '../store';
import { Chips, Card } from './Inventory';
import { isOnline } from '../offline';

const KINDS = { goods: 'بضاعة', rent: 'إيجار', power: 'كهربا', water: 'مي', pay: 'رواتب', truck: 'مواصلات', fix: 'صيانة', other: 'غيره' };
const METHOD = { cash: 'كاش', transfer: 'تحويل', debt: 'دين', credit: 'رصيد وعربون' };
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function range(id) {
  const t = new Date(); t.setHours(12, 0, 0, 0);
  const d = (y, m, dd) => new Date(y, m, dd, 12);
  if (id === 'day') return [ymd(t), ymd(t)];
  if (id === 'yesterday') { const y = d(t.getFullYear(), t.getMonth(), t.getDate() - 1); return [ymd(y), ymd(y)]; }
  if (id === 'week') return [ymd(d(t.getFullYear(), t.getMonth(), t.getDate() - ((t.getDay() + 1) % 7))), ymd(t)];
  if (id === 'month') return [ymd(d(t.getFullYear(), t.getMonth(), 1)), ymd(t)];
  if (id === 'last') return [ymd(d(t.getFullYear(), t.getMonth() - 1, 1)), ymd(d(t.getFullYear(), t.getMonth(), 0))];
  return [ymd(t), ymd(t)];
}
const dayLabel = (s) => new Date(s + 'T12:00:00').toLocaleDateString('ar-JO-u-nu-latn', { weekday: 'short', day: 'numeric' });

// خسارة البضاعة التالفة بسعر شرائها (محفوظة بالسالب بسجل المخزون)
async function damageLoss(shopId, from, to) {
  const a = new Date(from + 'T00:00:00'); const b = new Date(to + 'T00:00:00'); b.setDate(b.getDate() + 1);
  let sum = 0;
  for (let i = 0; ; i += 1000) {
    const { data, error } = await supabase.from('stock_moves').select('value').eq('shop_id', shopId).eq('kind', 'damage')
      .gte('created_at', a.toISOString()).lt('created_at', b.toISOString()).order('created_at').order('id').range(i, i + 999);
    if (error) throw error;
    data.forEach((x) => { sum -= Number(x.value); });
    if (data.length < 1000) return Math.round(sum * 100) / 100;
  }
}

const Big = ({ label, value, color, sub }) => (
  <View style={{ flex: 1, backgroundColor: '#fff', borderRadius: 18, padding: 14, gap: 4 }}>
    <T style={{ fontSize: 12, color: C.muted }}>{label}</T>
    <T weight="bold" style={{ fontSize: 19, color: color || C.ink }}>{value}</T>
    {sub ? <T style={{ fontSize: 11, color: C.muted }}>{sub}</T> : null}
  </View>
);
const Line = ({ k, v, color }) => (
  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
    <T style={{ fontSize: 14, color: C.muted }}>{k}</T>
    <T weight="semibold" style={{ fontSize: 14, color: color || C.ink }}>{v}</T>
  </View>
);

export function Reports({ close }) {
  const { shop, cur } = useShop();
  const [id, setId] = useState('month');
  const [r, setR] = useState(null);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    if (!isOnline()) return setErr('التقارير بدها نت.');
    setErr(''); setR(null);
    const [from, to] = range(id);
    const { data, error } = await supabase.rpc('shop_report', { p_shop: shop.id, p_from: from, p_to: to });
    if (error) return setErr(niceError(error));
    try { setR({ ...data, damage: await damageLoss(shop.id, from, to) }); } catch (e) { setErr(niceError(e)); }
  }, [shop.id, id]);
  useEffect(() => { load(); }, [load]);

  const days = r ? r.days || [] : [];
  const maxDay = Math.max(1, ...days.map((d) => Number(d.sales)));
  const methods = r ? Object.entries(r.methods || {}) : [];
  const mTotal = methods.reduce((a, [, v]) => a + Math.max(0, Number(v)), 0) || 1;
  // ثمن البضاعة محسوب جوّا ربح البيع (سعر البيع − سعر الشراء)، فما بينخصم مرة تانية من الصافي
  const goods = r ? Number((r.expense_kinds || {}).goods || 0) : 0;
  const running = r ? Math.round((Number(r.expenses) - goods) * 100) / 100 : 0;
  const net = r ? Math.round((Number(r.profit) - running - r.damage) * 100) / 100 : 0;
  const kinds = r ? Object.entries(r.expense_kinds || {}).filter(([k]) => k !== 'goods').sort((a, b) => b[1] - a[1]) : [];

  return (
    <Screen bg={C.page}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <BackButton onPress={close} />
        <T weight="semibold" style={{ fontSize: 22 }} accessibilityRole="header">التقارير</T>
      </View>
      <Chips items={[['day', 'اليوم'], ['yesterday', 'مبارح'], ['week', 'هالأسبوع'], ['month', 'هالشهر'], ['last', 'الشهر الماضي']]} value={id} onChange={setId} wrap />
      <Notice text={err} kind="info" />
      {!r && !err ? <ActivityIndicator color={C.accent} /> : null}
      {r ? (
        <>
          <View style={{ backgroundColor: C.brand, borderRadius: 24, padding: 20, gap: 6 }}>
            <T style={{ fontSize: 14, color: '#D9D9EC' }}>صافي الربح (بعد المصاريف)</T>
            <CountUp weight="bold" style={{ fontSize: 32, color: net < 0 ? '#FECACA' : '#fff' }} value={net} format={(x) => money(x, cur)} />
            <T style={{ fontSize: 13, color: '#D9D9EC' }}>ربح البيع {money(r.profit, cur)} − المصاريف {money(running, cur)}{r.damage > 0 ? ` − التالف ${money(r.damage, cur)}` : ''}</T>
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Big label="المبيعات" value={money(r.sales, cur)} sub={count(r.invoices, 'فاتورة وحدة', 'فاتورتين', 'فواتير', 'فاتورة')} />
            <Big label="معدل الفاتورة" value={money(r.avg, cur)} />
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Big label="الخصومات" value={money(r.discount, cur)} color={Number(r.discount) ? C.red : C.ink} />
            <Big label="المرتجعات" value={money(r.returns, cur)} color={Number(r.returns) ? C.red : C.ink} />
          </View>

          {days.length > 1 ? (
            <Card title="المبيعات كل يوم">
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 120 }}>
                {days.map((d) => (
                  <View key={d.day} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%' }} accessibilityLabel={`${dayLabel(d.day)} ${money(d.sales, cur)}`}>
                    <View style={{ width: '70%', maxWidth: 22, height: `${Math.max(3, (Number(d.sales) / maxDay) * 100)}%`, backgroundColor: C.brand, borderTopLeftRadius: 6, borderTopRightRadius: 6 }} />
                  </View>
                ))}
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <T style={{ fontSize: 11, color: C.muted }}>{dayLabel(days[0].day)}</T>
                <T style={{ fontSize: 11, color: C.muted }}>أعلى يوم: {money(maxDay, cur)}</T>
                <T style={{ fontSize: 11, color: C.muted }}>{dayLabel(days[days.length - 1].day)}</T>
              </View>
            </Card>
          ) : null}

          {methods.length ? (
            <Card title="كيف دفعوا الزباين">
              <View style={[{ flexDirection: 'row', height: 12, borderRadius: 99, overflow: 'hidden', gap: 2 }, anim.grow]}>
                {methods.map(([k, v]) => <View key={k} style={{ flex: Math.max(0, Number(v)), backgroundColor: { cash: C.green, transfer: C.accent, debt: '#D97706', credit: '#7C3AED' }[k] }} />)}
              </View>
              {methods.map(([k, v]) => <Line key={k} k={Number(v) < 0 ? (k === 'credit' ? 'صار رصيد للزباين' : `رجع ${METHOD[k]}`) : `${METHOD[k] || 'غيره'} (${Math.round((Number(v) / mTotal) * 100)}%)`} v={money(v, cur)} />)}
            </Card>
          ) : null}

          {(r.top || []).length ? (
            <Card title="أكتر الأصناف بيعاً">
              {r.top.map((p, i) => (
                <View key={p.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <T weight="semibold" style={{ width: 20, color: C.muted, fontSize: 13 }}>{i + 1}</T>
                  <View style={{ flex: 1 }}>
                    <T weight="medium" style={{ fontSize: 14 }}>{p.name}</T>
                    <T style={{ fontSize: 12, color: C.muted }}>انباع {p.weight ? kg(p.qty) : Number(Number(p.qty).toFixed(3))} · ربح {money(p.profit, cur)}</T>
                  </View>
                  <T weight="semibold" style={{ fontSize: 14 }}>{money(p.sales, cur)}</T>
                </View>
              ))}
            </Card>
          ) : null}

          <Card title="المصاريف">
            {kinds.length === 0 ? <T style={{ fontSize: 13, color: C.muted }}>ما في مصاريف بهالفترة.</T> : kinds.map(([k, v]) => <Line key={k} k={KINDS[k] || k} v={money(v, cur)} />)}
            {kinds.length ? <Line k="المجموع" v={money(running, cur)} color={C.red} /> : null}
            {r.damage > 0 ? <Line k="بضاعة تالفة (بسعر شرائها)" v={money(r.damage, cur)} color={C.red} /> : null}
            {goods > 0 ? (
              <View style={{ backgroundColor: C.page, borderRadius: 14, padding: 12, gap: 4 }}>
                <Line k="دفعت على بضاعة" v={money(goods, cur)} />
                <T style={{ fontSize: 12, color: C.muted, lineHeight: 20 }}>مش مخصومة من الصافي، لأن سعر الشراء محسوب بربح كل قطعة بتنباع.</T>
              </View>
            ) : null}
          </Card>

          <Card title="الديون">
            <Line k="الديون اللي إلك هلأ (كلها)" v={money(r.debts_out, cur)} color="#B45309" />
            <Line k="انحصّل من الديون بهالفترة" v={money(r.collected, cur)} color={C.green} />
          </Card>
        </>
      ) : null}
    </Screen>
  );
}
