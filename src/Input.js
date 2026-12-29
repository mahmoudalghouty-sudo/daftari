// خانة الكتابة تبعت تطبيق معلّم: بخانات الأرقام بتحوّل الأرقام العربية لإنجليزية، والفاصلة لنقطة،
// فاللي بيشوفه التاجر بالخانة هو نفسه اللي بينحسب.
import React from 'react';
import { TextInput as Base } from 'react-native';
import { latin, numText } from './text';

const FIX = { 'decimal-pad': numText, numeric: numText, 'number-pad': latin, 'phone-pad': latin, 'numbers-and-punctuation': latin };

export function TextInput({ onChangeText, ...p }) {
  const fix = FIX[p.keyboardType];
  return <Base {...p} style={[{ minWidth: 0 }, p.style]} onChangeText={fix && onChangeText ? (t) => onChangeText(fix(t)) : onChangeText} />;
}
