// سما فوق كرت مبيعات اليوم: بتتغيّر مع النهار. شمس الصبح، ضو الضهر، غروب، وقمر ونجوم بالليل.
// كلها ألوان هادية ورا الأرقام، وما بتأثر على القراءة.
import React from 'react';
import { View } from 'react-native';
import Svg, { Path } from './svg';
import { anim } from './fx';

const fill = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 };
export const skyNow = (h = new Date().getHours()) => (h >= 5 && h < 10 ? 'morning' : h >= 10 && h < 16 ? 'noon' : h >= 16 && h < 19 ? 'sunset' : 'night');
const LOOK = {
  morning: ['linear-gradient(200deg,#1B1B3A 30%,#3A3A78 75%,#6A5C93 100%)', 'rgba(242,177,52,.62)', '#FFD77A'],
  noon: ['linear-gradient(200deg,#1B1B3A 25%,#2D3676 70%,#41539B 100%)', 'rgba(255,214,120,.48)', '#FFE7A8'],
  sunset: ['linear-gradient(200deg,#1B1B3A 30%,#46305F 72%,#8A4A5C 100%)', 'rgba(240,134,72,.62)', '#FFB26B'],
  night: ['linear-gradient(200deg,#15152F 25%,#1F1F48 70%,#2C2C63 100%)', 'rgba(170,176,240,.30)', '#F4EFD9'],
};
// بس بالزاوية الفاضية فوق: نجمة جنب رقم بتنقرا فاصلة
const STARS = [[8, 9, 3], [17, 20, 2], [30, 7, 2], [37, 19, 3], [46, 9, 2], [25, 14, 2], [5, 24, 2]];

export function Sky() {
  const k = skyNow(); const [bg, glow, disc] = LOOK[k]; const night = k === 'night';
  return (
    <View pointerEvents="none" style={[fill, { backgroundImage: bg }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[{ position: 'absolute', left: -70, top: -80, width: 260, height: 260 }, anim.dawn]}>
        <View style={[{ width: 260, height: 260, borderRadius: 130, backgroundImage: `radial-gradient(circle,${glow} 0%,rgba(255,255,255,0) 68%)` }, anim.breathe]} />
        {night
          ? <View style={{ position: 'absolute', left: 108, top: 104 }}><Svg width={46} height={46} viewBox="0 0 24 24"><Path d="M20 14.500A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500Z" fill={disc} /></Svg></View>
          : <View style={{ position: 'absolute', left: 106, top: 104, width: 48, height: 48, borderRadius: 24, backgroundColor: disc, boxShadow: `0 0 34px ${disc}` }} />}
      </View>
      {night ? STARS.map(([x, y, s], i) => <View key={i} style={[{ position: 'absolute', left: `${x}%`, top: `${y}%`, width: s, height: s, borderRadius: s, backgroundColor: '#fff' }, anim.twinkle, anim.delay(i * 430)]} />)
        : <View style={[{ position: 'absolute', left: 34, top: 62 }, anim.drift]}><Svg width={74} height={30} viewBox="0 0 74 30"><Path d="M12 26a9 9 0 0 1 1 -18a14 14 0 0 1 26 -2a10 10 0 0 1 15 7a7 7 0 0 1 6 13Z" fill="rgba(255,255,255,.22)" /></Svg></View>}
    </View>
  );
}
