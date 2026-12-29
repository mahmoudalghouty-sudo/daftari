// لمستين خاصات بدفتري: الفاتورة بتنطبع وبتنختم، والدفتر بيتسكّر آخر النهار
import React, { useEffect } from 'react';
import { View } from 'react-native';
import { C, T, Svg, Path } from './ui';
import { anim, play, motionOn } from './fx';
import { money, kg } from './store';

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
  const wait = sale.method === 'transfer' && sale.transfer_status === 'pending';
  const [text, color] = sale.method === 'debt' ? ['دين', C.red] : wait ? ['بانتظار التحويل', '#B45309'] : ['مدفوع', C.green];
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
            {top.map((l, i) => <Row key={i} a={l.name} b={l.weight ? kg(l.qty) : `× ${l.qty}`} />)}
            {more > 0 ? <T style={{ fontSize: 12, color: C.muted }}>+ {more} كمان</T> : null}
            <Dash />
            <Row strong a="المجموع" b={money(sale.total, cur)} />
          </View>
          <Svg width="100%" height={9} viewBox="0 0 240 9" preserveAspectRatio="none"><Path d={`M0 0H240V1${Array.from({ length: 20 }, (_, i) => `L${234 - i * 12} 9L${228 - i * 12} 1`).join('')}Z`} fill="#fff" /></Svg>
        </View>
      </View>
      <Stamp text={text} color={color} style={{ marginTop: -22, backgroundColor: 'rgba(255,255,255,0.9)' }} />
    </View>
  );
}

export function ClosingBook({ exact }) {
  useEffect(() => {
    const end = () => play(exact ? 'success' : 'cash');
    if (!motionOn()) { end(); return undefined; }
    return later([[600, () => play('stamp')], [1180, () => play('stamp')], [1320, end]]);
  }, []);
  const W = 132; const H = 172;
  return (
    <View style={[{ width: W, height: H }, anim.bookIn]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={{ position: 'absolute', top: 4, bottom: 4, left: 4, right: 0, backgroundColor: '#fff', borderRadius: 8, padding: 16, gap: 13, borderWidth: 1, borderColor: C.lineSoft }}>
        {[1, 0.8, 0.95, 0.6, 0.85, 0.5].map((w, i) => <View key={i} style={{ height: 5, borderRadius: 5, width: `${w * 100}%`, backgroundColor: i === 5 ? C.blue : C.lineSoft }} />)}
      </View>
      <View style={[{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: C.blue, borderTopLeftRadius: 14, borderBottomLeftRadius: 14, borderTopRightRadius: 6, borderBottomRightRadius: 6, alignItems: 'center', justifyContent: 'center', transformOrigin: 'right center', boxShadow: '0 14px 30px rgba(15,23,42,0.18)' }, anim.cover]}>
        <View style={{ position: 'absolute', top: 0, bottom: 0, right: 12, width: 2, backgroundColor: 'rgba(255,255,255,0.28)' }} />
        <T weight="bold" style={[{ fontSize: 54, color: '#fff', textAlign: 'center' }, anim.enter, anim.delay(430)]}>د</T>
        <Stamp text="تسكّر" color="#fff" delay={970} style={{ position: 'absolute', bottom: 16, borderWidth: 2, backgroundColor: C.blue }} />
      </View>
    </View>
  );
}
