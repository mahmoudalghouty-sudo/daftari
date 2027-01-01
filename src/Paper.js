// لمستين خاصات بمعلّم: الفاتورة بتنطبع وبتنختم، وباب المحل بينزل آخر النهار
import { paidBy, isSplit } from './SplitPay';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { C, T, Svg, Path } from './ui';
import { anim, play, motionOn } from './fx';
import { money, kg } from './store';
import { supabase } from './supabase';

const later = (list) => { const ids = list.map(([ms, f]) => setTimeout(f, ms)); return () => ids.forEach(clearTimeout); };
const Dash = () => <View style={{ borderTopWidth: 1, borderTopColor: '#C9D2E3', borderStyle: 'dashed', marginVertical: 2 }} />;
const Row = ({ a, b, strong }) => (
  <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'space-between' }}>
    <T weight={strong ? 'bold' : 'regular'} numberOfLines={1} style={{ flex: 1, minWidth: 0, fontSize: strong ? 16 : 13 }}>{a}</T>
    <T weight={strong ? 'bold' : 'medium'} style={{ fontSize: strong ? 18 : 13 }}>{b}</T>
  </View>
);

export function Stamp({ text, color, style, delay = 560 }) {
  return (
    <View pointerEvents="none" style={[{ borderWidth: 3, borderColor: color, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 3, transform: [{ rotate: '-11deg' }] }, style, anim.stamp, anim.delay(delay)]}>
      <T weight="bold" style={{ fontSize: 20, color, textAlign: 'center' }}>{text}</T>
    </View>
  );
}

export function PrintedReceipt({ sale, shopName, cur }) {
  const items = sale.items || []; const top = items.slice(0, 4); const more = items.length - top.length;
  const wait = paidBy(sale, 'transfer') && sale.transfer_status === 'pending';
  const [text, color] = paidBy(sale, 'debt') ? [isSplit(sale) ? 'جزء دين' : 'دين', C.red] : wait ? ['بانتظار التحويل', '#B45309'] : ['مدفوع', C.green];
  useEffect(() => {
    const ring = () => play(sale.method === 'cash' ? 'cash' : 'success');
    if (!motionOn()) { ring(); return undefined; }
    play('print');
    return later([[770, () => play('stamp')], [900, ring]]);
  }, []);
  return (
    <View style={{ width: '100%', maxWidth: 290, alignItems: 'center' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={{ width: '100%', height: 14, borderRadius: 7, backgroundColor: C.ink, zIndex: 2 }} />
      <View style={{ width: '90%', marginTop: -7, overflow: 'hidden', paddingBottom: 6 }}>
        <View style={anim.print}>
          <View style={{ backgroundColor: '#fff', paddingTop: 20, paddingBottom: 12, paddingHorizontal: 16, gap: 6 }}>
            <T weight="semibold" numberOfLines={1} style={{ fontSize: 14, textAlign: 'center' }}>{shopName}</T>
            <Dash />
            {top.map((l, i) => (
              <View key={i} style={{ flexDirection: 'row', gap: 8, alignItems: 'baseline' }}>
                <T numberOfLines={1} style={{ flexShrink: 1, minWidth: 0, fontSize: 13 }}>{l.name}</T>
                <T style={{ fontSize: 12, color: C.muted }}>{l.weight ? kg(l.qty) : `× ${l.qty}`}</T>
                <T weight="medium" style={{ fontSize: 13, flexGrow: 1, textAlign: 'left' }}>{money(Math.round(Number(l.qty) * Number(l.price) * 100) / 100, cur)}</T>
              </View>
            ))}
            {more > 0 ? <T style={{ fontSize: 12, color: C.muted }}>+ {more} كمان</T> : null}
            <Dash />
            {Number(sale.discount) - Number(sale.pointsOff || 0) > 0.004 ? <Row a="خصم" b={money(-(Number(sale.discount) - Number(sale.pointsOff || 0)), cur)} /> : null}
            {Number(sale.pointsOff) > 0 ? <Row a="نقاط الزبون" b={money(-Number(sale.pointsOff), cur)} /> : null}
            <Row strong a="المجموع" b={money(sale.total, cur)} />
          </View>
          <Svg width="100%" height={9} viewBox="0 0 240 9" preserveAspectRatio="none"><Path d={`M0 0H240V1${Array.from({ length: 20 }, (_, i) => `L${234 - i * 12} 9L${228 - i * 12} 1`).join('')}Z`} fill="#fff" /></Svg>
        </View>
      </View>
      <Stamp text={text} color={color} style={{ marginTop: -9, backgroundColor: 'rgba(255,255,255,0.9)' }} />
    </View>
  );
}

export function ClosingShop({ exact }) {
  useEffect(() => {
    const end = () => play(exact ? 'success' : 'cash');
    if (!motionOn()) { end(); return undefined; }
    return later([[200, () => play('shutter')], [860, () => play('stamp')], [1330, () => play('stamp')], [1470, end]]);
  }, []);
  const W = 168; const N = 6;
  return (
    <View style={{ width: W, alignItems: 'center' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={92} height={52} viewBox="12 14 76 39"><Path d="M18 50L14 24a3 3 0 0 1 5 -2.6L34 35L47.5 17a3.2 3.2 0 0 1 5 0L66 35L81 21.4a3 3 0 0 1 5 2.6L82 50Z" fill={C.gold} /></Svg>
      <View style={{ width: W + 16, height: 12, borderTopLeftRadius: 8, borderTopRightRadius: 8, backgroundColor: C.brand, marginTop: 3 }} />
      <View style={{ position: 'absolute', top: 67, width: W + 16, flexDirection: 'row', zIndex: 3 }}>
        {Array.from({ length: N }, (_, i) => <View key={i} style={{ flex: 1, height: 28, borderBottomLeftRadius: 16, borderBottomRightRadius: 16, backgroundColor: i % 2 ? '#fff' : C.gold, boxShadow: '0 3px 5px rgba(27,27,58,0.22)' }} />)}
      </View>
      <View style={{ width: W, height: 150, borderBottomLeftRadius: 12, borderBottomRightRadius: 12, overflow: 'hidden', backgroundColor: '#FFF8E8', borderWidth: 5, borderTopWidth: 0, borderColor: C.brand }}>
        {[52, 98].map((y, r) => (
          <View key={y} style={{ position: 'absolute', top: y, left: 14, right: 14, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-around', borderBottomWidth: 3, borderBottomColor: '#D9C08A', height: 32 }}>
            {[C.gold, C.accent, '#E07A5F', C.green].map((c, i) => <View key={i} style={{ width: 16, height: [20, 27, 16, 23][(i + r) % 4], borderRadius: 3, backgroundColor: c }} />)}
          </View>
        ))}
        <View style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#2A2A52', justifyContent: 'space-evenly' }, anim.shut]}>
          {Array.from({ length: 11 }, (_, i) => <View key={i} style={{ height: 2, backgroundColor: 'rgba(255,255,255,0.14)' }} />)}
        </View>
      </View>
      <Stamp text="تسكّر" color={C.gold} delay={1120} style={{ position: 'absolute', bottom: 38, zIndex: 4, backgroundColor: '#2A2A52' }} />
    </View>
  );
}

// أول بيعة بالنهار: استفتاحية، ورق ذهبي بيطلع بهدوء
export function Opening({ shopId, sale }) {
  const [first, setFirst] = useState(false);
  useEffect(() => {
    if (sale.offline) return undefined;
    let live = true;
    supabase.rpc('today_summary', { p_shop: shopId }).then(({ data }) => { if (live && data && Number(data.invoices) === 1) setFirst(true); }, () => {});
    return () => { live = false; };
  }, []);
  if (!first) return null;
  return (
    <View style={[{ alignItems: 'center' }, anim.enter, anim.delay(350)]}>
      <View pointerEvents="none" style={{ position: 'absolute', top: 10, left: 0, right: 0, height: 0 }}>
        {Array.from({ length: 12 }, (_, i) => <View key={i} style={[{ position: 'absolute', left: `${4 + ((i * 37) % 92)}%`, top: (i % 3) * 8, width: 8 + (i % 3) * 3, height: 8 + (i % 3) * 3, borderRadius: i % 2 ? 99 : 3, backgroundColor: i % 3 === 2 ? C.accent : C.gold }, anim.petal, anim.delay(400 + (i * 170) % 1300)]} />)}
      </View>
      <View style={{ backgroundColor: C.goldSoft, borderRadius: 99, paddingHorizontal: 16, paddingVertical: 8 }}>
        <T weight="semibold" style={{ fontSize: 14, color: '#6B4A00', textAlign: 'center' }}>استفتاحية مباركة! أول بيعة اليوم</T>
      </View>
    </View>
  );
}
