// نسخة الملابس: البيع بالصور، اللون والمقاس، الدفع
import React, { useEffect, useMemo, useState } from 'react';
import { View, Pressable, Image, Linking, Platform, useWindowDimensions } from 'react-native';
import { Overlay, C, F, T, Screen, Button, Notice, Svg, Path, useWide, Split } from '../ui';
import { supabase, niceError } from '../supabase';
import { useShop, money, num, count, offerSavings } from '../store';
import { Chips } from './Inventory';
import { CustomerPicker, waNumber } from './Debts';
import { sendSale, isOnline } from '../offline';
import { BarcodeScanner } from '../Scanner';
import { Done, cashChips, usePoints, PointsUse } from './Cashier';
import { anim, play, fly } from '../fx';
import { Stage } from '../stage';
import { TextInput } from '../Input';
import { has, latin, best } from '../text';
import { useBack } from '../back';
import { useKept } from '../kept';
import { useSplit, SplitToggle, SplitBox } from '../SplitPay';

export const I = ({ d, size = 20, color = C.ink, w = 2 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round"><Path d={d} /></Svg>
);
export const IC = {
  swap: 'M7 4L3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7',
  bookmark: 'M6 3h12v18l-6-4-6 4z',
  box: 'M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8',
  search: 'M11 19a8 8 0 100-16 8 8 0 000 16zM21 21l-4.3-4.3',
  scan: 'M4 7V5a1 1 0 011-1h2M17 4h2a1 1 0 011 1v2M20 17v2a1 1 0 01-1 1h-2M7 20H5a1 1 0 01-1-1v-2M7 12h10',
  close: 'M6 6l12 12M18 6L6 18',
  bell: 'M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 10-12 0v3.2c0 .5-.2 1-.6 1.4L4 17h5m6 0a3 3 0 01-6 0',
  check: 'M5 12l5 5 9-10',
  hanger: 'M12 6a2 2 0 112 2c-1 .5-2 1.2-2 2.5M12 10.5L3 17h18z',
  tag: 'M3 12V4h8l10 10-8 8zM7.5 8.5h.01',
  pct: 'M19 5L5 19M7 9a2 2 0 100-4 2 2 0 000 4zM17 19a2 2 0 100-4 2 2 0 000 4z',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.5 2.9 1-6.1-4.4-4.3 6.1-.9z',
  users: 'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21a7 7 0 0114 0',
  warn: 'M12 9v4M12 17h.01M10.3 3.9L2 18a2 2 0 001.7 3h16.6a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z',
  cam: 'M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.5 3.5 0 100-7 3.5 3.5 0 000 7z',
  wa: 'M3 21l1.6-4.7A8.5 8.5 0 1112 20.5a8.4 8.4 0 01-4-1z',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
};

// ── الألوان والمقاسات
export const COLORS = [
  ['أسود', '#111827'], ['أبيض', '#F8FAFC'], ['كحلي', '#1E3A8A'], ['رمادي', '#78716C'], ['بيج', '#D6C3A5'], ['بني', '#92400E'],
  ['زهري', '#EC4899'], ['أحمر', '#B91C1C'], ['خمري', '#7F1D1D'], ['أخضر', '#15803D'], ['زيتي', '#4D5B23'], ['أزرق', '#2563EB'],
  ['سماوي', '#38BDF8'], ['بنفسجي', '#6D28D9'], ['أصفر', '#EAB308'], ['برتقالي', '#EA580C'], ['ذهبي', '#B08D57'], ['فضي', '#A8A29E'],
];
// ألوان بيكتبها التاجر بإيده
const MORE = {
  'تركواز': '#0F766E', 'بترولي': '#134E5E', 'نبيتي': '#7F1D1D', 'عنابي': '#6B1A2B', 'موف': '#A78BBA', 'ليلكي': '#C4B5FD', 'كريمي': '#F3E9D2', 'أوف وايت': '#F5F1E6',
  'سكري': '#F1E4C8', 'جملي': '#B5835A', 'كاكي': '#8A7F5C', 'خردلي': '#C9971C', 'سلموني': '#F4A08A', 'مرجاني': '#F0705A', 'روز': '#E8B4B8', 'فوشي': '#D6247E',
  'فستقي': '#A3C46A', 'منت': '#9FD8C4', 'نعناعي': '#9FD8C4', 'زمردي': '#047857', 'نيلي': '#3730A3', 'فحمي': '#374151', 'رصاصي': '#6B7280', 'سكني': '#8B8F98', 'بنفسج': '#6D28D9', 'وردي': '#EC4899', 'بيبي بلو': '#BAE0F7',
};
export const hexOf = (name) => {
  const n = String(name || '').trim();
  const f = (x) => (COLORS.find((c) => c[0] === x) || [])[1] || MORE[x];
  // «أزرق غامق» بياخد لون «أزرق»
  return f(n) || f(n.split(/\s+/)[0]) || '#94A3B8';
};
export const SIZE_SETS = [
  ['abaya', '50 لـ60', ['50', '52', '54', '56', '58', '60']],
  ['letters', 'S لـXXL', ['S', 'M', 'L', 'XL', 'XXL']],
  ['num', '36 لـ46', ['36', '38', '40', '42', '44', '46']],
  ['shoes', 'أحذية 36 لـ45', ['36', '37', '38', '39', '40', '41', '42', '43', '44', '45']],
  ['kids', 'أولاد بالعمر', ['2', '4', '6', '8', '10', '12', '14']],
  ['one', 'مقاس واحد', ['واحد']],
];
export const vName = (color, size) => (color ? (size && size !== 'واحد' ? `${color} ${size}` : color) : size);

// التنزيل شغّال اليوم؟
export function saleOn(p) {
  if (!p || (p.sale_pct == null && p.sale_amt == null)) return false;
  const t = new Date(); t.setHours(0, 0, 0, 0);
  const d = (s) => new Date(s + 'T00:00:00');
  if (p.sale_from && d(p.sale_from) > t) return false;
  if (p.sale_until && d(p.sale_until) < t) return false;
  return true;
}
// نفس حساب السيرفر: سعر المقاس أو الموديل، والتنزيل ما بنزل عن سعر الشراء
export function basePrice(p, v) { return Number(v && v.price != null ? v.price : p.sell_price); }
export function markdownPrice(p, base, pct, amt) {
  const raw = pct != null ? base * (1 - pct / 100) : base - amt;
  return Math.min(base, Math.max(Math.ceil(raw - 1e-9), Math.ceil(Number(p.buy_price || 0) - 1e-9)));
}
export function effPrice(p, v) {
  const base = basePrice(p, v);
  if (!saleOn(p)) return base;
  return markdownPrice(p, base, p.sale_pct != null ? Number(p.sale_pct) : null, p.sale_amt != null ? Number(p.sale_amt) : null);
}
// ألوان الموديل بالترتيب، والمقاسات بالترتيب
export function colorsOf(p) {
  const out = [];
  for (const v of p.variants || []) {
    const k = v.color || '';
    if (!out.some((c) => c.name === k)) out.push({ name: k, hex: v.color_hex || (k ? hexOf(k) : null) });
  }
  return out;
}
export function sizesOf(p) {
  const out = [];
  for (const v of p.variants || []) { const k = v.size || (v.color ? 'واحد' : v.name); if (!out.includes(k)) out.push(k); }
  return out;
}
export const sizeOf = (v) => v.size || (v.color ? 'واحد' : v.name);
export const findVar = (p, color, size) => (p.variants || []).find((v) => (v.color || '') === (color || '') && sizeOf(v) === size);
export const missingOf = (p) => (p.variants || []).filter((v) => Number(v.qty) <= 0);

export function Dot({ hex, size = 12, ring }) {
  return <View style={{ width: size, height: size, borderRadius: size, backgroundColor: hex || '#CBD5E1', borderWidth: hex && /^#F[0-9A-F]F/i.test(hex) ? 1 : 0, borderColor: C.line, ...(ring ? { outlineWidth: 2, outlineColor: C.accent, outlineStyle: 'solid', outlineOffset: 2 } : {}) }} />;
}

// صورة الموديل، أو شماعة بلون الموديل لو ما في صورة
const TINTS = [['#EEF1F6', '#334155'], ['#F5F3FF', '#6D28D9'], ['#ECFDF3', '#15803D'], ['#EFF6FF', '#1E3A8A'], ['#FFF4E5', '#92400E'], ['#FDF2F8', '#BE185D']];
export function Photo({ p, h = 110, radius = 14, style }) {
  const [bad, setBad] = useState(false);
  if (p && p.image_url && !bad) {
    return <Image source={{ uri: p.image_url }} onError={() => setBad(true)} accessibilityLabel={p.name} style={[{ width: '100%', height: h, borderRadius: radius, backgroundColor: '#EEF1F6' }, style]} resizeMode="cover" />;
  }
  const code = String((p && p.id) || 'x').split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  const [bg, fg] = TINTS[code % TINTS.length];
  return (
    <View style={[{ width: '100%', height: h, borderRadius: radius, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }, style]}>
      <I d={IC.hanger} size={Math.min(44, h * 0.42)} color={fg} w={1.6} />
    </View>
  );
}

export function Sheet({ children, close, label }) {
  return (
    <Overlay label={label} onBack={close}>
      <Pressable onPress={close} style={{ flex: 1 }} accessibilityLabel="سكّر" />
      <View style={[{ backgroundColor: '#fff', borderTopLeftRadius: 26, borderTopRightRadius: 26, padding: 18, paddingBottom: 26, gap: 14, maxWidth: 520, width: '100%', alignSelf: 'center', maxHeight: '92%', overflow: 'scroll' }, anim.slideUp]}>
        {children}
      </View>
    </Overlay>
  );
}
export const CloseX = ({ onPress }) => (
  <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="سكّر" style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: C.page, alignItems: 'center', justifyContent: 'center' }}>
    <I d={IC.close} size={18} />
  </Pressable>
);
export function Check({ on, onPress, label, sub }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="checkbox" accessibilityState={{ checked: !!on }} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40 }}>
      <View style={{ width: 24, height: 24, borderRadius: 7, backgroundColor: on ? C.brand : '#fff', borderWidth: on ? 0 : 1.5, borderColor: C.line, alignItems: 'center', justifyContent: 'center' }}>
        {on ? <I d={IC.check} size={14} color="#fff" w={3} /> : null}
      </View>
      <View style={{ flex: 1 }}>
        <T style={{ fontSize: 14 }}>{label}</T>
        {sub ? <T style={{ fontSize: 12, color: C.muted }}>{sub}</T> : null}
      </View>
    </Pressable>
  );
}
export function Pills({ items, value, onChange, small }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {items.map(([id, label]) => {
        const on = id === value;
        return (
          <Pressable key={String(id)} onPress={() => onChange(id)} accessibilityRole="radio" accessibilityState={{ checked: on }}
            style={{ height: small ? 36 : 42, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: on ? C.brand : C.lineSoft, backgroundColor: on ? C.brand : '#fff', justifyContent: 'center' }}>
            <T weight="medium" style={{ fontSize: 14, color: on ? '#fff' : C.ink }}>{label}</T>
          </Pressable>
        );
      })}
    </View>
  );
}
export function Stepper({ value, onChange, min = 1, max }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: C.lineSoft, borderRadius: 14, height: 50, backgroundColor: '#fff' }}>
      <Pressable onPress={() => onChange(max != null ? Math.min(max, value + 1) : value + 1)} accessibilityLabel="زيد" style={{ width: 44, height: 48, alignItems: 'center', justifyContent: 'center' }}><T weight="semibold" style={{ fontSize: 22, color: C.accent }}>+</T></Pressable>
      <T weight="bold" style={{ minWidth: 26, textAlign: 'center', fontSize: 16 }}>{value}</T>
      <Pressable onPress={() => onChange(Math.max(min, value - 1))} accessibilityLabel="نقّص" style={{ width: 44, height: 48, alignItems: 'center', justifyContent: 'center' }}><T weight="semibold" style={{ fontSize: 22, color: C.accent }}>−</T></Pressable>
    </View>
  );
}
export function PriceTag({ p, v, cur, size = 14 }) {
  const e = effPrice(p, v); const b = basePrice(p, v);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
      <T weight="bold" style={{ fontSize: size, color: e < b ? C.red : C.ink }}>{money(e, cur)}</T>
      {e < b ? <T style={{ fontSize: size - 3, color: C.muted, textDecorationLine: 'line-through' }}>{money(b, cur)}</T> : null}
    </View>
  );
}

// ───────────────────────── اختيار اللون والمقاس
export function ModelSheet({ p, close, onAdd, addLabel = 'ضيف للفاتورة', allowOut = false }) {
  const { shop, cur } = useShop();
  const colors = colorsOf(p);
  const firstOk = colors.find((c) => (p.variants || []).some((v) => (v.color || '') === c.name && Number(v.qty) > 0)) || colors[0] || { name: '' };
  const [color, setColor] = useState(firstOk.name);
  const sizes = sizesOf(p).filter((s) => findVar(p, color, s));
  const okSize = sizes.find((s) => Number((findVar(p, color, s) || {}).qty) > 0);
  const [size, setSize] = useState(sizes.length === 1 ? sizes[0] : null);
  const [n, setN] = useState(1);
  const [notify, setNotify] = useState(false);
  const [cust, setCust] = useState(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const v = size ? findVar(p, color, size) : null;
  const stock = v ? Number(v.qty) : 0;
  const out = v && stock <= 0;
  const alts = out ? (p.variants || []).filter((x) => sizeOf(x) === size && (x.color || '') !== color && Number(x.qty) > 0) : [];
  const price = effPrice(p, v);

  async function saveNotify() {
    setErr('');
    if (!cust) return setErr('اختار الزبون من القائمة، ولو جديد اكبس «+ زبون جديد» وبعدها «ضيفه»');
    const { error } = await supabase.from('size_requests').insert({ shop_id: shop.id, customer_id: cust.customer_id, product_id: p.id, variant_id: v ? v.id : null, wanted: vName(color, size) });
    if (error) return setErr(niceError(error));
    play('success');
    setMsg(`تمام، سجّلنا ${cust.name}. لما يوصل ${vName(color, size)} بتطلعلك بالزباين «بستنوا مقاس».`);
    setNotify(false); setCust(null);
  }

  return (
    <Sheet close={close} label={p.name}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <View style={{ width: 112 }}><Photo p={p} h={154} /></View>
        <View style={{ flex: 1, gap: 4 }}>
          <T weight="bold" style={{ fontSize: 18 }}>{p.name}</T>
          {p.model_no ? <T style={{ fontSize: 12, color: C.muted }}>موديل {p.model_no}</T> : null}
          <PriceTag p={p} v={v} cur={cur} size={18} />
        </View>
        <CloseX onPress={close} />
      </View>

      {colors.length > 1 || (colors[0] && colors[0].name) ? (
        <View style={{ gap: 8 }}>
          <T weight="medium" style={{ fontSize: 13, color: C.muted }}>اللون</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
            {colors.map((c) => {
              const on = c.name === color;
              const has = (p.variants || []).some((x) => (x.color || '') === c.name && Number(x.qty) > 0);
              return (
                <Pressable key={c.name} onPress={() => { setColor(c.name); setMsg(''); if (size && !findVar(p, c.name, size)) setSize(null); }} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={c.name}
                  style={{ alignItems: 'center', gap: 4, opacity: has ? 1 : 0.45 }}>
                  <View style={{ width: 38, height: 38, borderRadius: 19, borderWidth: 2, borderColor: on ? C.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}><Dot hex={c.hex} size={28} /></View>
                  <T weight={on ? 'semibold' : 'regular'} style={{ fontSize: 12, color: on ? C.ink : C.muted }}>{c.name}</T>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}

      <View style={{ gap: 8 }}>
        <T weight="medium" style={{ fontSize: 13, color: C.muted }}>المقاس{color ? ` · ${color}` : ''}</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {sizes.map((s) => {
            const x = findVar(p, color, s); const q = Number(x.qty); const on = s === size;
            return (
              <Pressable key={s} onPress={() => { setSize(s); setN(1); setMsg(''); }} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`مقاس ${s}، ${q > 0 ? 'باقي ' + q : 'خلص'}`}
                style={{ width: '31%', flexGrow: 1, height: 58, borderRadius: 14, borderWidth: on ? 2 : 1, borderColor: on ? C.accent : q > 0 ? C.lineSoft : '#F1F5F9', backgroundColor: on ? C.accentTint : q > 0 ? '#fff' : '#F8FAFC', alignItems: 'center', justifyContent: 'center' }}>
                <T weight="bold" style={{ fontSize: 17, color: q > 0 ? C.ink : '#94A3B8' }}>{s}</T>
                <T style={{ fontSize: 11, color: q > 0 ? C.muted : C.red }}>{q > 0 ? `باقي ${q}` : 'خلص'}{x.price != null && Number(x.price) !== Number(p.sell_price) ? ` · ${money(effPrice(p, x), cur)}` : ''}</T>
              </Pressable>
            );
          })}
        </View>
        {!sizes.length ? <T style={{ color: C.muted }}>ما في مقاسات مسجّلة لهاد الموديل.</T> : null}
        {!okSize && sizes.length ? <T style={{ fontSize: 12, color: C.red }}>كل مقاسات هاللون خلصت</T> : null}
      </View>

      {out ? (
        <View style={{ backgroundColor: '#FFF8F0', borderWidth: 1, borderColor: '#FED7AA', borderRadius: 16, padding: 14, gap: 8 }}>
          <T weight="semibold" style={{ color: '#9A3412' }}>المقاس {size} خلص{color ? ` باللون ${color === 'أسود' || color === 'أبيض' || color === 'أحمر' || color === 'أخضر' || color === 'أزرق' || color === 'أصفر' ? 'ال' + color : color}` : ''}</T>
          {alts.length ? (
            <View style={{ gap: 6 }}>
              <T style={{ fontSize: 13, color: '#9A3412' }}>موجود {size} بـ:</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {alts.map((a) => (
                  <Pressable key={a.id} onPress={() => { setColor(a.color || ''); setN(1); }} accessibilityRole="button"
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 12, borderRadius: 12, backgroundColor: '#fff', borderWidth: 1, borderColor: '#FED7AA' }}>
                    <Dot hex={a.color_hex || hexOf(a.color)} /><T weight="medium" style={{ fontSize: 13 }}>{a.color} ({Number(a.qty)})</T>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : <T style={{ fontSize: 13, color: '#9A3412' }}>ومش موجود بولا لون تاني.</T>}
          {notify ? (
            <View style={{ gap: 8 }}>
              <CustomerPicker value={cust} onChange={setCust} />
              <Notice text={err} />
              {cust ? <Button title={`سجّل ${cust.name}`} onPress={saveNotify} /> : null}
              <Pressable onPress={() => { setNotify(false); setCust(null); }} accessibilityRole="button" style={{ alignSelf: 'center', padding: 6 }}><T style={{ color: C.muted, fontSize: 13 }}>إلغاء</T></Pressable>
            </View>
          ) : (
            <Pressable onPress={() => setNotify(true)} accessibilityRole="button" style={{ height: 46, borderRadius: 14, borderWidth: 1, borderColor: '#FED7AA', backgroundColor: '#fff', flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' }}>
              <I d={IC.bell} size={18} color="#B45309" /><T weight="semibold" style={{ color: '#B45309', fontSize: 14 }}>سجّل الزبون ونبلّغه لما يوصل</T>
            </Pressable>
          )}
        </View>
      ) : null}
      {msg ? <Notice kind="ok" text={msg} /> : null}

      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <Stepper value={n} onChange={setN} max={allowOut ? undefined : Math.max(1, stock)} />
        <Pressable onPress={() => v && (stock > 0 || allowOut) && onAdd(v, n)} disabled={!v || (!allowOut && stock <= 0)} accessibilityRole="button"
          style={{ flex: 1, height: 54, borderRadius: 16, backgroundColor: v && (stock > 0 || allowOut) ? C.brand : '#CBD5E1', alignItems: 'center', justifyContent: 'center' }}>
          <T weight="bold" style={{ color: '#fff', fontSize: 16 }}>{!size ? 'اختار المقاس' : `${addLabel} · ${money(price * n, cur)}`}</T>
        </Pressable>
      </View>
    </Sheet>
  );
}

// ───────────────────────── شبكة الموديلات بالصور
export function ModelGrid({ list, onPick, cart, cur, cols = 2 }) {
  const w = { 2: ['48%', '50%'], 3: ['31%', '32.5%'], 4: ['23%', '24%'] }[cols];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
      {list.map((p) => {
        const nIn = cart ? cart.filter((l) => l.pid === p.id).reduce((a, l) => a + l.n, 0) : 0;
        const out = Number(p.qty) <= 0;
        const cs = colorsOf(p).filter((c) => c.name);
        return (
          <Pressable key={p.id} onPress={() => onPick(p)} accessibilityRole="button" accessibilityLabel={`${p.name} ${money(effPrice(p), cur)}`}
            style={{ width: w[0], flexGrow: 1, maxWidth: w[1], backgroundColor: '#fff', borderRadius: 18, padding: 6, paddingBottom: 10, gap: 6, borderWidth: nIn ? 2 : 1, borderColor: nIn ? C.accent : C.lineSoft, opacity: out ? 0.55 : 1 }}>
            <View>
              <Photo p={p} h={210} />
              {nIn ? <View style={{ position: 'absolute', top: 6, left: 6, minWidth: 26, height: 26, borderRadius: 13, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}><T weight="bold" style={{ color: '#fff', fontSize: 13 }}>{nIn}</T></View> : null}
              {saleOn(p) ? <View style={{ position: 'absolute', top: 6, right: 6, paddingHorizontal: 8, height: 22, borderRadius: 11, backgroundColor: C.red, justifyContent: 'center' }}><T weight="semibold" style={{ color: '#fff', fontSize: 11 }}>{p.sale_pct != null ? `−${Number(p.sale_pct)}%` : 'تنزيل'}</T></View> : null}
              {out ? <View style={{ position: 'absolute', bottom: 6, right: 6, paddingHorizontal: 8, height: 22, borderRadius: 11, backgroundColor: '#fff', justifyContent: 'center' }}><T weight="semibold" style={{ color: C.red, fontSize: 11 }}>خلص</T></View> : null}
            </View>
            <T weight="semibold" style={{ fontSize: 14, paddingHorizontal: 4 }} numberOfLines={1}>{p.name}</T>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 4 }}>
              <PriceTag p={p} cur={cur} />
              {cs.length ? (
                <View style={{ flexDirection: 'row', gap: 3 }}>{cs.slice(0, 4).map((c) => <Dot key={c.name} hex={c.hex} size={11} />)}{cs.length > 4 ? <T style={{ fontSize: 11, color: C.muted }}>+{cs.length - 4}</T> : null}</View>
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

// البحث بالتيكيت: باركود المقاس أو الموديل
export function findTag(products, code) {
  const c = String(code || '').trim();
  if (!c) return null;
  for (const p of products) {
    const v = (p.variants || []).find((x) => x.barcode && x.barcode === c);
    if (v) return { p, v };
    if (p.barcode && p.barcode === c) return { p };
  }
  return null;
}

// ───────────────────────── شاشة البيع
const NONE = [];
export function ClothesSell({ goInventory, openTool }) {
  const { shop, member, products, offers, categories, cur, refresh, can } = useShop();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('all');
  const [cart, setCart] = useKept(`cart:${shop.id}:${member ? member.id : ''}`, NONE); // { key, pid, vid, n }
  const [pick, setPick] = useState(null);
  const [scan, setScan] = useState(false);
  const wide = useWide(); const winW = useWindowDimensions().width;
  const [mode, setMode] = useState('sell'); // sell | pay | done | reserve
  const [done, setDone] = useState(null);
  const [hint, setHint] = useState('');
  const [miss, setMiss] = useState('');
  const byId = useMemo(() => Object.fromEntries(products.map((p) => [p.id, p])), [products]);
  const s = q.trim();
  const shown = best(products.filter((p) => (cat === 'all' || p.category_id === cat) && (!s || has(p.name, s) || (p.model_no || '') === s)), s);

  const lines = cart.map((l) => {
    const p = byId[l.pid]; if (!p) return null;
    const v = (p.variants || []).find((x) => x.id === l.vid) || null;
    const price = effPrice(p, v);
    return { ...l, p, v, price, name: p.name + (v ? ` - ${v.name}` : ''), total: Math.round(price * l.n * 100) / 100, stock: v ? Number(v.qty) : Number(p.qty) };
  }).filter(Boolean);
  const gross = Math.round(lines.reduce((a, l) => a + l.total, 0) * 100) / 100;
  const off = offerSavings(lines, offers);
  const saved = Math.min(off.total, gross);
  const total = Math.round((gross - saved) * 100) / 100;
  const pieces = lines.reduce((a, l) => a + l.n, 0);

  const add = (p, v, n = 1) => {
    play('add', cart.length + 1); fly('+1');
    setCart((c) => {
      const key = `${p.id}|${v ? v.id : ''}`;
      const ex = c.find((x) => x.key === key);
      return ex ? c.map((x) => (x.key === key ? { ...x, n: x.n + n } : x)) : [...c, { key, pid: p.id, vid: v ? v.id : null, n }];
    });
  };
  const setN = (key, n) => setCart((c) => (n <= 0 ? c.filter((x) => x.key !== key) : c.map((x) => (x.key === key ? { ...x, n } : x))));
  const tap = (p) => (p.has_variants ? setPick(p) : add(p, null, 1));

  function byCode(code) {
    const hit = findTag(products, code);
    if (!hit) return false;
    if (hit.v) add(hit.p, hit.v, 1); else tap(hit.p);
    return hit;
  }
  function onSearch(t) {
    setHint(''); setMiss('');
    const c = latin(t).trim();
    if (c.length >= 5 && /^[0-9A-Za-z-]+$/.test(c) && byCode(c)) { setQ(''); return; }
    setQ(t);
  }
  // قارئ الباركود بيبعت Enter: لو التيكيت مش معروف منفضّي الخانة عشان اللي بعده ما يلزق فيه
  function onEnter() {
    const c = latin(q).trim();
    if (c.length < 5 || !/\d/.test(c) || !/^[0-9A-Za-z-]+$/.test(c)) return;
    if (!byCode(c)) { play('error'); setMiss(`ما في قطعة بهاد التيكيت (${c})`); }
    setQ('');
  }
  function reset() { setCart([]); setMode('sell'); setDone(null); }

  const show = (el) => <Stage k={mode} depth={['sell', 'pay', 'reserve', 'done'].indexOf(mode)}>{el}</Stage>;
  if (mode === 'done' && done) return show(<Done sale={done} onNew={reset} />);
  if (mode === 'pay') return show(<ClothesPay lines={lines} total={total} offerSaved={saved} close={() => setMode('sell')} onPaid={(sale) => { setCart([]); if (!sale.offline) refresh(); setDone(sale); setMode('done'); }} onReserve={() => setMode('reserve')} />);
  if (mode === 'reserve') {
    const { ReserveNew } = require('./ClothesTools');
    return show(<ReserveNew lines={lines} close={() => setMode('pay')} onDone={() => { refresh(); setCart([]); setMode('sell'); setHint('تمام، انحجزت القطع. بتلاقيها بـ«الحجوزات».'); }} />);
  }

  return show(
    <Screen bg={C.page} wideMax={1080}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <T weight="bold" style={{ fontSize: 22 }} accessibilityRole="header">البيع</T>
          <T style={{ fontSize: 13, color: C.muted }}>فاتورة {shop.next_invoice}</T>
        </View>
        <Pressable onPress={() => openTool('exchange')} accessibilityRole="button" style={{ height: 44, paddingHorizontal: 12, borderRadius: 14, backgroundColor: C.accentSoft, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <I d={IC.swap} size={18} color={C.accent} /><T weight="semibold" style={{ fontSize: 14, color: C.accent }}>تبديل</T>
        </Pressable>
        <Pressable onPress={() => openTool('reserve')} accessibilityRole="button" style={{ height: 44, paddingHorizontal: 12, borderRadius: 14, backgroundColor: '#FFF4E5', flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <I d={IC.bookmark} size={18} color="#B45309" /><T weight="semibold" style={{ fontSize: 14, color: '#B45309' }}>حجوزات</T>
        </Pressable>
      </View>
      {hint ? <Notice kind="ok" text={hint} /> : null}
      {miss ? <Notice text={miss} /> : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1, height: 54, backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, borderRadius: 16, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14 }}>
          <I d={IC.search} color={C.muted} />
          <TextInput value={q} onChangeText={onSearch} onSubmitEditing={onEnter} blurOnSubmit={false} placeholder="اسم الموديل أو امسح التيكيت" placeholderTextColor="#94A3B8" accessibilityLabel="اسم الموديل أو امسح التيكيت"
            style={{ flex: 1, minWidth: 0, height: 50, fontFamily: F.regular, fontSize: 15, color: C.ink, textAlign: 'right', outlineStyle: 'none' }} />
        </View>
        <Pressable onPress={() => setScan(true)} accessibilityRole="button" accessibilityLabel="امسح التيكيت بالكاميرا" style={{ width: 54, height: 54, borderRadius: 16, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center' }}>
          <I d={IC.scan} color="#fff" />
        </Pressable>
      </View>
      {scan ? <BarcodeScanner continuous title="امسح التيكيتات" onClose={() => setScan(false)} onCode={(c) => {
        const hit = findTag(products, c);
        if (!hit) return { ok: false, text: `ما في قطعة بهاد التيكيت (${c})` };
        if (hit.v) { add(hit.p, hit.v, 1); return { ok: true, text: `✓ ${hit.p.name} - ${hit.v.name} · ${money(effPrice(hit.p, hit.v), cur)}` }; }
        setScan(false); tap(hit.p); return { ok: true, text: hit.p.name };
      }} /> : null}
      {categories.length ? <Chips value={cat} onChange={setCat} items={[['all', 'الكل'], ...categories.map((c) => [c.id, c.name])]} /> : null}

      <Split bWidth={wide ? 330 : 0} a={<>
      {products.length === 0 ? (
        <View style={{ backgroundColor: '#fff', borderRadius: 20, padding: 20, gap: 12, alignItems: 'center' }}>
          <T style={{ textAlign: 'center', color: C.muted, lineHeight: 24 }}>لسا ما في موديلات. ضيف موديلاتك بصورها من «البضاعة».</T>
          {can('stock') ? <Button title="روح للبضاعة" kind="ghost" onPress={goInventory} /> : null}
        </View>
      ) : <ModelGrid list={shown} onPick={tap} cart={cart} cur={cur} cols={wide && winW >= 1000 ? 3 : 2} />}
      {s && !shown.length ? <T style={{ textAlign: 'center', color: C.muted }}>ما في موديل بهالاسم</T> : null}
      </>} b={<>
      {lines.length ? (
        <View style={{ backgroundColor: '#fff', borderRadius: 22, borderWidth: 1, borderColor: C.lineSoft, paddingHorizontal: 14, paddingVertical: 4 }}>
          {lines.map((l, i) => (
            <View key={l.key} style={[{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: i === lines.length - 1 ? 0 : 1, borderBottomColor: '#EEF1F6' }, anim.enter]}>
              <View style={{ width: 46 }}><Photo p={l.p} h={62} radius={10} /></View>
              <View style={{ flex: 1, gap: 2 }}>
                <T weight="medium" style={{ fontSize: 14 }} numberOfLines={2}>{l.p.name}</T>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  {l.v && l.v.color ? <Dot hex={l.v.color_hex || hexOf(l.v.color)} size={10} /> : null}
                  <T style={{ fontSize: 12, color: C.muted }}>{l.v ? [l.v.color, sizeOf(l.v) !== 'واحد' ? `مقاس ${sizeOf(l.v)}` : 'مقاس واحد'].filter(Boolean).join(' · ') : ''}</T>
                </View>
                {l.n > l.stock ? <T style={{ fontSize: 11, color: '#B45309' }}>الموجود {Math.max(0, l.stock)} بس</T> : null}
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: C.page, borderRadius: 10 }}>
                <Pressable onPress={() => setN(l.key, l.n + 1)} accessibilityLabel={`زيد ${l.name}`} style={{ width: 42, height: 40, alignItems: 'center', justifyContent: 'center' }}><T weight="semibold" style={{ color: C.accent, fontSize: 17 }}>+</T></Pressable>
                <T weight="semibold" style={{ minWidth: 18, textAlign: 'center' }}>{l.n}</T>
                <Pressable onPress={() => { play('remove'); setN(l.key, l.n - 1); }} accessibilityLabel={`نقّص ${l.name}`} style={{ width: 42, height: 40, alignItems: 'center', justifyContent: 'center' }}><T weight="semibold" style={{ color: C.muted, fontSize: 17 }}>−</T></Pressable>
              </View>
                  <T weight="semibold" style={{ fontSize: 15 }}>{money(l.total, cur)}</T>
                </View>
              </View>
            </View>
          ))}
        </View>
      ) : null}
      {lines.length ? (
        <View style={[{ gap: 8, backgroundColor: '#fff', borderRadius: 22, borderWidth: 1, borderColor: C.lineSoft, padding: 12, boxShadow: '0 -6px 24px rgba(15,23,42,0.10)' }, Platform.OS === 'web' ? { position: 'sticky', bottom: 10, zIndex: 5 } : null]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: 4 }}>
            <T style={{ fontSize: 14, color: C.muted }}>{count(pieces, 'قطعة وحدة', 'قطعتين', 'قطع', 'قطعة')}</T>
            <View testID="bill-total"><T weight="bold" style={{ fontSize: 24 }}>{money(total, cur)}</T></View>
          </View>
          {saved > 0 ? <T style={{ fontSize: 13, color: C.green }}>وفّر {money(saved, cur)} من العروض</T> : null}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable onPress={() => setCart([])} accessibilityRole="button" style={{ height: 54, paddingHorizontal: 16, borderRadius: 18, borderWidth: 1, borderColor: C.lineSoft, backgroundColor: '#fff', justifyContent: 'center' }}><T style={{ fontSize: 14 }}>من جديد</T></Pressable>
            <Pressable onPress={() => setMode('pay')} accessibilityRole="button" style={{ flex: 1, height: 54, borderRadius: 18, backgroundColor: C.gold, alignItems: 'center', justifyContent: 'center' }}>
              <T weight="bold" style={{ fontSize: 18, color: C.brand }}>ادفع</T>
            </Pressable>
          </View>
        </View>
      ) : null}
      {wide && !lines.length ? <View style={{ backgroundColor: '#fff', borderRadius: 22, borderWidth: 1, borderColor: C.lineSoft, padding: 24 }}><T style={{ textAlign: 'center', color: C.muted, lineHeight: 24 }}>اختار قطعة أو امسح التيكيت، وبتنزل هون</T></View> : null}
      </>} />
      {pick ? <ModelSheet p={pick} close={() => setPick(null)} onAdd={(v, n) => { add(pick, v, n); setPick(null); }} /> : null}
    </Screen>,
  );
}

// ───────────────────────── الدفع
export function useSellers() {
  const { shop } = useShop();
  const [list, setList] = useState([]);
  useEffect(() => {
    supabase.from('sellers').select('*').eq('shop_id', shop.id).eq('active', true).order('created_at').then(({ data }) => setList(data || []), () => {});
  }, [shop.id]);
  return list;
}
export async function creditOf(shopId, customerId) {
  const { data } = await supabase.from('customer_credits').select('balance').eq('shop_id', shopId).eq('customer_id', customerId).maybeSingle();
  return data ? Number(data.balance) : 0;
}

export function ClothesPay({ lines, total: sub, offerSaved = 0, close, onPaid, onReserve }) {
  const { shop, accounts, cur, can, takeStock, isOwner } = useShop();
  const sellers = useSellers();
  const [seller, setSeller] = useState(null);
  const [cust, setCust] = useState(null);
  const [custOpen, setCustOpen] = useState(false);
  const [credit, setCredit] = useState(0);
  const [useCredit, setUseCredit] = useState(false);
  const [disc, setDisc] = useState('');
  const [showDisc, setShowDisc] = useState(false);
  const [method, setMethod] = useState('transfer');
  const [account, setAccount] = useState(accounts[0] ? accounts[0].id : null);
  const [arrived, setArrived] = useState(true);
  const [given, setGiven] = useState('');
  const [gift, setGift] = useState(false);
  const [err, setErr] = useState('');
    const [busy, setBusy] = useState(false);
  const d = Math.min(num(disc), sub);
  const pt = usePoints(cust, Math.round((sub - d) * 100) / 100);
  const total = Math.round((sub - d - pt.off) * 100) / 100;
  const cr = useCredit ? Math.min(credit, total) : 0;
  const pay = Math.round((total - cr) * 100) / 100;
  const change = num(given) - pay;
  const sp = useSplit(pay, can('debt'));
  const debt = pay > 0 && (sp.on ? sp.uses('debt') : method === 'debt');
  const wire = pay > 0 && (sp.on ? sp.uses('transfer') : method === 'transfer');
  const leave = busy ? () => {} : close;
  useBack(leave);
  const online = isOnline();
  useEffect(() => { setErr(''); }, [cust, method, disc, given, sp.on, sp.amt, sp.first, sp.second]);

  useEffect(() => {
    setCredit(0); setUseCredit(false);
    if (cust && online) creditOf(shop.id, cust.customer_id).then((b) => { setCredit(b); if (b > 0) setUseCredit(true); }, () => {});
  }, [cust && cust.customer_id]);

  async function confirm() {
    setErr('');
    if (num(disc) > sub) return setErr(`الخصم أكبر من الفاتورة (${money(sub, cur)})`);
    if (sp.problem()) return setErr(sp.problem());
    if (debt && !cust) { setCustOpen(true); return setErr('اختار الزبون اللي رح ينسجل عليه الدين'); }
    const cashOnly = !sp.on && method === 'cash';
    if (cashOnly && given && change < 0) return setErr('المبلغ اللي دفعه الزبون أقل من المطلوب');
    if (!lines.length) return setErr('الفاتورة فاضية');
    setBusy(true);
    const items = lines.map((l) => ({ product_id: l.p.id, qty: l.n, ...(l.vid ? { variant_id: l.vid } : {}) }));
    const m = pay <= 0 ? 'cash' : method;
    const res = await sendSale({
      p_shop: shop.id, p_items: items, p_method: m, ...sp.args(), p_discount: d, ...(pt.points > 0 ? { p_points: pt.points } : {}),
      p_account: wire ? account : null, p_transfer_status: arrived ? 'confirmed' : 'pending', p_receipt_url: null,
      p_cash_given: cashOnly && given ? num(given) : null,
      p_customer: cust ? cust.customer_id : null, p_seller: seller, p_gift: gift, p_credit: cr,
    }, { total, label: `بيعة ${money(total, cur)}` });
    setBusy(false);
    if (res.error) return setErr(niceError(res.error));
    const extra = { change: cashOnly && given ? change : null, customerName: debt ? cust.name : null, customerPhone: cust ? cust.phone : null, gift,
      items: lines.map((l) => ({ name: l.name, qty: l.n, price: l.price })), discount: Math.round((d + offerSaved + pt.off) * 100) / 100, pointsOff: pt.off, credit_used: cr };
    if (res.offline) { takeStock(items); return onPaid({ offline: true, total, method: m, ...sp.sale(), transfer_status: arrived ? 'confirmed' : 'pending', ...extra }); }
    let sale = null;
    try { ({ data: sale } = await supabase.from('sales').select('*').eq('id', res.id).single()); } catch (e) {}
    onPaid({ ...(sale || { total, method: m, ...sp.sale() }), ...extra });
  }

  const tab = (id, label) => {
    const on = id === method;
    return (
      <Pressable key={id} onPress={() => setMethod(id)} accessibilityRole="tab" accessibilityState={{ selected: on }}
        style={{ flex: 1, height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? '#fff' : 'transparent' }}>
        <T weight={on ? 'semibold' : 'regular'} style={{ fontSize: 14, color: on ? C.ink : C.muted }}>{label}</T>
      </Pressable>
    );
  };
  const box = { backgroundColor: '#fff', borderRadius: 20, borderWidth: 1, borderColor: C.lineSoft, padding: 14, gap: 10 };

  return (
    <Screen bg={C.page} footer={<><Notice text={err} /><Button title={`تأكيد البيع${pay > 0 ? ` · ${money(pay, cur)}` : ''}`} kind="gold" onPress={confirm} loading={busy} /></>}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <T weight="bold" style={{ fontSize: 21 }} accessibilityRole="header">الدفع</T>
        <CloseX onPress={leave} />
      </View>
      <View style={{ backgroundColor: '#fff', borderRadius: 18, borderWidth: 1, borderColor: C.lineSoft, padding: 16, gap: 4 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <T style={{ fontSize: 14, color: C.muted }}>{online ? `المطلوب · فاتورة ${shop.next_invoice}` : 'المطلوب · بدون نت'}</T>
          <View testID="pay-total"><T weight="bold" style={{ fontSize: 28 }}>{money(pay, cur)}</T></View>
        </View>
        {cr > 0 ? <T style={{ fontSize: 13, color: C.green }}>الحساب {money(total, cur)} · من رصيدها {money(cr, cur)}</T> : null}
        {offerSaved > 0 ? <T style={{ fontSize: 13, color: C.green }}>وفّر {money(offerSaved, cur)} من العروض</T> : null}
        {d > 0 ? <T style={{ fontSize: 13, color: C.green }}>خصم {money(d, cur)}</T> : null}
      </View>

      {sellers.length ? (
        <View style={box}>
          <T weight="medium" style={{ fontSize: 13, color: C.muted }}>مين باع؟</T>
          <Pills items={sellers.map((x) => [x.id, x.name])} value={seller} onChange={(id) => setSeller(id === seller ? null : id)} small />
        </View>
      ) : null}

      <View style={box}>
        <Pressable onPress={() => setCustOpen(!custOpen)} accessibilityRole="button" style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <T weight="medium" style={{ fontSize: 13, color: C.muted }}>الزبون {debt ? '' : '(اختياري)'}</T>
          <T weight="semibold" style={{ fontSize: 14, color: cust ? C.ink : C.accent }}>{cust ? cust.name : custOpen ? 'سكّر' : 'اختار'}</T>
        </Pressable>
        {custOpen ? <CustomerPicker value={cust} onChange={(c) => { setCust(c); setCustOpen(false); }} /> : null}
        <PointsUse pt={pt} cur={cur} />
        {cust && credit > 0 ? <Check on={useCredit} onPress={() => setUseCredit(!useCredit)} label={`استخدم رصيدها (${money(credit, cur)})`} sub={useCredit ? `بيضل عليها ${money(pay, cur)}` : null} /> : null}
        {cust && credit <= 0 && online ? <T style={{ fontSize: 12, color: C.muted }}>ما إلها رصيد بالمحل</T> : null}
      </View>

      {can('discount') ? (
        showDisc ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <T style={{ flex: 1, fontSize: 14, color: C.muted }}>خصم على الفاتورة</T>
            <TextInput value={disc} onChangeText={setDisc} amount={cur} keyboardType="decimal-pad" placeholder="0" autoFocus accessibilityLabel="الخصم"
              style={{ width: 110, height: 44, borderRadius: 12, borderWidth: 1.5, borderColor: C.accent, textAlign: 'center', fontFamily: F.semibold, fontSize: 16, color: C.ink, backgroundColor: '#fff', outlineStyle: 'none' }} />
          </View>
        ) : <Pressable onPress={() => setShowDisc(true)} accessibilityRole="button"><T weight="medium" style={{ fontSize: 14, color: C.accent }}>+ خصم على الفاتورة</T></Pressable>
      ) : null}

      {pay > 0 ? (
        <>
          <View style={{ marginVertical: -4 }}><SplitToggle sp={sp} canDebt={can('debt')} /></View>
          {sp.on ? <SplitBox sp={sp} cur={cur} /> : (
            <View style={{ flexDirection: 'row', gap: 4, backgroundColor: '#E7EBF3', borderRadius: 16, padding: 4 }}>
              {tab('transfer', 'تحويل')}{tab('cash', 'كاش')}{can('debt') ? tab('debt', 'دين') : null}
            </View>
          )}
          {wire ? (
            <View style={box}>
              {accounts.length ? (
                <>
                  <T weight="medium" style={{ fontSize: 13, color: C.muted }}>على أي حساب؟</T>
                  <Pills items={accounts.map((a) => [a.id, a.label])} value={account} onChange={setAccount} small />
                </>
              ) : <Notice kind="info" text={isOwner ? 'ما ضفت حسابات بنك أو محفظة لسا. بتقدر تضيفهم من الإعدادات.' : 'صاحب المحل ما ضاف حسابات بنك لسا. تأكد إنه المبلغ وصل.'} />}
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {[[true, 'آه، وصل', C.green, C.greenSoft], [false, 'بانتظار التأكيد', '#B45309', '#FFF7ED']].map(([v, l, fg, bg]) => (
                  <Pressable key={l} onPress={() => setArrived(v)} accessibilityRole="radio" accessibilityState={{ checked: arrived === v }}
                    style={{ flex: 1, height: 44, borderRadius: 12, borderWidth: arrived === v ? 2 : 1, borderColor: arrived === v ? fg : C.lineSoft, backgroundColor: arrived === v ? bg : '#fff', alignItems: 'center', justifyContent: 'center' }}>
                    <T weight="medium" style={{ fontSize: 14, color: fg }}>{l}</T>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}
          {!sp.on && method === 'cash' ? (
            <View style={box}>
              <T weight="medium" style={{ fontSize: 13, color: C.muted }}>الزبون دفع قديش؟</T>
              <TextInput value={given} onChangeText={setGiven} amount={cur} keyboardType="decimal-pad" placeholder={String(pay)} placeholderTextColor="#B4BFD0" accessibilityLabel="المبلغ اللي دفعه الزبون"
                style={{ height: 54, borderRadius: 14, borderWidth: 2, borderColor: C.accent, fontFamily: F.semibold, fontSize: 22, color: C.ink, textAlign: 'center', outlineStyle: 'none' }} />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {cashChips(pay).map(([l, v]) => (
                  <Pressable key={l} onPress={() => setGiven(String(v))} style={{ flex: 1, height: 42, borderRadius: 12, borderWidth: 1, borderColor: C.lineSoft, alignItems: 'center', justifyContent: 'center' }}><T style={{ fontSize: 14 }}>{l}</T></Pressable>
                ))}
              </View>
              {given ? <T weight="bold" style={{ fontSize: 18, color: change >= 0 ? C.green : C.red }}>{change >= 0 ? `الباقي للزبون ${money(change, cur)}` : `ناقص ${money(-change, cur)}`}</T> : null}
            </View>
          ) : null}
          {debt ? (
            <View style={box}><T style={{ fontSize: 14 }}>{cust ? `رح ينسجل ${money(sp.on ? Math.max(0, sp.part('debt')) : pay, cur)} دين على ${cust.name}` : 'اختار الزبون فوق'}</T></View>
          ) : null}
        </>
      ) : null}

      <View style={box}>
        <Check on={gift} onPress={() => setGift(!gift)} label="فاتورة هدية (بدون أسعار)" />
        {Number(shop.exchange_days) > 0 ? <T style={{ fontSize: 12, color: C.muted }}>التبديل خلال {shop.exchange_days} أيام · بينطبع على الفاتورة</T> : null}
      </View>
      {online ? (
        <Pressable onPress={onReserve} accessibilityRole="button" style={{ height: 50, borderRadius: 16, borderWidth: 1, borderColor: '#FED7AA', backgroundColor: '#FFF8F0', flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' }}>
          <I d={IC.bookmark} size={18} color="#B45309" /><T weight="semibold" style={{ fontSize: 14, color: '#B45309' }}>الزبون بدفع عربون بس؟ احجزها</T>
        </Pressable>
      ) : null}
    </Screen>
  );
}
