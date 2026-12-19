import React, { useEffect, useState, useCallback } from 'react';
import { View, ActivityIndicator, I18nManager, Platform } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFonts, ReadexPro_400Regular, ReadexPro_500Medium, ReadexPro_600SemiBold, ReadexPro_700Bold } from '@expo-google-fonts/readex-pro';
import { supabase } from './src/supabase';
import { C } from './src/ui';
import { Welcome, Login, Signup, ShopInfo, ShopType, Currency, Ready } from './src/screens/Auth';
import { Main } from './src/screens/Main';

if (Platform.OS === 'web') {
  if (typeof document !== 'undefined') { document.documentElement.dir = 'rtl'; document.documentElement.lang = 'ar'; document.title = 'دفتري'; }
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

const EMPTY = { phone: '', code: '', password: '', shopName: '', ownerName: '', shopType: 'market', currency: 'ILS' };

export default function App() {
  const [fontsOk] = useFonts({ ReadexPro_400Regular, ReadexPro_500Medium, ReadexPro_600SemiBold, ReadexPro_700Bold });
  const [session, setSession] = useState(undefined);
  const [screen, setScreen] = useState('welcome');
  const [draft, setDraft] = useState(EMPTY);
  const [shop, setShop] = useState(null);
  const [member, setMember] = useState(null);

  const loadShop = useCallback(async () => {
    const { data: u } = await supabase.auth.getUser();
    if (!u || !u.user) return null;
    const { data: m } = await supabase.from('shop_members').select('*, shops(*)').eq('user_id', u.user.id).eq('active', true).limit(1).maybeSingle();
    setMember(m || null);
    setShop(m ? m.shops : null);
    return m;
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
        if (m) setScreen((cur) => (cur === 'ready' ? cur : 'home'));
      });
    } else {
      setShop(null); setMember(null);
      setScreen((cur) => (['home', 'ready'].includes(cur) ? 'welcome' : cur));
    }
  }, [session, loadShop]);

  if (!fontsOk || session === undefined) {
    return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg }}><ActivityIndicator color={C.blue} /></View>;
  }

  const p = { go: setScreen, draft, setDraft, shop, member };
  const screens = {
    welcome: <Welcome {...p} />,
    login: <Login {...p} />,
    signup: <Signup {...p} />,
    shopInfo: <ShopInfo {...p} />,
    shopType: <ShopType {...p} />,
    currency: <Currency {...p} onRegistered={async () => { await loadShop(); setDraft(EMPTY); }} />,
    ready: <Ready {...p} />,
    home: shop ? <Main key={shop.id} shop={shop} member={member} onSignOut={() => supabase.auth.signOut()} /> : <Welcome {...p} />,
  };
  return (
    <View style={{ flex: 1, backgroundColor: C.bg, direction: 'rtl' }}>
      <StatusBar style="dark" />
      {screens[screen] || screens.welcome}
    </View>
  );
}
