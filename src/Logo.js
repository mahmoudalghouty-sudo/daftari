// شعار معلّم: مظلة المحل لابسة تاج
import React from 'react';
import { View } from 'react-native';
import Svg, { Path } from './svg';

export const Mark = ({ size = 48 }) => (
  <Svg width={size} height={size} viewBox="6 3 88 88">
    <Path d="M18 50L14 24a3 3 0 0 1 5 -2.600L34 35L47.500 17a3.200 3.200 0 0 1 5 0L66 35L81 21.400a3 3 0 0 1 5 2.600L82 50Z" fill="#F2B134" />
    <Path d="M16 56h17v14a8.500 8.500 0 0 1 -17 0Z" fill="#FFFFFF" />
    <Path d="M33 56h17v14a8.500 8.500 0 0 1 -17 0Z" fill="#F2B134" />
    <Path d="M50 56h17v14a8.500 8.500 0 0 1 -17 0Z" fill="#FFFFFF" />
    <Path d="M67 56h17v14a8.500 8.500 0 0 1 -17 0Z" fill="#F2B134" />
  </Svg>
);
export const Logo = ({ size = 88 }) => (
  <View style={{ width: size, height: size, borderRadius: size * 0.28, backgroundColor: '#1B1B3A', alignItems: 'center', justifyContent: 'center' }}><Mark size={size * 0.74} /></View>
);
