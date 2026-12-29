import 'react-native-url-polyfill/auto';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { latin } from './text';

export const SUPABASE_URL = 'https://vltjazmhuegrynpgdeip.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_OEPr5HkWP-J25r8hXGnyhA_q6OXRNo0';

// رقم واتساب إدارة معلّم (لـ «نسيت كلمة المرور» و«ما عندك كود؟»)
export const ADMIN_WHATSAPP = '972592093692';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    storage: Platform.OS === 'web' ? undefined : AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// كل رقم جوال بيتحول لعنوان داخلي ثابت، عشان التاجر يدخل برقمه وكلمة المرور بس
export function phoneKey(phone) {
  const digits = latin(phone).replace(/\D/g, '');
  return digits.slice(-9);
}
export function phoneToLogin(phone) {
  return `p${phoneKey(phone)}@login.daftari.app`;
}

// رسائل الأخطاء بكلام بسيط
export function niceError(e) {
  const m = String((e && (e.message || e.error_description)) || e || '');
  if (/Invalid login credentials/i.test(m)) return 'رقم الجوال أو كلمة المرور غلط';
  if (/already registered|already exists/i.test(m)) return 'هاد الرقم إله حساب من قبل، جرّب تسجيل الدخول';
  if (/Password should be at least/i.test(m)) return 'كلمة المرور لازم تكون 6 أحرف أو أكتر';
  if (/Email not confirmed/i.test(m)) return 'الحساب لسا مش مفعّل، تواصل مع إدارة معلّم';
  if (/network|fetch/i.test(m)) return 'في مشكلة بالنت، جرّب كمان مرة';
  if (/overflow|out of range/i.test(m)) return 'الرقم كبير كتير، تأكد منه';
  if (/[\u0600-\u06FF]/.test(m)) return m;
  return 'صار خطأ، جرّب كمان مرة';
}
