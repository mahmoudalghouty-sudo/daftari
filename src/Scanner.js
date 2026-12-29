// مسح الباركود بكاميرا الجوال (على الموقع).
// بنستعمل قارئ المتصفح نفسه إذا موجود (أسرع)، وإلا مكتبة ZXing (بتشتغل على آيفون كمان).
import React, { useEffect, useRef, useState } from 'react';
import { View, Pressable, Platform, ActivityIndicator } from 'react-native';
import { C, T, Svg, Path } from './ui';
import { createPortal } from 'react-dom';
import { useBack } from './back';

let zxingPromise = null;
function loadZXing() {
  if (window.ZXing) return Promise.resolve(window.ZXing);
  if (!zxingPromise) {
    zxingPromise = new Promise((res, rej) => {
      const sc = document.createElement('script');
      sc.src = window.location.pathname.replace(/[^/]*$/, '') + 'zxing.min.js';
      sc.onload = () => res(window.ZXing);
      sc.onerror = () => { zxingPromise = null; rej(new Error('zxing')); };
      document.head.appendChild(sc);
    });
  }
  return zxingPromise;
}

export const canScan = () =>
  Platform.OS === 'web' && typeof navigator !== 'undefined' && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);

function beep() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx(); const o = ctx.createOscillator(); const g = ctx.createGain();
    o.frequency.value = 1400; g.gain.value = 0.08; o.connect(g); g.connect(ctx.destination);
    o.start(); setTimeout(() => { o.stop(); ctx.close(); }, 90);
  } catch (e) {}
  try { navigator.vibrate && navigator.vibrate(60); } catch (e) {}
}

const ERR = {
  NotAllowedError: 'ما سمحت للموقع يستعمل الكاميرا. افتح إعدادات المتصفح واسمح للكاميرا، وجرّب مرة تانية.',
  NotFoundError: 'ما لقينا كاميرا على هاد الجهاز.',
  NotReadableError: 'الكاميرا مستعملة ببرنامج تاني. سكّره وجرّب.',
  OverconstrainedError: 'ما قدرنا نفتح الكاميرا الخلفية.',
};

// continuous: الكاشير بيضل يمسح أصناف ورا بعض. onCode بيرجّع رسالة قصيرة بتطلع تحت.
export function BarcodeScanner({ onCode, onClose, continuous = false, title = 'امسح الباركود' }) {
  useBack(onClose, 3);
  const videoRef = useRef(null);
  const [state, setState] = useState('starting'); // starting | on | error
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState(null);
  const [torch, setTorch] = useState(null); // null = ما بتدعم
  const stopRef = useRef(() => {});
  const lastRef = useRef({ code: '', n: 0, at: 0, seen: {} });
  const cbRef = useRef(onCode); cbRef.current = onCode;

  useEffect(() => {
    let alive = true; let stream = null; let raf = 0; let controls = null;
    const handle = (raw) => {
      const code = String(raw || '').trim();
      if (!code) return;
      const now = Date.now();
      const st = lastRef.current;
      // الكاميرا مرات بتقرأ رقم غلط للحظة: ما منعتمد الرقم إلا لما تقرأه مرتين ورا بعض
      if (code !== st.code || now - st.at > 700) { st.code = code; st.n = 0; }
      st.n += 1; st.at = now;
      // نفس الباركود ما بينحسب مرة تانية إلا إذا غاب عن الكاميرا شوي (الكاشير بعّده ورجّعه)
      if (st.seen[code] && now - st.seen[code] < 1200) { st.seen[code] = now; return; }
      if (st.n < 2) return;
      st.seen[code] = now;
      beep();
      const res = cbRef.current(code);
      if (!continuous) { stopAll(); onClose(); return; }
      if (res) setMsg({ ...res, at: now });
    };
    const stopAll = () => {
      cancelAnimationFrame(raf);
      try { controls && controls.stop(); } catch (e) {}
      try { stream && stream.getTracks().forEach((t) => t.stop()); } catch (e) {}
    };
    stopRef.current = stopAll;

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
        if (!alive) return stopAll();
        const v = videoRef.current;
        v.srcObject = stream; v.setAttribute('playsinline', 'true'); v.muted = true;
        await v.play().catch(() => {});
        const track = stream.getVideoTracks()[0];
        try { const cap = track.getCapabilities && track.getCapabilities(); if (cap && cap.torch) setTorch(false); } catch (e) {}
        setState('on');

        let native = null;
        if ('BarcodeDetector' in window) {
          try {
            const fm = await window.BarcodeDetector.getSupportedFormats();
            const want = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'qr_code'].filter((f) => fm.includes(f));
            if (want.includes('ean_13')) native = new window.BarcodeDetector({ formats: want });
          } catch (e) {}
        }
        if (native) {
          let last = 0;
          const loop = async (t) => {
            if (!alive) return;
            if (t - last > 140 && v.readyState >= 2) {
              last = t;
              try { const r = await native.detect(v); if (r && r[0]) handle(r[0].rawValue); } catch (e) {}
            }
            raf = requestAnimationFrame(loop);
          };
          raf = requestAnimationFrame(loop);
        } else {
          // المكتبة بتنزل بس لما حدا يفتح الكاميرا أول مرة (وبتنحفظ على الجهاز بعدها)
          const Z = await loadZXing();
          const hints = new Map();
          const F = Z.BarcodeFormat;
          hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128, F.CODE_39, F.ITF, F.QR_CODE]);
          hints.set(Z.DecodeHintType.TRY_HARDER, true);
          const reader = new Z.BrowserMultiFormatReader(hints, 120);
          if (!alive) return stopAll();
          controls = { stop: () => reader.reset() };
          reader.decodeFromStream(stream, v, (result) => { if (result && alive) handle(result.getText()); }).catch(() => {});
        }
      } catch (e) {
        if (!alive) return;
        setState('error');
        setErr(ERR[e && e.name] || (typeof window !== 'undefined' && !window.isSecureContext ? 'الكاميرا بتشتغل بس على رابط آمن (https).' : 'ما قدرنا نفتح الكاميرا. جرّب مرة تانية.'));
      }
    })();
    return () => { alive = false; stopAll(); };
  }, []);

  const toggleTorch = async () => {
    try {
      const track = videoRef.current.srcObject.getVideoTracks()[0];
      await track.applyConstraints({ advanced: [{ torch: !torch }] }); setTorch(!torch);
    } catch (e) {}
  };
  const close = () => { stopRef.current(); onClose(); };
  const fresh = msg && Date.now() - msg.at < 4000;

  const ui = (
    <View style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 1000, backgroundColor: '#000' }} accessibilityViewIsModal>
      {React.createElement('video', { ref: videoRef, autoPlay: true, playsInline: true, muted: true, style: { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' } })}
      {/* المربع */}
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: '78%', maxWidth: 380, height: 170, borderRadius: 18, borderWidth: 3, borderColor: '#fff', boxShadow: '0 0 0 2000px rgba(0,0,0,0.45)' }} />
        <View style={{ position: 'absolute', width: '70%', maxWidth: 340, height: 2, backgroundColor: '#EF4444' }} />
      </View>
      {/* فوق */}
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, padding: 16, paddingTop: 22, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="سكّر الكاميرا" style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}>
          <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={2.2} strokeLinecap="round"><Path d="M6 6l12 12M18 6L6 18" /></Svg>
        </Pressable>
        <T weight="semibold" style={{ flex: 1, color: '#fff', fontSize: 17 }}>{title}</T>
        {torch !== null ? (
          <Pressable onPress={toggleTorch} accessibilityRole="button" accessibilityLabel={torch ? 'طفّي الضو' : 'شغّل الضو'} style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: torch ? '#FACC15' : 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={torch ? '#000' : '#fff'} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><Path d="M13 2L3 14h9l-1 8 10-12h-9z" /></Svg>
          </Pressable>
        ) : null}
      </View>
      {/* تحت */}
      <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, padding: 18, paddingBottom: 30, gap: 12, alignItems: 'center' }}>
        {state === 'starting' ? <ActivityIndicator color="#fff" /> : null}
        {state === 'error' ? (
          <View style={{ backgroundColor: '#fff', borderRadius: 16, padding: 16, gap: 10, alignSelf: 'stretch' }}>
            <T style={{ fontSize: 14, color: C.red, lineHeight: 22 }}>{err}</T>
            <Pressable onPress={close} accessibilityRole="button" style={{ height: 46, borderRadius: 14, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center' }}>
              <T weight="semibold" style={{ color: '#fff', fontSize: 15 }}>رجوع</T>
            </Pressable>
          </View>
        ) : null}
        {state === 'on' ? (
          fresh ? (
            <View style={{ backgroundColor: msg.ok === false ? '#FEF2F2' : '#F0FDF4', borderRadius: 14, paddingHorizontal: 16, paddingVertical: 12, alignSelf: 'stretch' }}>
              <T weight="semibold" style={{ fontSize: 15, color: msg.ok === false ? C.red : C.green, textAlign: 'center' }}>{msg.text}</T>
            </View>
          ) : <T style={{ color: '#fff', fontSize: 14, textAlign: 'center' }}>قرّب الباركود من المربع وخليه ثابت</T>
        ) : null}
        {continuous && state === 'on' ? (
          <Pressable onPress={close} accessibilityRole="button" style={{ height: 52, borderRadius: 16, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', alignSelf: 'stretch' }}>
            <T weight="semibold" style={{ color: C.ink, fontSize: 16 }}>خلصت · ارجع للفاتورة</T>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
  // فوق كل الشاشة (حتى الشريط اللي تحت)
  return typeof document !== 'undefined' ? createPortal(ui, document.body) : ui;
}

// زر الكاميرا الصغير
export function ScanButton({ onPress, label = 'امسح بالكاميرا', size = 50 }) {
  if (!canScan()) return null;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={{ width: size, height: size, borderRadius: 16, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
        <Path d="M3 7V5a2 2 0 012-2h2M17 3h2a2 2 0 012 2v2M21 17v2a2 2 0 01-2 2h-2M7 21H5a2 2 0 01-2-2v-2M7 8v8M10 8v8M13 8v8M16 8v8" />
      </Svg>
    </Pressable>
  );
}
