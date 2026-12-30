// خانة الكتابة تبعت تطبيق معلّم: بخانات الأرقام بتحوّل الأرقام العربية لإنجليزية، والفاصلة لنقطة،
// فاللي بيشوفه التاجر بالخانة هو نفسه اللي بينحسب.
import React, { useRef } from 'react';
import { TextInput as Base } from 'react-native';
import { latin, numText } from './text';

const FIX = { 'decimal-pad': numText, numeric: numText, 'number-pad': latin, 'phone-pad': latin, 'numbers-and-punctuation': latin };
// عملات فيها ثلاث خانات بعد الفاصلة: 1,250 عندهم يعني دينار وربع
const MILS = ['JOD', 'KWD', 'BHD', 'OMR', 'TND', 'LYD', 'IQD'];

// amount = عملة المحل: للمصاري، "1,000" يعني ألف مش واحد
export function TextInput({ onChangeText, amount, ...p }) {
  const comma = useRef(false);
  const fix = FIX[p.keyboardType];
  const change = (t) => {
    let v = fix(t);
    if (p.keyboardType === 'phone-pad') v = v.replace(/[^\d+\s()-]/g, '');
    else if (p.keyboardType === 'decimal-pad' || p.keyboardType === 'numeric') v = v.replace(/[^\d.]/g, '');
    if (amount && !MILS.includes(amount)) {
      if (/[,،\u066C]/.test(t)) comma.current = true;
      if (!v.includes('.')) comma.current = false;
      else if (comma.current && /^[1-9]\d*\.\d{3}$/.test(v)) { v = v.replace('.', ''); comma.current = false; }
    }
    onChangeText(v);
  };
  return <Base {...p} style={[{ minWidth: 0 }, p.style]} onChangeText={fix && onChangeText ? change : onChangeText} />;
}
