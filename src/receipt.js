const qtyTxt = (it) => (it.weight ? `${Number(Number(it.qty).toFixed(3))} كغ` : String(Number(it.qty)));
const lineT = (it) => Math.round(Number(it.qty) * Number(it.price) * 100) / 100;
// الفاتورة: نص لواتساب، وصفحة للطباعة (على المتصفح)
import { Linking, Platform } from 'react-native';
import { money } from './store';
import { waNumber } from './screens/Debts';

const METHOD = { cash: 'كاش', transfer: 'تحويل', debt: 'دين' };
const methodOf = (s) => (Number(s.credit_used) > 0 && Number(s.credit_used) >= Number(s.total) ? 'من الرصيد' : METHOD[s.method] || '');
const when = (s) => new Date(s || Date.now()).toLocaleString('ar-JO-u-nu-latn', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });

const disc = (s) => Math.round((Number(s.discount || 0) - Number(s.pointsOff || 0)) * 100) / 100; // بدون قيمة النقاط
const xDays = (shop) => (shop.shop_type === 'clothes' && Number(shop.exchange_days) > 0 ? `التبديل خلال ${shop.exchange_days} أيام مع الفاتورة` : '');
export function receiptText(shop, sale, items) {
  const cur = shop.currency;
  if (sale.gift) {
    return [`🎁 ${shop.name}`, sale.invoice_no ? `فاتورة هدية رقم ${sale.invoice_no}` : 'فاتورة هدية', when(sale.created_at), '────────────',
      ...items.map((it) => `${it.name}${Number(it.qty) !== 1 ? ` × ${qtyTxt(it)}` : ''}`), '────────────', xDays(shop), '', 'هدية حلوة 🌷'].filter((x) => x !== null).join('\n');
  }
  const lines = [
    `🧾 ${shop.name}`,
    sale.invoice_no ? `فاتورة رقم ${sale.invoice_no}` : 'فاتورة',
    when(sale.created_at),
    '────────────',
    ...items.map((it) => `${it.name}\n   ${qtyTxt(it)} × ${money(it.price, cur)} = ${money(lineT(it), cur)}`),
    '────────────',
  ];
  if (disc(sale) > 0) lines.push(`خصم: ${money(disc(sale), cur)}`);
  if (Number(sale.pointsOff) > 0) lines.push(`نقاط الزبون: ${money(sale.pointsOff, cur)}`);
  lines.push(`المجموع: ${money(sale.total, cur)}`);
  if (Number(sale.credit_used) > 0) lines.push(`من الرصيد: ${money(sale.credit_used, cur)} · دفع ${money(Number(sale.total) - Number(sale.credit_used), cur)}`);
  lines.push(`الدفع: ${methodOf(sale)}`);
  if (xDays(shop)) lines.push(xDays(shop));
  if (sale.method === 'cash' && sale.cash_given != null) lines.push(`دفعت ${money(sale.cash_given, cur)} · الباقي ${money(Number(sale.cash_given) - Number(sale.total), cur)}`);
  lines.push('', 'شكراً لزيارتكم 🌷');
  return lines.join('\n');
}

export function shareReceipt(shop, sale, items, phone) {
  const text = encodeURIComponent(receiptText(shop, sale, items));
  const to = phone ? waNumber(phone) : '';
  Linking.openURL(`https://wa.me/${to}?text=${text}`);
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// طباعة: بنفتح صفحة صغيرة بعرض ورق الطابعة الحرارية (80 ملم) وبنطبع
export function printReceipt(shop, sale, items) {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  const cur = shop.currency;
  const gift = !!sale.gift;
  const rows = items.map((it) => (gift ? `<tr><td>${esc(it.name)}</td><td class="n">${esc(qtyTxt(it))}</td></tr>` : `<tr><td>${esc(it.name)}<div class="s">${esc(qtyTxt(it))} × ${esc(money(it.price, cur))}</div></td><td class="n">${esc(money(lineT(it), cur))}</td></tr>`)).join('');
  const html = `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>فاتورة ${esc(sale.invoice_no || '')}</title>
<style>@page{size:80mm auto;margin:4mm}body{font-family:Tahoma,Arial,sans-serif;width:72mm;margin:0 auto;font-size:13px;color:#000}
h1{font-size:17px;text-align:center;margin:4px 0}.c{text-align:center}.s{font-size:11px;color:#333}table{width:100%;border-collapse:collapse}
td{padding:4px 0;border-bottom:1px dashed #999;vertical-align:top}.n{text-align:left;white-space:nowrap}.t{font-size:16px;font-weight:bold}hr{border:0;border-top:1px dashed #000}</style></head>
<body><h1>${esc(shop.name)}</h1><div class="c">${sale.invoice_no ? 'فاتورة رقم ' + esc(sale.invoice_no) : ''}<br>${esc(when(sale.created_at))}</div><hr>
<table>${rows}</table>
${gift ? '<p class="c t">فاتورة هدية</p>' : `${disc(sale) > 0 ? `<p>خصم: ${esc(money(disc(sale), cur))}</p>` : ''}${Number(sale.pointsOff) > 0 ? `<p>نقاط الزبون: ${esc(money(sale.pointsOff, cur))}</p>` : ''}
<p class="t">المجموع: ${esc(money(sale.total, cur))}</p>${Number(sale.credit_used) > 0 ? `<p>من الرصيد: ${esc(money(sale.credit_used, cur))}</p>` : ''}<p>الدفع: ${esc(methodOf(sale))}</p>`}
${xDays(shop) ? `<p class="c s">${esc(xDays(shop))}</p>` : ''}
<hr><p class="c">${gift ? 'هدية حلوة' : 'شكراً لزيارتكم'}</p><script>window.onload=function(){window.print();setTimeout(function(){window.close()},500)}</script></body></html>`;
  const w = window.open('', '_blank', 'width=380,height=600');
  if (!w) return false;
  w.document.open(); w.document.write(html); w.document.close();
  return true;
}
