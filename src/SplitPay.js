// الدفعة المقسومة: الزبون بيدفع جزء بطريقة، والباقي بطريقة تانية، بنفس الفاتورة
// split_method/split_amount = الجزء اللي انكتب مبلغه، وmethod = الباقي
import React, { useState } from 'react';
import { View, Pressable } from 'react-native';
import { C, F, T, Svg, Path, Reveal } from './ui';
import { TextInput } from './Input';
import { money, num } from './store';

export const PAY = { cash: 'كاش', transfer: 'تحويل', debt: 'دين' };
const r2 = (x) => Math.round(x * 100) / 100;
export const isSplit = (s) => !!(s && s.split_method && Number(s.split_amount) > 0);
// قديش من الفاتورة اندفع بهاي الطريقة
export const partOf = (s, m) => {
  const all = r2(Number(s.total) - Number(s.credit_used || 0));
  if (!isSplit(s)) return s.method === m ? all : 0;
  return s.split_method === m ? Number(s.split_amount) : s.method === m ? r2(all - Number(s.split_amount)) : 0;
};
export const paidBy = (s, m) => !!s && (s.method === m || (isSplit(s) && s.split_method === m));
export const payLabel = (s, cur) => {
  if (Number(s.credit_used) > 0 && Number(s.credit_used) >= Number(s.total)) return 'من الرصيد';
  if (!isSplit(s)) return PAY[s.method] || '';
  return `${PAY[s.split_method]} ${money(s.split_amount, cur)} + ${PAY[s.method]} ${money(partOf(s, s.method), cur)}`;
};

export function useSplit(total, canDebt) {
  const ways = canDebt ? ['transfer', 'cash', 'debt'] : ['transfer', 'cash'];
  const [on, setOn] = useState(false);
  const [first, setFirst0] = useState('transfer');
  const [second, setSecond] = useState(canDebt ? 'debt' : 'cash');
  const [amt, setAmt] = useState('');
  const setFirst = (m) => { setFirst0(m); if (m === second) setSecond(ways.find((w) => w !== m && w !== 'transfer') || 'transfer'); };
  const v = r2(num(amt));
  const rest = r2(total - v);
  const active = on && total > 0;
  return {
    on: active, toggle: () => setOn(!on), first, setFirst, second, setSecond, amt, setAmt, total, rest, ways,
    uses: (m) => active && (first === m || second === m),
    part: (m) => (!active ? 0 : first === m ? v : second === m ? rest : 0),
    problem: () => (!active ? '' : !(v > 0) ? 'اكتب قديش دفع هلأ' : rest <= 0 ? 'المبلغ اللي دفعه لازم يكون أقل من المجموع' : ''),
    args: () => (active ? { p_method: second, p_split_method: first, p_split_amount: v } : {}),
    sale: () => (active ? { method: second, split_method: first, split_amount: v } : {}),
  };
}

const Ways = ({ items, value, onChange, label }) => (
  <View style={{ flexDirection: 'row', gap: 8 }}>
    {items.map((m) => {
      const on = m === value;
      return (
        <Pressable key={m} onPress={() => onChange(m)} accessibilityRole="radio" accessibilityLabel={`${label} ${PAY[m]}`} accessibilityState={{ checked: on }}
          style={{ flex: 1, height: 44, borderRadius: 12, borderWidth: on ? 2 : 1, borderColor: on ? C.accent : C.lineSoft, backgroundColor: on ? C.accentTint : '#fff', alignItems: 'center', justifyContent: 'center' }}>
          <T weight={on ? 'semibold' : 'regular'} style={{ fontSize: 14, color: on ? C.accent : C.muted }}>{PAY[m]}</T>
        </Pressable>
      );
    })}
  </View>
);

export function SplitToggle({ sp, canDebt }) {
  return (
    <Pressable onPress={sp.toggle} accessibilityRole="checkbox" accessibilityLabel="قسّم الدفع" accessibilityState={{ checked: sp.on }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}>
      <View style={{ width: 24, height: 24, borderRadius: 7, backgroundColor: sp.on ? C.brand : '#fff', borderWidth: sp.on ? 0 : 1.5, borderColor: C.line, alignItems: 'center', justifyContent: 'center' }}>
        {sp.on ? <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round"><Path d="M5 12l5 5 9-10" /></Svg> : null}
      </View>
      <View style={{ flex: 1 }}>
        <T weight="semibold" style={{ fontSize: 14, lineHeight: 24 }}>قسّم الدفع</T>
        <T style={{ fontSize: 12, lineHeight: 20, color: C.muted }}>{canDebt ? 'جزء هلأ، والباقي دين أو كاش' : 'جزء تحويل وجزء كاش'}</T>
      </View>
    </Pressable>
  );
}

export function SplitBox({ sp, cur }) {
  const ok = num(sp.amt) > 0 && sp.rest > 0;
  return (
    <Reveal>
      <View style={{ gap: 14, borderRadius: 18, borderWidth: 1, borderColor: C.lineSoft, backgroundColor: '#fff', padding: 14 }}>
        <View style={{ gap: 8 }}>
          <T weight="semibold" style={{ fontSize: 14 }}>دفع هلأ</T>
          <Ways items={sp.ways} value={sp.first} onChange={sp.setFirst} label="دفع هلأ" />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <TextInput value={sp.amt} onChangeText={sp.setAmt} amount={cur} keyboardType="decimal-pad" placeholder="0" placeholderTextColor="#B4BFD0" accessibilityLabel="قديش دفع هلأ"
                style={{ height: 54, borderRadius: 14, borderWidth: 2, borderColor: C.accent, fontFamily: F.semibold, fontSize: 22, color: C.ink, textAlign: 'center', outlineStyle: 'none' }} />
            </View>
            <Pressable onPress={() => sp.setAmt(String(r2(sp.total / 2)))} accessibilityRole="button" accessibilityLabel="النص"
              style={{ height: 54, paddingHorizontal: 20, borderRadius: 14, backgroundColor: C.goldSoft, alignItems: 'center', justifyContent: 'center' }}>
              <T weight="semibold" style={{ fontSize: 15, color: '#6B4A00' }}>النص</T>
            </Pressable>
          </View>
        </View>
        <View style={{ height: 1, backgroundColor: C.lineSoft }} />
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <T weight="semibold" style={{ fontSize: 14 }}>والباقي</T>
            <View testID="split-rest"><T weight="bold" style={{ fontSize: 20, color: ok ? (sp.second === 'debt' ? C.red : C.ink) : C.muted }}>{money(ok ? sp.rest : 0, cur)}</T></View>
          </View>
          <Ways items={sp.ways.filter((m) => m !== sp.first)} value={sp.second} onChange={sp.setSecond} label="والباقي" />
        </View>
      </View>
    </Reveal>
  );
}
