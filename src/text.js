// أدوات النص: أرقام عربية، فاصلة عشرية، بحث متسامح، وتواريخ

// ٠١٢ و ۰۱۲ ← 012
export function latin(s) {
  return String(s ?? '').replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0));
}

// اللي بنكتبه بخانة أرقام: "٢٫٥" أو "2,5" ← "2.5"
export const numText = (s) => latin(s).replace(/[,،\u066B\u066C]/g, '.');

// أول حرف للأيقونة: بيتخطّى الإيموجي (نص الإيموجي بيطلع مربع مكسور)
export const initial = (s) => { const t = String(s || '').trim(); return (t.match(/[\p{L}\p{N}]/u) || Array.from(t))[0] || ''; };
export function toNum(s) {
  let t = latin(s).replace(/[^\d.,،\u066B\-]/g, '');
  // 1,500 أو 12,000.50 (ملزوقة من برا): الفاصلة هون للآلاف
  if (/^-?[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, '');
  const v = parseFloat(numText(t).replace(/[^\d.\-]/g, ''));
  return Number.isFinite(v) ? v : 0;
}

// للبحث: «ابو احمد» = «أبو أحمد»، «كوله» = «كولة»
export function norm(s) {
  return latin(s).toLowerCase().replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ').trim();
}
export const has = (text, q) => norm(text).includes(norm(q));
// اللي اسمه بيبلش بالكلمة أول، بعده اللي فيه كلمة بتبلش فيها، بعده الباقي («كولا» قبل «شوكولاتة»)
export function best(list, q, name = (x) => x.name) {
  const s = norm(q);
  if (!s) return list;
  const rank = (x) => { const n = norm(name(x)); return n.startsWith(s) ? 0 : n.includes(' ' + s) ? 1 : 2; };
  return list.map((x, i) => [rank(x), i, x]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);
}

// كود التفعيل دايماً ABC-DEF: مش مهم إذا انكتب بدون الشرطة أو بفراغ
export function fixCode(s) {
  const t = latin(s).toUpperCase().replace(/[^A-Z0-9]/g, '');
  return t.length === 6 ? `${t.slice(0, 3)}-${t.slice(3)}` : latin(s).trim().toUpperCase();
}

// تاريخ: 15/6/2027 أو 15-06-2027 أو 2027-06-15 ← 2027-06-15 (أو null لو مش تاريخ)
export function parseDate(s) {
  const p = latin(s).trim().split(/[\/\-.\s]+/).filter(Boolean);
  if (p.length !== 3 || p.some((x) => !/^\d+$/.test(x))) return null;
  let [d, m, y] = p[0].length === 4 ? [p[2], p[1], p[0]] : p;
  if (y.length === 2) y = '20' + y;
  if (y.length !== 4) return null;
  const dt = new Date(Date.UTC(+y, +m - 1, +d));
  if (dt.getUTCFullYear() !== +y || dt.getUTCMonth() !== +m - 1 || dt.getUTCDate() !== +d) return null;
  return `${y}-${String(+m).padStart(2, '0')}-${String(+d).padStart(2, '0')}`;
}
// 2027-06-15 ← 15/6/2027
export const showDate = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? `${+m[3]}/${+m[2]}/${m[1]}` : ''; };
export const longDate = (iso) => new Date(iso + 'T00:00:00').toLocaleDateString('ar-JO-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' });
// بنحبس الاتجاه عشان التاريخ ما ينقلب جوّا الجملة العربية
export const DATE_HINT = 'اكتب التاريخ زي هيك: \u206615/' + (new Date().getMonth() || 12) + '/' + (new Date().getFullYear() - (new Date().getMonth() ? 0 : 1)) + '\u2069';
