// شاشة فاضية؟ محل صغير بتتمايل مظلته، وكلمة لطيفة، بدل سطر رمادي
import React from 'react';
import { View } from 'react-native';
import { C, T, Svg, Path } from './ui';
import { anim } from './fx';

const ART = {
  shop: ['M22 58h56v26H22z', 'M34 84V68h14v16M56 66h14v9H56z'],
  book: ['M30 56h40a4 4 0 0 1 4 4v24a4 4 0 0 1 -4 4H30a4 4 0 0 1 -4 -4V60a4 4 0 0 1 4 -4z', 'M50 56v32M33 65h10M33 72h10M57 65h10M57 72h6'],
  box: ['M24 58h52v28H24z', 'M24 58l8 -6h36l8 6M43 58v9h14v-9'],
  coin: ['M50 54a16 16 0 1 0 0.010 0z', 'M50 61v18M55 65h-7a4 4 0 0 0 0 8h4a4 4 0 0 1 0 8h-7'],
};
export function Empty({ art = 'shop', text, sub }) {
  const [body, lines] = ART[art];
  return (
    <View style={[{ alignItems: 'center', gap: 6, paddingVertical: 22, paddingHorizontal: 12 }, anim.enter]}>
      <View>
        <Svg width={104} height={92} viewBox="6 8 88 84">
          <Path d={body} fill="#fff" stroke={C.accent} strokeWidth={2.4} strokeLinejoin="round" />
          <Path d={lines} fill="none" stroke={C.accent} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
        <View style={[{ position: 'absolute', top: 0, left: 0 }, anim.sway]}>
          <Svg width={104} height={92} viewBox="6 8 88 84">
            <Path d="M16 34h17v10a8.500 8.500 0 0 1 -17 0ZM50 34h17v10a8.500 8.500 0 0 1 -17 0Z" fill="#fff" stroke="#E7D3A0" strokeWidth={1} />
            <Path d="M33 34h17v10a8.500 8.500 0 0 1 -17 0ZM67 34h17v10a8.500 8.500 0 0 1 -17 0Z" fill={C.gold} />
            <Path d="M14 27h72v8H14z" fill={C.brand} />
          </Svg>
        </View>
      </View>
      <T weight="medium" style={{ fontSize: 14, textAlign: 'center' }}>{text}</T>
      {sub ? <T style={{ fontSize: 12, color: C.muted, textAlign: 'center', lineHeight: 19 }}>{sub}</T> : null}
    </View>
  );
}
