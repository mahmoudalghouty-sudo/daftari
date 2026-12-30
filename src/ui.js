import React, { useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { anim, play, motionOn } from './fx';
import { StageCtx } from './stage';
import { View, Text, Pressable, ScrollView, ActivityIndicator, StyleSheet, Platform, useWindowDimensions } from 'react-native';
import Svg, { Path, Circle, Rect } from './svg';
import { TextInput } from './Input';
import { useBack } from './back';

export const C = {
  brand: '#1B1B3A', accent: '#33337F', accentSoft: '#ECECF8', accentTint: '#F8F8FD', gold: '#F2B134', goldSoft: '#FDF1D6', ink: '#0F172A', muted: '#5B6478',
  line: '#D6DDEA', lineSoft: '#E3E8F1', bg: '#FFFFFF', page: '#F5F5FA',
  green: '#15803D', greenSoft: '#F0FDF4', red: '#B42318', redSoft: '#FEF2F2',
};
export const F = {
  regular: 'ReadexPro_400Regular', medium: 'ReadexPro_500Medium', semibold: 'ReadexPro_600SemiBold', bold: 'ReadexPro_700Bold',
};

export function T({ style, weight = 'regular', ...p }) {
  // العناوين: سطرها أعلى شوي عشان حروف زي «ع» و«ج» ما تلزق باللي تحتها
  const fs = p.accessibilityRole === 'header' ? Number((StyleSheet.flatten(style) || {}).fontSize) || 0 : 0;
  return <Text {...p} style={[{ fontFamily: F[weight], color: C.ink, textAlign: 'right', writingDirection: 'rtl' }, fs ? { lineHeight: Math.round(fs * 1.5) } : null, style]} />;
}

// تابلت أو لابتوب: الشاشات بتوسع بدل ما تضل عمود تلفون بالنص
export const useWide = () => useWindowDimensions().width >= 720;
export function Screen({ children, scroll = true, bg = C.bg, footer, narrow, wideMax = 760 }) {
  const max = useWide() && !narrow ? wideMax : 480;
  const staged = useContext(StageCtx); // المسرح بيحرّكها هو
  const inner = <View style={[s.screen, { backgroundColor: bg, maxWidth: max }, staged ? null : anim.enter]}>{children}</View>;
  if (!scroll) return <View style={{ flex: 1, backgroundColor: bg }}>{inner}</View>;
  const page = (
    <ScrollView style={{ flex: 1, backgroundColor: bg }} contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
      {inner}
    </ScrollView>
  );
  if (!footer) return page;
  // الزر الأساسي بيضل ظاهر تحت مهما طولت الصفحة
  return (
    <View style={{ flex: 1, backgroundColor: bg }}>
      {page}
      <View style={{ backgroundColor: bg, borderTopWidth: 1, borderTopColor: C.lineSoft }}>
        <View style={{ width: '100%', maxWidth: max, alignSelf: 'center', paddingHorizontal: Platform.OS === 'web' ? 'min(24px, 5vw)' : 24, paddingVertical: 10, gap: 8 }}>{footer}</View>
      </View>
    </View>
  );
}
// جزئين: جنب بعض على التابلت، وتحت بعض على التلفون
export function Split({ a, b, bWidth }) {
  if (!useWide()) return <>{a}{b}</>;
  return (
    <View style={{ flexDirection: 'row', gap: 16, alignItems: 'flex-start' }}>
      <View style={{ flex: 1, minWidth: 0, gap: 20 }}>{a}</View>
      <View style={[{ minWidth: 0, gap: 20 }, bWidth ? { width: bWidth } : { flex: 1 }, bWidth && Platform.OS === 'web' ? { position: 'sticky', top: 16 } : null]}>{b}</View>
    </View>
  );
}
// إشي طلع جديد تحت: الصفحة بتنزل لحالها لحد ما يبين
export function Reveal({ children, on }) {
  const box = useRef(null);
  useEffect(() => {
    const t = setTimeout(() => { const el = box.current; if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest', behavior: motionOn() ? 'smooth' : 'auto' }); }, 60);
    return () => clearTimeout(t);
  }, [on]);
  return <View ref={box}>{children}</View>;
}
// رسالة الخطأ بتروح أول ما التاجر يصلّح اللي كاتبه
export const useClear = (set, on) => useEffect(() => { set(''); }, on);

// نافذة فوق كل الشاشة: بتطلع برّا الصفحة عشان ما تتأثر بطولها ولا بحركتها
export function Overlay({ children, z = 900, bg = 'rgba(15,23,42,0.45)', label, onBack }) {
  useBack(onBack, 2, !!onBack);
  const box = useRef(null);
  // بتطلع من تحت مع هبّة خفيفة، ولما تتسكّر بتنزل بنعومة بدل ما تختفي فجأة
  useLayoutEffect(() => {
    const el = box.current;
    if (Platform.OS !== 'web' || !el) return undefined;
    play('sheet');
    if (motionOn()) el.animate([{ backgroundColor: 'rgba(15,23,42,0)' }, { backgroundColor: bg }], { duration: 220 });
    return () => {
      play('close');
      if (!motionOn() || !el.isConnected) return;
      const g = el.cloneNode(true);
      g.setAttribute('data-ghost', ''); g.setAttribute('aria-hidden', 'true'); g.removeAttribute('aria-modal'); g.inert = true; g.style.pointerEvents = 'none';
      document.body.appendChild(g);
      const end = () => g.remove();
      g.animate([{ backgroundColor: bg }, { backgroundColor: 'rgba(15,23,42,0)' }], { duration: 220, fill: 'forwards' }).onfinish = end;
      if (g.lastElementChild) g.lastElementChild.animate([{ transform: 'none' }, { transform: 'translateY(100%)' }], { duration: 220, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' });
      setTimeout(end, 500);
    };
  }, []);
  const ui = (
    <View ref={box} style={{ position: Platform.OS === 'web' ? 'fixed' : 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: z, backgroundColor: bg, justifyContent: 'flex-end', direction: 'rtl' }} accessibilityViewIsModal accessibilityLabel={label}>
      {children}
    </View>
  );
  if (Platform.OS === 'web' && typeof document !== 'undefined') return require('react-dom').createPortal(ui, document.body);
  return ui;
}

export function BackButton({ onPress }) {
  useBack(onPress);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="ارجع" style={s.back}>
      <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={C.ink} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Path d="M9 6l6 6-6 6" /></Svg>
    </Pressable>
  );
}

export function Title({ title, sub }) {
  return (
    <View style={{ gap: 6 }}>
      <T weight="semibold" style={{ fontSize: 26 }} accessibilityRole="header">{title}</T>
      {sub ? <T style={{ fontSize: 14, color: C.muted, lineHeight: 22 }}>{sub}</T> : null}
    </View>
  );
}

export function Steps({ n, of = 3, onBack }) {
  return (
    <View style={s.rowCenter}>
      <BackButton onPress={onBack} />
      <View style={{ flex: 1, gap: 6, marginEnd: 14 }}>
        <T style={{ fontSize: 12, color: C.muted }}>خطوة {n} من {of}</T>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {Array.from({ length: of }, (_, i) => i + 1).map((i) => <View key={i} style={{ flex: 1, height: 6, borderRadius: 99, backgroundColor: i <= n ? C.brand : C.lineSoft }} />)}
        </View>
      </View>
    </View>
  );
}

export function Field({ label, value, onChangeText, placeholder, secure, prefix, ltr, keyboardType, autoCapitalize = 'none', error, amount }) {
  const [focus, setFocus] = useState(false);
  const [show, setShow] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <T weight="medium" style={{ fontSize: 13 }}>{label}</T>
      <View style={[s.field, { borderColor: error ? C.red : focus ? C.accent : C.line, borderWidth: focus || error ? 2 : 1 }]}>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor="#94A3B8"
          secureTextEntry={secure && !show}
          keyboardType={keyboardType}
          amount={amount}
          autoCapitalize={autoCapitalize}
          autoCorrect={false}
          onFocus={() => setFocus(true)}
          onBlur={() => setFocus(false)}
          accessibilityLabel={label}
          style={[s.input, { textAlign: ltr ? 'left' : 'right', writingDirection: ltr ? 'ltr' : 'rtl' }]}
        />
        {secure ? (
          <Pressable onPress={() => setShow(!show)} accessibilityRole="button" accessibilityLabel={show ? 'خبّي كلمة المرور' : 'ورجيني كلمة المرور'} style={{ padding: 6 }}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={C.muted} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><Path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><Circle cx="12" cy="12" r="3" /></Svg>
          </Pressable>
        ) : null}
        {prefix ? <T style={{ writingDirection: 'ltr', fontSize: 14, color: C.muted, borderLeftWidth: 1, borderLeftColor: C.lineSoft, paddingLeft: 10 }}>{prefix}</T> : null}
      </View>
    </View>
  );
}

export function Button({ title, onPress, kind = 'primary', loading, disabled }) {
  const primary = kind === 'primary'; const danger = kind === 'danger'; const gold = kind === 'gold'; // الذهبي لخطوات البيع بس
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      style={({ pressed }) => [s.btn, primary || gold ? { backgroundColor: gold ? C.gold : C.brand } : { borderWidth: 1, borderColor: C.line, backgroundColor: C.bg },
        (disabled || loading) && { opacity: 0.55 }, pressed && { opacity: 0.85 }]}
    >
      {loading ? <ActivityIndicator color={primary ? '#fff' : C.accent} /> :
        <T weight={primary || gold ? 'bold' : 'medium'} style={{ fontSize: 17, color: primary ? '#fff' : gold ? C.brand : danger ? C.red : C.ink, textAlign: 'center' }}>{title}</T>}
    </Pressable>
  );
}

export function LinkText({ title, onPress, color = C.accent }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="link" style={{ paddingVertical: 6 }}>
      <T weight="semibold" style={{ fontSize: 14, color }}>{title}</T>
    </Pressable>
  );
}

export function Notice({ text, kind = 'error' }) {
  useEffect(() => { if (text && kind === 'error') play('error'); if (text && kind === 'ok') play('success'); }, [text, kind]);
  const box = useRef(null);
  useEffect(() => { const el = box.current; if (Platform.OS === 'web' && text && kind !== 'info' && el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, [text, kind]);
  if (!text) return null;
  const map = { error: [C.redSoft, C.red], ok: [C.greenSoft, C.green], info: [C.accentTint, '#334155'] };
  return (
    <View ref={box} key={text} style={[{ backgroundColor: map[kind][0], borderRadius: 14, padding: 12 }, kind === 'error' ? anim.shake : anim.enter]}>
      <T style={{ fontSize: 13, lineHeight: 21, color: map[kind][1] }}>{text}</T>
    </View>
  );
}

// رقم بيعدّ من القديم للجديد بنعومة
export function CountUp({ value, format = (x) => String(x), style, weight }) {
  const [shown, setShown] = useState(Number(value) || 0);
  const from = useRef(Number(value) || 0);
  useEffect(() => {
    const to = Number(value) || 0; const a = from.current;
    if (a === to || typeof requestAnimationFrame === 'undefined') { setShown(to); from.current = to; return; }
    const t0 = Date.now(); let raf;
    const step = () => { const k = Math.min(1, (Date.now() - t0) / 700); const e = 1 - Math.pow(1 - k, 3); setShown(Math.round((a + (to - a) * e) * 100) / 100); if (k < 1) raf = requestAnimationFrame(step); else from.current = to; };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <T weight={weight} style={style}>{format(shown)}</T>;
}

export const s = StyleSheet.create({
  screen: { flex: 1, width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: Platform.OS === 'web' ? 'min(24px, 5vw)' : 24, paddingTop: Platform.OS === 'web' ? 24 : 56, paddingBottom: 32, gap: 20 },
  rowCenter: { flexDirection: 'row', alignItems: 'center' },
  back: { width: 44, height: 44, borderRadius: 14, borderWidth: 1, borderColor: C.lineSoft, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  field: { height: 52, overflow: 'hidden', minWidth: 0, borderRadius: 14, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, gap: 8, backgroundColor: C.bg },
  input: { flex: 1, minWidth: 0, width: '100%', fontFamily: F.regular, fontSize: 15, color: C.ink, height: '100%', outlineStyle: 'none', paddingHorizontal: 0 },
  btn: { height: 58, borderRadius: 18, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
});

export { Svg, Path, Circle, Rect };
