import React, { useEffect, useState, useCallback } from 'react';
import { View, ActivityIndicator, I18nManager, Platform, Pressable } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFonts, ReadexPro_400Regular, ReadexPro_500Medium, ReadexPro_600SemiBold, ReadexPro_700Bold } from '@expo-google-fonts/readex-pro';
import { supabase } from './src/supabase';
import { cacheGet, cacheSet, markOffline } from './src/offline';
import { C, T, Button, Svg, Path } from './src/ui';
import { Welcome, Login, Signup, ShopInfo, ShopType, Currency, Ready } from './src/screens/Auth';
import { Main } from './src/screens/Main';
import { TermsScreen } from './src/screens/Terms';
import { AdminPanel } from './src/screens/Admin';
import { installTouchFx, motionOn } from './src/fx';
import { useBack } from './src/back';
import { Stage } from './src/stage';
installTouchFx();
const ORDER = ['welcome', 'login', 'signup', 'terms', 'shopInfo', 'shopType', 'currency', 'ready', 'home', 'admin'];

if (Platform.OS === 'web') {
  if (typeof document !== 'undefined') { document.documentElement.dir = 'rtl'; document.documentElement.lang = 'ar'; document.title = 'معلّم'; }
} else if (!I18nManager.isRTL) {
  I18nManager.allowRTL(true);
  I18nManager.forceRTL(true);
}


// لما ينزل تحديث جديد للموقع، المتصفح أحياناً بيضل محتفظ بالنسخة القديمة.
// هون بنفحص رقم النسخة، ولو في جديد بنحمّل الصفحة من جديد.
if (Platform.OS === 'web' && typeof window !== 'undefined' && process.env.EXPO_PUBLIC_BUILD) {
  const base = window.location.pathname.replace(/[^/]*$/, '');
  fetch(base + 'version.json?ts=' + Date.now(), { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((v) => {
      if (!v || !v.build || v.build === process.env.EXPO_PUBLIC_BUILD) return;
      const url = new URL(window.location.href);
      if (url.searchParams.get('v') === v.build) return;
      url.searchParams.set('v', v.build);
      window.location.replace(url.toString());
    })
    .catch(() => {});
}

// بنسجّل "العامل" اللي بيحفظ نسخة من الموقع عشان يفتح بدون نت
if (Platform.OS === 'web' && typeof navigator !== 'undefined' && 'serviceWorker' in navigator && process.env.EXPO_PUBLIC_BUILD) {
  const base = window.location.pathname.replace(/[^/]*$/, '');
  const reg = () => navigator.serviceWorker.register(base + 'sw.js', { scope: base }).then(() => navigator.serviceWorker.ready).then((r) => {
    const send = () => {
      const files = performance.getEntriesByType('resource').map((e) => e.name).filter((u) => u.startsWith(window.location.origin));
      if (r.active) r.active.postMessage({ cache: files });
    };
    send(); setTimeout(send, 5000);
  }).catch(() => {});
  if (document.readyState === 'complete') reg(); else window.addEventListener('load', reg);
}

const EMPTY = { phone: '', code: '', password: '', shopName: '', ownerName: '', shopType: 'market', currency: 'ILS' };

export default function App() {
  // على الويب الخطوط محمّلة من الصفحة نفسها (أصغر وأسرع)، فما بنستناها
  const [fontsOk] = Platform.OS === 'web' ? [true] : useFonts({ ReadexPro_400Regular, ReadexPro_500Medium, ReadexPro_600SemiBold, ReadexPro_700Bold });
  const [session, setSession] = useState(undefined);
  const [screen, setScreen] = useState('welcome');
  const [draft, setDraft] = useState(EMPTY);
  const [shop, setShop] = useState(null);
  const [member, setMember] = useState(null);
  const [blocked, setBlocked] = useState(0); // كاشير وقّفه صاحب المحل وحسابه لسا محفوظ على الجهاز
  const [askOut, setAskOut] = useState(false);
  const [outBusy, setOutBusy] = useState(false);

  const loadShop = useCallback(async () => {
    const { data: sd } = await supabase.auth.getSession();
    const user = sd && sd.session && sd.session.user;
    if (!user) return null;
    // من الجهاز أول (عشان يفتح بدون نت)
    const saved = await cacheGet('me:' + user.id);
    if (saved) { setMember(saved); setShop(saved.shops); setScreen((cur) => (cur === 'ready' ? cur : 'home')); }
    try {
      const { data: m, error } = await supabase.from('shop_members').select('*, shops(*)').eq('user_id', user.id).eq('active', true).limit(1).maybeSingle();
      if (error) { markOffline(); return saved; }
      setMember(m || null);
      setShop(m ? m.shops : null);
      if (m) cacheSet('me:' + user.id, m); else if (saved) cacheSet('me:' + user.id, null);
      if (!m) {
        // حساب إدارة بس (بدون محل)
        const { data: a } = await supabase.from('admins').select('user_id').eq('user_id', user.id).limit(1);
        if (a && a.length) { setScreen('admin'); return { admin: true }; }
        if (saved && !error) { setBlocked(Date.now()); setScreen('login'); await supabase.auth.signOut(); }
      }
      return m;
    } catch (e) { markOffline(); return saved; }
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (session === undefined) return;
    if (session) {
      loadShop().then((m) => {
        if (m && !m.admin) setScreen((cur) => (cur === 'ready' ? cur : 'home'));
      });
    } else {
      setShop(null); setMember(null);
      setScreen((cur) => (['home', 'ready', 'admin'].includes(cur) ? 'welcome' : cur));
    }
  }, [session, loadShop]);

  // لو في حساب مفتوح منستنى محله يحضر (ثانيتين بالكتير) عشان ما تبين شاشة الترحيب بالغلط
  const [waited, setWaited] = useState(false);
  useEffect(() => { const t = setTimeout(() => setWaited(true), 2000); return () => clearTimeout(t); }, []);
  const booted = fontsOk && session !== undefined && (!session || screen !== 'welcome' || waited);
  useEffect(() => {
    if (!booted || Platform.OS !== 'web' || typeof document === 'undefined') return;
    const b = document.getElementById('boot');
    if (!b) return;
    b.style.pointerEvents = 'none';
    // التطبيق بينفتح زي باب المحل: بيطلع لفوق وتحته مظلة
    if (motionOn()) {
      b.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(4px)', offset: 0.14 }, { transform: 'translateY(calc(-100% - 40px))' }], { duration: 700, delay: 60, easing: 'cubic-bezier(.6,0,.3,1)', fill: 'forwards' });
      setTimeout(() => b.remove(), 790);
    } else { b.style.transition = 'opacity .2s'; b.style.opacity = '0'; setTimeout(() => b.remove(), 220); }
  }, [booted]);

  if (!fontsOk || session === undefined) {
    return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg }}><ActivityIndicator color={C.accent} /></View>;
  }

  const p = { go: setScreen, draft, setDraft, shop, member };
  const screens = {
    welcome: <Welcome {...p} />,
    login: <Login {...p} blocked={blocked} />,
    signup: <Signup {...p} onRegistered={async () => { await supabase.rpc('accept_terms'); await loadShop(); setDraft(EMPTY); }} />,
    shopInfo: <ShopInfo {...p} />,
    shopType: <ShopType {...p} />,
    currency: <Currency {...p} onRegistered={async () => { await supabase.rpc('accept_terms'); await loadShop(); setDraft(EMPTY); }} />,
    ready: <Ready {...p} />,
    terms: <TermsScreen close={() => setScreen('signup')} />,
    admin: <AdminPanel standalone close={() => setAskOut(true)} />,
    home: shop ? <Main key={shop.id} shop={shop} member={member} onSignOut={() => setAskOut(true)} /> : <Welcome {...p} />,
  };
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, direction: 'rtl' }}>
      <StatusBar style="dark" />
      <Stage k={screen === 'home' && !shop ? 'welcome' : screen} depth={ORDER.indexOf(screen)}>{screens[screen] || screens.welcome}</Stage>
      {askOut ? <SignOutConfirm busy={outBusy} cancel={() => setAskOut(false)} ok={async () => { setOutBusy(true); try { await supabase.auth.signOut(); } finally { setOutBusy(false); setAskOut(false); } }} /> : null}
    </View>
  );
}

// تأكيد قبل الخروج: شاشة كبيرة بالنص
function SignOutConfirm({ ok, cancel, busy }) {
  useBack(busy ? () => {} : cancel, 3);
  return (
    <View style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 1000, backgroundColor: 'rgba(15,23,42,0.55)', alignItems: 'center', justifyContent: 'center', padding: 24 }} accessibilityViewIsModal>
      <Pressable onPress={busy ? undefined : cancel} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} accessibilityLabel="رجوع" />
      <View style={{ width: '100%', maxWidth: 380, backgroundColor: '#fff', borderRadius: 22, padding: 24, alignItems: 'center' }}>
        <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: C.redSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 14 }}>
          <Svg width={30} height={30} viewBox="0 0 24 24" fill="none" stroke={C.red} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Path d="M15 4h3a2 2 0 012 2v12a2 2 0 01-2 2h-3M10 17l-5-5 5-5M5 12h11" /></Svg>
        </View>
        <T weight="bold" style={{ fontSize: 20, color: C.ink, textAlign: 'center' }}>بدك تطلع من الحساب؟</T>
        <T style={{ fontSize: 15, color: C.muted, textAlign: 'center', marginTop: 8, marginBottom: 20, lineHeight: 24 }}>عشان ترجع بتحتاج رقم الجوال وكلمة السر.</T>
        <View style={{ width: '100%', gap: 10 }}>
          <Pressable onPress={busy ? undefined : ok} style={{ backgroundColor: C.red, borderRadius: 14, paddingVertical: 15, alignItems: 'center', opacity: busy ? 0.6 : 1 }} accessibilityRole="button">
            <T weight="bold" style={{ color: '#fff', fontSize: 16 }}>{busy ? 'لحظة…' : 'أه، اطلع'}</T>
          </Pressable>
          <Button title="لا، خليني" kind="secondary" onPress={cancel} disabled={busy} />
        </View>
      </View>
    </View>
  );
}
