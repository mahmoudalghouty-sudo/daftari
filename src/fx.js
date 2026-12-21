// أصوات وحركات خفيفة للتطبيق. الأصوات مصنوعة بالكود (بدون ملفات)، فما بتثقّل التطبيق.
import { Platform, StyleSheet } from 'react-native';

const web = Platform.OS === 'web' && typeof window !== 'undefined';
let ctx = null;
let on = true;
try { if (web) on = window.localStorage.getItem('fx:sound') !== 'off'; } catch (e) {}

export const soundOn = () => on;
export function setSound(v) {
  on = !!v;
  try { window.localStorage.setItem('fx:sound', on ? 'on' : 'off'); } catch (e) {}
  if (on) play('tap');
}

function ac() {
  if (!web) return null;
  if (!ctx) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; ctx = new A(); }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

// نغمة وحدة: تردد، مدة، نوع الموجة، قوة، وتأخير
function tone(a, f, d, type = 'sine', vol = 0.12, at = 0, slide = 0) {
  const t = a.currentTime + at;
  const o = a.createOscillator(); const g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(f * slide, t + d);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g).connect(a.destination);
  o.start(t); o.stop(t + d + 0.02);
}

const SOUNDS = {
  tap: (a) => tone(a, 900, 0.045, 'triangle', 0.05, 0, 0.6),
  add: (a) => { tone(a, 1320, 0.07, 'square', 0.05); }, // بيب الباركود
  remove: (a) => tone(a, 520, 0.09, 'triangle', 0.07, 0, 0.7),
  success: (a) => { tone(a, 660, 0.12, 'sine', 0.12); tone(a, 880, 0.12, 'sine', 0.12, 0.09); tone(a, 1320, 0.28, 'sine', 0.13, 0.18); },
  cash: (a) => { tone(a, 2093, 0.18, 'triangle', 0.08); tone(a, 2637, 0.35, 'triangle', 0.08, 0.07); },
  error: (a) => { tone(a, 220, 0.12, 'sawtooth', 0.05); tone(a, 180, 0.18, 'sawtooth', 0.05, 0.1); },
  open: (a) => tone(a, 440, 0.12, 'sine', 0.06, 0, 1.6),
};

const BUZZ = { add: 12, success: [20, 40, 30], error: [40, 30, 40], cash: 25, remove: 10 };

export function play(name) {
  if (!web) return;
  try { if (navigator.vibrate && BUZZ[name]) navigator.vibrate(BUZZ[name]); } catch (e) {}
  if (!on) return;
  try { const a = ac(); if (a && SOUNDS[name]) SOUNDS[name](a); } catch (e) {}
}

// حركات جاهزة (لازم تكون بـ StyleSheet.create عشان react-native-web يحوّلها لـ CSS)
const kf = (frames, dur, more = {}) => ({ animationKeyframes: [frames], animationDuration: dur, animationTimingFunction: 'cubic-bezier(.2,.8,.2,1)', animationFillMode: 'both', ...more });
const A = web ? StyleSheet.create({
  enter: kf({ '0%': { opacity: 0, transform: 'translateY(14px)' }, '100%': { opacity: 1, transform: 'translateY(0)' } }, '320ms'),
  pop: kf({ '0%': { opacity: 0, transform: 'scale(.4)' }, '60%': { opacity: 1, transform: 'scale(1.12)' }, '100%': { opacity: 1, transform: 'scale(1)' } }, '520ms'),
  ring: kf({ '0%': { opacity: 0.7, transform: 'scale(.8)' }, '100%': { opacity: 0, transform: 'scale(1.8)' } }, '1100ms', { animationIterationCount: 2, animationTimingFunction: 'ease-out' }),
  shake: kf({ '0%': { transform: 'translateX(0)' }, '20%': { transform: 'translateX(-7px)' }, '40%': { transform: 'translateX(6px)' }, '60%': { transform: 'translateX(-4px)' }, '80%': { transform: 'translateX(2px)' }, '100%': { transform: 'translateX(0)' } }, '380ms', { animationTimingFunction: 'ease' }),
  slideUp: kf({ '0%': { opacity: 0, transform: 'translateY(40px)' }, '100%': { opacity: 1, transform: 'translateY(0)' } }, '300ms'),
  bump: kf({ '0%': { transform: 'scale(1)' }, '40%': { transform: 'scale(1.06)' }, '100%': { transform: 'scale(1)' } }, '260ms'),
}) : {};
export const anim = {
  enter: A.enter || null, pop: A.pop || null, ring: A.ring || null, shake: A.shake || null, slideUp: A.slideUp || null, bump: A.bump || null,
  delay: (ms) => (web ? { animationDelay: `${ms}ms` } : null),
};

// ضغطة على أي زر: الزر بيصغر شوي وبيرجع بنعومة، وصوت تك خفيف
export function installTouchFx() {
  if (!web || typeof document === 'undefined' || window.__fx) return;
  window.__fx = true;
  const css = `
  [role="button"],[role="tab"],[role="radio"],[role="checkbox"],[role="switch"],[data-fx]{transition:transform .18s cubic-bezier(.2,.8,.2,1),box-shadow .18s,background-color .2s,opacity .2s;-webkit-tap-highlight-color:transparent;user-select:none}
  [role="button"]:active,[role="tab"]:active,[role="radio"]:active,[role="checkbox"]:active,[role="switch"]:active{transform:scale(.95)}
  [role="button"][aria-disabled="true"]:active{transform:none}
  @media (hover:hover){[role="button"]:hover{filter:brightness(1.03)}}
  input,textarea{transition:border-color .2s,box-shadow .2s}
  input:focus,textarea:focus{box-shadow:0 0 0 4px rgba(29,78,216,.12)}
  *{scrollbar-width:thin}
  @media (prefers-reduced-motion: reduce){*{animation:none!important;transition:none!important}}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  document.addEventListener('pointerdown', (e) => {
    const el = e.target && e.target.closest && e.target.closest('[role="button"],[role="tab"],[role="radio"],[role="checkbox"],[role="switch"]');
    if (el && el.getAttribute('aria-disabled') !== 'true') play('tap');
  }, { passive: true });
}
