// حالة بتضل محفوظة لو طلع البائع من الكاشير أو سكّر التطبيق (الفاتورة المفتوحة).
// المخزن مشترك: لو البيعة خلصت والشاشة تسكّرت، الفاتورة بتنمسح من كل محل وما بتنباع مرتين.
import { useEffect, useState } from 'react';
import { cacheGet, cacheSet } from './offline';

const MAX_AGE = 12 * 3600 * 1000;
const boxes = {};
function box(key, init) {
  if (!boxes[key]) boxes[key] = { v: init, init, subs: new Set(), loaded: false };
  return boxes[key];
}
function put(b, key, v) {
  b.v = typeof v === 'function' ? v(b.v) : v;
  b.loaded = true;
  cacheSet(key, { at: Date.now(), v: b.v });
  b.subs.forEach((f) => f());
}

export function useKept(key, init, maxAge = MAX_AGE) {
  const b = box(key, init);
  const [, tick] = useState(0);
  useEffect(() => {
    const f = () => tick((x) => x + 1);
    b.subs.add(f);
    if (!b.loaded) {
      cacheGet(key).then((c) => {
        if (b.loaded) return; // بلّش يبيع قبل ما نقرأ المحفوظ
        b.loaded = true;
        if (c && c.v && Date.now() - c.at < maxAge) { b.v = c.v; b.subs.forEach((g) => g()); }
      });
    }
    f();
    return () => { b.subs.delete(f); };
  }, [key]);
  return [b.v, (v) => put(b, key, v)];
}
