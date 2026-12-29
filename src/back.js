// زر الرجوع بالتلفون (على الويب): بيسكّر الشاشة المفتوحة بدل ما يطلّع من التطبيق.
// المستوى: 0 = التبويب، 1 = صفحة، 2 = ورقة أو نافذة. بيشتغل الأعلى، وبعدين الأحدث.
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

const WEB = Platform.OS === 'web' && typeof window !== 'undefined' && !!window.history;
const stack = [];
let n = 0;
const guarded = () => !!(window.history.state && window.history.state.daftari);
function sync() {
  if (stack.length && !guarded()) window.history.pushState({ daftari: 1 }, '');
}
if (WEB) {
  window.addEventListener('popstate', () => {
    if (guarded()) return; // رجع لقدام
    const top = [...stack].sort((a, b) => b.level - a.level || b.id - a.id)[0];
    if (!top) { window.history.back(); return; } // بالرئيسية: خليه يطلع عادي
    top.fn.current();
    setTimeout(sync, 60);
  });
}

export function useBack(fn, level = 1, active = true) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!WEB || !active) return undefined;
    const h = { id: ++n, level, fn: ref };
    stack.push(h);
    sync();
    return () => { stack.splice(stack.indexOf(h), 1); };
  }, [level, active]);
}
