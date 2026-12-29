import React, { useState } from 'react';
import { View, Pressable } from 'react-native';
import { T, C, F } from './ui';
import { MAIN_CUR, CUR, searchCur } from './currencies';
import { TextInput } from './Input';

// الأربع عملات قدامه، و«عملتك مش موجودة؟» بتفتح كل العملات مع بحث
export function CurrencyPicker({ value, onChange }) {
  const [open, setOpen] = useState(!MAIN_CUR.includes(value) && !!value);
  const [q, setQ] = useState('');
  const tile = (code) => {
    const c = CUR[code]; const on = value === code;
    return (
      <Pressable key={code} onPress={() => { onChange(code); setOpen(false); }} accessibilityRole="radio" accessibilityLabel={c.name} accessibilityState={{ checked: on }}
        style={{ width: '48%', flexGrow: 1, minHeight: 72, borderRadius: 16, borderWidth: on ? 2 : 1, borderColor: on ? C.accent : C.lineSoft, backgroundColor: on ? C.accentSoft : '#fff', flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12 }}>
        <View style={{ width: 42, height: 42, borderRadius: 12, backgroundColor: on ? '#fff' : C.page, alignItems: 'center', justifyContent: 'center' }}>
          <T weight="bold" style={{ fontSize: c.sym.length > 1 ? 13 : 18, color: on ? C.accent : C.ink, textAlign: 'center' }}>{c.sym}</T>
        </View>
        <View style={{ flex: 1 }}>
          <T weight="semibold" style={{ fontSize: 15, color: on ? C.accent : C.ink }}>{c.name}</T>
          <T style={{ fontSize: 11, color: C.muted }}>{c.country}</T>
        </View>
      </Pressable>
    );
  };
  const other = value && !MAIN_CUR.includes(value) ? CUR[value] : null;
  const list = open ? searchCur(q).filter(([c]) => !MAIN_CUR.includes(c)) : [];
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{MAIN_CUR.map(tile)}</View>
      {other && !open ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 16, borderWidth: 2, borderColor: C.accent, backgroundColor: C.accentSoft, padding: 12 }}>
          <T weight="bold" style={{ fontSize: 16, color: C.accent }}>{other.sym}</T>
          <T weight="semibold" style={{ flex: 1, fontSize: 15, color: C.accent }}>{other.name} · {other.country}</T>
          <Pressable onPress={() => setOpen(true)} accessibilityRole="button"><T weight="medium" style={{ fontSize: 13, color: C.accent }}>غيّر</T></Pressable>
        </View>
      ) : null}
      {!open ? (
        <Pressable onPress={() => setOpen(true)} accessibilityRole="button" style={{ height: 50, borderRadius: 14, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#B8C4DA', alignItems: 'center', justifyContent: 'center' }}>
          <T weight="semibold" style={{ fontSize: 15, color: C.accent, textAlign: 'center' }}>عملتك مش موجودة؟ اختار من كل العملات</T>
        </Pressable>
      ) : (
        <View style={{ borderRadius: 18, borderWidth: 1, borderColor: C.lineSoft, backgroundColor: '#fff', padding: 12, gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.page, borderRadius: 12, paddingHorizontal: 12, height: 46 }}>
            <TextInput value={q} onChangeText={setQ} placeholder="دوّر على عملتك أو بلدك" placeholderTextColor="#94A3B8" accessibilityLabel="دوّر على عملة"
              style={{ flex: 1, fontFamily: F.regular, fontSize: 15, color: C.ink, textAlign: 'right', outlineStyle: 'none' }} />
          </View>
          <View style={{ maxHeight: 280, overflow: 'scroll' }}>
            {list.map(([code, sym, name, country]) => (
              <Pressable key={code} onPress={() => { onChange(code); setOpen(false); setQ(''); }} accessibilityRole="radio" accessibilityState={{ checked: value === code }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: '#EEF1F6' }}>
                <T weight="semibold" style={{ width: 46, fontSize: 14, color: C.muted }}>{sym}</T>
                <T style={{ flex: 1, fontSize: 15, color: value === code ? C.accent : C.ink }}>{name}</T>
                <T style={{ fontSize: 12, color: C.muted }}>{country}</T>
              </Pressable>
            ))}
            {list.length === 0 ? <T style={{ fontSize: 13, color: C.muted, paddingVertical: 10 }}>ما لقينا عملة بهالاسم</T> : null}
          </View>
          <Pressable onPress={() => { setOpen(false); setQ(''); }} accessibilityRole="button" style={{ alignSelf: 'center', padding: 6 }}><T style={{ fontSize: 13, color: C.muted }}>سكّر</T></Pressable>
        </View>
      )}
    </View>
  );
}
