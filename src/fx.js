// روح التطبيق: أصوات وحركات. الأصوات مصنوعة بالكود (بدون ملفات)، فما بتثقّل التطبيق.
import { Platform, StyleSheet } from 'react-native';

const web = Platform.OS === 'web' && typeof window !== 'undefined';
const get = (k) => { try { return window.localStorage.getItem(k); } catch (e) { return null; } };
const put = (k, v) => { try { window.localStorage.setItem(k, v); } catch (e) {} };
let on = !web || get('fx:sound') !== 'off';
let moving = !web || get('fx:motion') !== 'off';
const still = () => web && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const force = () => web && get('fx:motion') === 'force'; // تلفونه موقّف الحركات، بس هو شغّلها من إعدادات التطبيق
const calm = () => still() && !force();
export const phoneStill = () => still();

export const soundOn = () => on;
export function setSound(v) { on = !!v; put('fx:sound', on ? 'on' : 'off'); if (on) play('success'); }
export const motionSetting = () => moving && !calm();
export const motionOn = () => web && moving && !calm() && !!window.Element && !!window.Element.prototype.animate;
export function setMotion(v) {
  moving = !!v; put('fx:motion', !moving ? 'off' : still() ? 'force' : 'on');
  mark();
}

const mark = () => { if (web) document.documentElement.toggleAttribute('data-still', !moving || calm()); };

// ───────── الأصوات ─────────
let ctx = null; let bus = null; let room = null;
function ac() {
  if (!web) return null;
  if (!ctx) {
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return null;
    ctx = new A(); wire(ctx);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
// مخرج واحد مضبوط (عشان ما يعلى الصوت لو اجتمعوا)، وصدى خفيف للرنّات
function wire(a) {
  const out = a.createDynamicsCompressor(); out.threshold.value = -12; out.ratio.value = 6; out.attack.value = 0.002; out.connect(a.destination);
  bus = a.createGain(); bus.gain.value = 2.3; bus.connect(out); // سماعة التلفون ضعيفة
  const n = Math.floor(a.sampleRate * 0.9); const ir = a.createBuffer(2, n, a.sampleRate);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.2); }
  const cv = a.createConvolver(); cv.buffer = ir; room = a.createGain(); room.gain.value = 0.22; room.connect(cv).connect(bus);
}
// نغمة: تردد، مدة، موجة، قوة، تأخير، انزلاق، صدى
function tone(a, f, d, type = 'sine', vol = 0.12, at = 0, slide = 0, wet = false) {
  const t = a.currentTime + at; const o = a.createOscillator(); const g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(f * slide, t + d);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(g); g.connect(bus); if (wet) g.connect(room);
  o.start(t); o.stop(t + d + 0.02);
}
// هبّة هوا أو ورق: ضجة مصفّاة بتنزلق من تردد لتردد
function air(a, d, f0, f1, vol, at = 0, q = 0.9) {
  const t = a.currentTime + at; const n = Math.floor(a.sampleRate * d); const b = a.createBuffer(1, n, a.sampleRate); const x = b.getChannelData(0);
  for (let i = 0; i < n; i++) x[i] = (Math.random() * 2 - 1) * (0.75 + 0.25 * Math.sin(i / 90));
  const s = a.createBufferSource(); s.buffer = b; const p = a.createBiquadFilter(); p.type = 'bandpass'; p.Q.value = q;
  p.frequency.setValueAtTime(f0, t); p.frequency.exponentialRampToValueAtTime(f1, t + d);
  const g = a.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + d * 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  s.connect(p).connect(g).connect(bus); s.start(t);
}
// ضربة خشب دافية (ماريمبا)
const wood = (a, f, vol = 0.12, at = 0, d = 0.32) => { tone(a, f, d, 'sine', vol, at, 0, true); tone(a, f * 3.98, 0.06, 'sine', vol * 0.35, at); };
const SCALE = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51]; // سلّم خماسي: أي نغمتين ورا بعض بيطلعوا حلوين

export const SOUNDS = {
  tap: (a) => { tone(a, 1050, 0.04, 'sine', 0.07, 0, 0.62); air(a, 0.025, 2600, 1800, 0.03); },
  tab: (a, i = 0) => wood(a, SCALE[i % 5], 0.075, 0, 0.22),
  open: (a) => { air(a, 0.24, 700, 3600, 0.17); tone(a, 196, 0.16, 'sine', 0.06, 0.02, 1.5); },
  close: (a) => { air(a, 0.2, 3000, 700, 0.14); tone(a, 260, 0.12, 'sine', 0.05, 0.06, 0.6); },
  sheet: (a) => { air(a, 0.15, 900, 2400, 0.11); tone(a, 330, 0.1, 'sine', 0.045, 0.01, 1.35); },
  // بيب الباركود، ومعه نغمة بتطلع درجة مع كل صنف جديد بالفاتورة
  add: (a, n = 1) => { tone(a, 1980, 0.055, 'triangle', 0.09); wood(a, SCALE[Math.max(0, n - 1) % SCALE.length], 0.09, 0.035, 0.28); },
  remove: (a) => { tone(a, 620, 0.11, 'triangle', 0.08, 0, 0.55); air(a, 0.08, 1800, 700, 0.03); },
  success: (a) => { [0, 2, 3, 5].forEach((i, k) => wood(a, SCALE[i], 0.12, k * 0.075, 0.5)); wood(a, SCALE[7], 0.08, 0.32, 0.8); },
  cash: (a) => { [2093, 2637, 3322, 4186].forEach((f, i) => tone(a, f, 0.5 - i * 0.07, 'sine', 0.07, i * 0.012, 0, true)); [2349, 2960].forEach((f) => tone(a, f, 0.55, 'sine', 0.05, 0.1, 0, true)); air(a, 0.09, 500, 260, 0.12, 0.02, 0.7); },
  print: (a) => { for (let i = 0; i < 9; i++) air(a, 0.032, 1500 + (i % 3) * 260, 1200, 0.13, i * 0.058, 3); },
  // باب المحل بينزل: دقّات حديد ورا بعض
  shutter: (a) => { for (let i = 0; i < 9; i++) { air(a, 0.05, 1100 - i * 70, 520, 0.16, i * 0.066, 1.6); tone(a, 150 - i * 6, 0.05, 'triangle', 0.05, i * 0.066); } },
  stamp: (a) => { tone(a, 130, 0.2, 'sine', 0.34, 0, 0.42); air(a, 0.07, 900, 300, 0.2, 0, 0.6); air(a, 0.16, 2400, 900, 0.03, 0.09); },
  error: (a) => { tone(a, 247, 0.13, 'triangle', 0.13, 0, 0.92); tone(a, 185, 0.2, 'triangle', 0.13, 0.12, 0.9); },
};
const BUZZ = { add: 12, success: [20, 40, 30], error: [40, 30, 40], cash: 25, remove: 10, stamp: 35 };

export function play(name, arg) {
  if (!web) return;
  if (window.__fxlog) window.__fxlog.push([name, arg, performance.now()]);
  try { if (navigator.vibrate && BUZZ[name]) navigator.vibrate(BUZZ[name]); } catch (e) {}
  if (!on) return;
  try { const a = ac(); if (a && SOUNDS[name]) SOUNDS[name](a, arg); } catch (e) {}
}

// ───────── الحركات ─────────
const EASE = 'cubic-bezier(.2,.8,.2,1)'; const SPRING = 'cubic-bezier(.34,1.56,.64,1)';
const kf = (frames, dur, more = {}) => ({ animationKeyframes: [frames], animationDuration: dur, animationTimingFunction: EASE, animationFillMode: 'both', ...more });
const A = web ? StyleSheet.create({
  enter: kf({ '0%': { opacity: 0, transform: 'translateY(14px)' }, '100%': { opacity: 1, transform: 'translateY(0)' } }, '320ms'),
  line: kf({ '0%': { opacity: 0, transform: 'translateX(34px) scale(.96)' }, '100%': { opacity: 1, transform: 'translateX(0) scale(1)' } }, '340ms', { animationTimingFunction: SPRING }),
  pop: kf({ '0%': { opacity: 0, transform: 'scale(.4)' }, '60%': { opacity: 1, transform: 'scale(1.12)' }, '100%': { opacity: 1, transform: 'scale(1)' } }, '520ms'),
  ring: kf({ '0%': { opacity: 0.7, transform: 'scale(.8)' }, '100%': { opacity: 0, transform: 'scale(1.8)' } }, '1100ms', { animationIterationCount: 2, animationTimingFunction: 'ease-out' }),
  shake: kf({ '0%': { transform: 'translateX(0)' }, '20%': { transform: 'translateX(-7px)' }, '40%': { transform: 'translateX(6px)' }, '60%': { transform: 'translateX(-4px)' }, '80%': { transform: 'translateX(2px)' }, '100%': { transform: 'translateX(0)' } }, '380ms', { animationTimingFunction: 'ease' }),
  slideUp: kf({ '0%': { transform: 'translateY(100%)' }, '100%': { transform: 'translateY(0)' } }, '380ms', { animationTimingFunction: 'cubic-bezier(.22,1.12,.36,1)' }),
  bump: kf({ '0%': { transform: 'scale(1)' }, '40%': { transform: 'scale(1.06)' }, '100%': { transform: 'scale(1)' } }, '260ms'),
  print: kf({ '0%': { transform: 'translateY(-101%)' }, '100%': { transform: 'translateY(0)' } }, '560ms', { animationTimingFunction: 'steps(9, end)' }),
  stamp: kf({ '0%': { opacity: 0, transform: 'rotate(-24deg) scale(2.6)' }, '55%': { opacity: 1, transform: 'rotate(-11deg) scale(.93)' }, '100%': { opacity: 1, transform: 'rotate(-11deg) scale(1)' } }, '420ms', { animationTimingFunction: 'cubic-bezier(.5,0,.3,1)' }),
  beam: kf({ '0%': { transform: 'translateY(-13px)' }, '50%': { transform: 'translateY(13px)' }, '100%': { transform: 'translateY(-13px)' } }, '2400ms', { animationIterationCount: 'infinite', animationTimingFunction: 'ease-in-out' }),
  shut: kf({ '0%': { transform: 'translateY(-100%)' }, '100%': { transform: 'translateY(0)' } }, '640ms', { animationDelay: '200ms', animationTimingFunction: 'steps(9, end)' }),
  // شمس وقمر الرئيسية: بتطلع بنعومة وبعدين بتتنفّس
  dawn: kf({ '0%': { opacity: 0, transform: 'translateY(46px) scale(.8)' }, '100%': { opacity: 1, transform: 'translateY(0) scale(1)' } }, '1500ms', { animationTimingFunction: 'cubic-bezier(.16,.84,.3,1)' }),
  breathe: kf({ '0%': { opacity: 0.75, transform: 'scale(1)' }, '50%': { opacity: 1, transform: 'scale(1.1)' }, '100%': { opacity: 0.75, transform: 'scale(1)' } }, '7000ms', { animationIterationCount: 'infinite', animationTimingFunction: 'ease-in-out' }),
  drift: kf({ '0%': { transform: 'translateX(-14px)' }, '50%': { transform: 'translateX(16px)' }, '100%': { transform: 'translateX(-14px)' } }, '16000ms', { animationIterationCount: 'infinite', animationTimingFunction: 'ease-in-out' }),
  twinkle: kf({ '0%': { opacity: 0.2 }, '50%': { opacity: 0.95 }, '100%': { opacity: 0.2 } }, '3600ms', { animationIterationCount: 'infinite', animationTimingFunction: 'ease-in-out' }),
  sway: kf({ '0%': { transform: 'translateY(3px) rotate(-1.5deg)' }, '50%': { transform: 'translateY(-4px) rotate(1.5deg)' }, '100%': { transform: 'translateY(3px) rotate(-1.5deg)' } }, '5200ms', { animationIterationCount: 'infinite', animationTimingFunction: 'ease-in-out' }),
  grow: kf({ '0%': { transform: 'scaleX(0)' }, '100%': { transform: 'scaleX(1)' } }, '900ms', { animationDelay: '160ms', animationTimingFunction: 'cubic-bezier(.2,.85,.25,1)', transformOrigin: 'right center' }),
  stretch: kf({ '0%': { transform: 'scale(1,1)' }, '38%': { transform: 'scale(1.7,.72)' }, '72%': { transform: 'scale(.92,1.06)' }, '100%': { transform: 'scale(1,1)' } }, '440ms', { animationTimingFunction: 'ease-out' }),
  petal: kf({ '0%': { opacity: 0, transform: 'translateY(0) scale(.3)' }, '18%': { opacity: 1, transform: 'translateY(-34px) scale(1)' }, '100%': { opacity: 0, transform: 'translateY(-190px) scale(.7) rotate(160deg)' } }, '2600ms', { animationTimingFunction: 'cubic-bezier(.2,.6,.4,1)' }),
  sheen: kf({ '0%': { transform: 'translateX(-160%) skewX(-18deg)' }, '100%': { transform: 'translateX(520%) skewX(-18deg)' } }, '1300ms', { animationDelay: '500ms', animationTimingFunction: 'ease-in-out' }),
}) : {};
const NAMES = ['enter', 'line', 'pop', 'ring', 'shake', 'slideUp', 'bump', 'print', 'stamp', 'beam', 'shut', 'sheen', 'dawn', 'breathe', 'drift', 'twinkle', 'sway', 'grow', 'petal', 'stretch'];
export const anim = { ...Object.fromEntries(NAMES.map((n) => [n, A[n] || null])), delay: (ms) => (web ? { animationDelay: `${ms}ms` } : null) };

// آخر كبسة: من وين الشاشة الجديدة لازم تنفتح
export const BTN = '[role="button"],[role="tab"],[role="radio"],[role="checkbox"],[role="switch"]';
let press = null;
export const lastPress = () => press;
export const labelOf = (el) => (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 80);

const layer = (css) => { const d = document.createElement('div'); d.setAttribute('aria-hidden', 'true'); d.setAttribute('data-ghost', ''); d.style.cssText = `position:fixed;pointer-events:none;${css}`; document.body.appendChild(d); return d; };
const light = (c) => { const m = /rgba?\((\d+), ?(\d+), ?(\d+)(?:, ?([\d.]+))?/.exec(c || ''); return !m || m[4] === '0' || (m[1] * 3 + m[2] * 6 + m[3]) / 10 > 150; };

// موجة حبر من مكان الإصبع
function ink(p) {
  if (!motionOn()) return;
  const r = p.rect; if (r.width < 8 || r.height < 8) return;
  const box = layer(`z-index:2147483000;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;border-radius:${p.radius};overflow:hidden`); box.setAttribute('data-ink', '');
  const R = Math.min(420, Math.hypot(r.width, r.height)); const c = document.createElement('div');
  c.style.cssText = `position:absolute;left:${p.x - r.left - R}px;top:${p.y - r.top - R}px;width:${R * 2}px;height:${R * 2}px;border-radius:50%;background:${light(p.bg) ? 'rgba(51,51,127,.13)' : 'rgba(255,255,255,.28)'}`;
  box.appendChild(c);
  c.animate([{ transform: 'scale(.08)', opacity: 1 }, { transform: 'scale(1)', opacity: 0 }], { duration: 460, easing: 'cubic-bezier(.2,.6,.3,1)' }).onfinish = () => box.remove();
}

// الصنف بيطير من مكان الكبسة للمجموع، والمجموع بينبض
export function fly(text, toId = 'bill-total') {
  if (!motionOn()) return;
  const to = document.querySelector(`[data-testid="${toId}"]`); if (!to) return;
  const src = press && Date.now() - press.t < 700 ? press.rect : (document.querySelector('[data-testid="bill-scan"]') || to).getBoundingClientRect();
  const b = to.getBoundingClientRect(); const x0 = src.left + src.width / 2; const y0 = src.top + src.height / 2; const x1 = b.left + b.width / 2; const y1 = b.top + b.height / 2;
  const d = layer('z-index:800;left:0;top:0;background:#F2B134;color:#1B1B3A;border-radius:99px;padding:5px 12px;font:14px ReadexPro_600SemiBold,sans-serif;direction:rtl;white-space:nowrap;box-shadow:0 6px 18px rgba(27,27,58,.28)');
  d.textContent = text; const w = d.offsetWidth / 2; const h = d.offsetHeight / 2;
  const at = (x, y, s) => `translate(${x - w}px,${y - h}px) scale(${s})`;
  d.animate([{ transform: at(x0, y0, 0.6), opacity: 0 }, { transform: at(x0, y0 - 16, 1), opacity: 1, offset: 0.22, easing: 'cubic-bezier(.5,0,.7,.4)' }, { transform: at(x1, y1, 0.45), opacity: 0.25 }], { duration: 430, easing: 'ease-out' }).onfinish = () => {
    d.remove(); to.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.13)' }, { transform: 'scale(1)' }], { duration: 240, easing: 'ease-out' });
  };
}

// ضغطة على أي زر: بينضغط لجوّا، موجة حبر، وتكّة خفيفة. ما بتشتغل لما الإصبع بس عم ينزّل بالصفحة
export function installTouchFx() {
  if (!web || typeof document === 'undefined' || window.__fx) return;
  window.__fx = true;
  mark();
  try { window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', mark); } catch (e) {}
  const css = `
  ${BTN.split(',').join(',')},[data-fx]{transition:transform .22s ${SPRING},box-shadow .18s,background-color .22s,border-color .22s,opacity .2s;-webkit-tap-highlight-color:transparent;user-select:none}
  ${BTN.split(',').map((x) => x + ':active').join(',')}{transform:scale(.965);transition-duration:.08s}
  [role="button"][aria-disabled="true"]:active{transform:none}
  [role="switch"] *{transition:transform .26s ${SPRING},background-color .22s,margin .26s ${SPRING}}
  @media (hover:hover){[role="button"]:hover{filter:brightness(1.03)}}
  input,textarea{transition:border-color .2s,box-shadow .2s}
  *{scrollbar-width:thin}
  [data-ghost],[data-ghost] *{animation:none!important;transition:none!important}
  [data-still] *{animation:none!important;transition:none!important}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
  let wait = null;
  const fire = () => { if (!wait) return; clearTimeout(wait.id); const p = wait.p; wait = null; if (p.el.getAttribute('role') !== 'tab') play('tap'); ink(p); };
  document.addEventListener('pointerdown', (e) => {
    const el = e.target && e.target.closest && e.target.closest(BTN);
    if (!el || el.getAttribute('aria-disabled') === 'true') return;
    const cs = window.getComputedStyle(el);
    press = { el, rect: el.getBoundingClientRect(), bg: cs.backgroundColor, radius: cs.borderRadius, label: labelOf(el), x: e.clientX, y: e.clientY, t: Date.now() };
    if (wait) clearTimeout(wait.id);
    wait = { p: press, id: setTimeout(fire, e.pointerType === 'mouse' ? 0 : 55) };
  }, { passive: true, capture: true });
  document.addEventListener('pointerup', fire, { passive: true, capture: true });
  document.addEventListener('pointercancel', () => { if (wait) { clearTimeout(wait.id); wait = null; } }, { passive: true, capture: true });
}
