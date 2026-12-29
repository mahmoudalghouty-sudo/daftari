// المسرح: الشاشة الجديدة بتنفتح من الكرت اللي انكبس وبتكبر لحد ما تملّي الشاشة،
// ولما ترجع بتنطوي لنفس الكرت، والصفحة اللي تحت بترجع لنفس المكان اللي كنت واقف فيه.
// كل شي على الويب بس وبحركات المتصفح نفسه، فما بيأخّر الشغل: الشاشة الجديدة شغّالة من أول لحظة.
import React from 'react';
import { View } from 'react-native';
import { lastPress, labelOf, motionOn, play, BTN } from './fx';

export const StageCtx = React.createContext(false);
const OPEN = 500; const FOLD = 400; const GROW = 'cubic-bezier(.45,.04,.16,1)'; // بتبلش على مهلها عشان العين تلحق الشكل وهو بيكبر
const EASE = 'cubic-bezier(.22,.9,.24,1)';
const BACK = /^(ارجع|سكّر|رجوع|إلغي|رجوع للرئيسية)$/;
const MAX_NODES = 2600; // صفحة كبيرة كتير: منستغني عن الصورة اللي تحت
let slow = 0; // تلفون ضعيف؟ بعد 3 حركات مقطّعة منخفف

const scroller = (el) => {
  const q = [el]; let n = 0;
  while (q.length && n++ < 60) { const x = q.shift(); const o = window.getComputedStyle(x).overflowY; if (o === 'auto' || o === 'scroll') return x; q.push(...x.children); }
  return null;
};
const place = (d, css) => { d.setAttribute('aria-hidden', 'true'); d.setAttribute('data-ghost', ''); d.inert = true; d.style.cssText += `;position:absolute;pointer-events:none;${css}`; return d; };
const inset = (r, b, rad) => `inset(${Math.max(0, r.top - b.top)}px ${Math.max(0, b.right - r.right)}px ${Math.max(0, b.bottom - r.bottom)}px ${Math.max(0, r.left - b.left)}px round ${rad})`;
// لون الكرت: بيملّي الشاشة مع الفتحة وبعدين بيدوب بالصفحة الجديدة
const chipOf = (el) => [el, ...el.querySelectorAll('*')].find((x) => { const w = x.offsetWidth; return w >= 30 && w <= 64 && Math.abs(w - x.offsetHeight) < 4 && x.querySelector('svg'); });
const solid = (c) => c && c !== 'transparent' && !/, ?0\)$/.test(c);
// الألوان القوية (ذهبي، كحلي) بتنخفّف قبل ما تملّي الشاشة، عشان ما تبهر العين
const soft = (c) => { const m = /(\d+), ?(\d+), ?(\d+)/.exec(c || ''); if (!m) return c; const v = m.slice(1).map(Number); if (Math.min(...v) > 215) return c; return `rgb(${v.map((x, i) => Math.round(x * 0.34 + [246, 246, 251][i] * 0.66)).join(',')})`; };
const tintOf = (el) => { const c = chipOf(el); const a = c && window.getComputedStyle(c).backgroundColor; if (solid(a)) return a; const b = window.getComputedStyle(el).backgroundColor; return solid(b) ? b : '#ffffff'; };
const textBox = (h) => { const g = document.createRange(); g.selectNodeContents(h); return g.getBoundingClientRect(); };
const FULL = 'inset(0px 0px 0px 0px round 0px)';

export class Stage extends React.Component {
  outer = React.createRef();
  clip = React.createRef();
  origins = []; // { from, rect, label, radius, top }
  tops = {};
  busy = [];

  getSnapshotBeforeUpdate(prev) {
    if (prev.k === this.props.k || !motionOn()) return null;
    const box = this.clip.current; if (!box) return null;
    this.stop();
    const sc = scroller(box); const top = sc ? sc.scrollTop : 0;
    let p = lastPress();
    if (p && (Date.now() - p.t > 6000 || !p.el.isConnected || !box.contains(p.el))) p = null;
    const last = this.origins[this.origins.length - 1];
    const deeper = (this.props.depth || 0) >= (prev.depth || 0);
    let kind = 'fade';
    if (last && last.from === this.props.k) kind = 'fold';
    else if (p && !BACK.test(p.label) && deeper) kind = 'open';
    else if (!p && prev.tab !== this.props.tab) kind = 'slide';
    else if ((this.props.depth || 0) < (prev.depth || 0) || (p && BACK.test(p.label))) kind = 'back';
    else if (prev.tab !== this.props.tab) kind = 'slide';
    let ghost = null; const bill = box.querySelector('[data-testid="bill-total"]'); const sum = bill && bill.getBoundingClientRect();
    if (kind !== 'slide' && kind !== 'fade' && slow < 3 && box.getElementsByTagName('*').length < MAX_NODES) ghost = box.cloneNode(true);
    // لازم قبل ما تنشال الشاشة القديمة: لون الكرت وأيقونته ومكانها
    const chip = kind === 'open' ? chipOf(p.el) : null;
    const card = kind === 'open' ? { tint: soft(tintOf(p.el)), icon: chip && chip.cloneNode(true), at: chip && chip.getBoundingClientRect() } : null;
    return { kind, p, top, ghost, prev, sum, card };
  }

  componentDidUpdate(prev, _s, snap) {
    if (!snap) return;
    const out = this.outer.current; const box = this.clip.current; if (!out || !box) return;
    const { kind, p, top, ghost, sum, card } = snap; const b = out.getBoundingClientRect();
    if (kind === 'open') this.origins.push({ from: prev.k, rect: p.rect, label: p.label, radius: p.radius, top });
    const o = kind === 'fold' ? this.origins.pop() : null;
    if (kind === 'slide' || (kind === 'back' && !this.props.depth)) this.origins = [];

    if (o && o.top) this.keepScroll(box, o.top);
    if (ghost) {
      place(ghost, `left:0;top:0;right:0;bottom:0;z-index:${kind === 'open' ? 0 : 3}`);
      out.appendChild(ghost); const g = scroller(ghost); if (g && top) g.scrollTop = top;
      if (kind === 'open') { box.style.position = 'relative'; box.style.zIndex = '2'; }
    }
    const done = [() => { box.style.position = ''; box.style.zIndex = ''; if (ghost) ghost.remove(); }];
    const go = (el, frames, opt) => { const a = el.animate(frames, opt); this.busy.push(() => a.cancel()); return a; };
    let main;

    if (kind === 'open') {
      play('open'); document.querySelectorAll('[data-ink]').forEach((x) => x.remove());
      const shade = place(document.createElement('div'), 'left:0;top:0;right:0;bottom:0;background:#0F172A;z-index:1'); out.appendChild(shade);
      const skin = place(p.el.cloneNode(true), `left:${p.rect.left - b.left}px;top:${p.rect.top - b.top}px;width:${p.rect.width}px;height:${p.rect.height}px;margin:0;z-index:3;box-sizing:border-box;max-width:none`); out.appendChild(skin);
      const veil = place(document.createElement('div'), `left:0;top:0;right:0;bottom:0;z-index:2;background:${card.tint}`); out.appendChild(veil);
      go(veil, [{ clipPath: inset(p.rect, b, p.radius) }, { clipPath: FULL }], { duration: OPEN, easing: GROW, fill: 'forwards' });
      go(veil, [{ opacity: 1 }, { opacity: 1, offset: 0.38 }, { opacity: 0 }], { duration: OPEN, easing: 'ease-in-out', fill: 'forwards' });
      done.push(() => { shade.remove(); skin.remove(); veil.remove(); });
      this.carry(card, box, b, out);
      const pay = sum && box.querySelector('[data-testid="pay-total"]');
      if (pay) { const q = pay.getBoundingClientRect(); this.free(pay.animate([{ transform: `translate(${sum.left + sum.width / 2 - q.left - q.width / 2}px,${sum.top + sum.height / 2 - q.top - q.height / 2}px) scale(${Math.min(1.3, sum.height / q.height)})` }, { transform: 'none' }], { duration: 560, easing: 'cubic-bezier(.3,1.2,.4,1)' })); }
      main = go(box, [{ clipPath: inset(p.rect, b, p.radius) }, { clipPath: FULL }], { duration: OPEN, easing: GROW });
      go(shade, [{ opacity: 0 }, { opacity: 0.22 }], { duration: OPEN, easing: 'ease-out', fill: 'forwards' });
      if (ghost) go(ghost, [{ transform: 'scale(1)' }, { transform: 'scale(.95)' }], { duration: OPEN, easing: GROW, fill: 'forwards' });
      go(skin, [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1.08)' }], { duration: 170, easing: 'ease-out', fill: 'forwards' });
      this.rise(box, 210);
    } else if (kind === 'fold' || kind === 'back') {
      play('close');
      if (ghost) {
        let to = null; let rad = '22px';
        if (o) {
          const same = [...box.querySelectorAll(BTN)].find((x) => labelOf(x) === o.label);
          to = same ? same.getBoundingClientRect() : o.rect; rad = o.radius;
          if (to.bottom < b.top + 8 || to.top > b.bottom - 8) to = null;
        }
        main = go(ghost, to ? [{ clipPath: FULL, opacity: 1 }, { clipPath: inset(to, b, rad), opacity: 1, offset: 0.8 }, { clipPath: inset(to, b, rad), opacity: 0 }] : [{ transform: 'none' }, { transform: 'translateX(-102%)' }], { duration: FOLD, easing: 'cubic-bezier(.42,.02,.2,1)', fill: 'forwards' });
        go(box, [{ transform: 'scale(.95)', filter: 'brightness(.88)' }, { transform: 'scale(1)', filter: 'brightness(1)' }], { duration: FOLD, easing: EASE });
      } else main = go(box, [{ opacity: 0.2 }, { opacity: 1 }], { duration: 180 });
    } else if (kind === 'slide') {
      const d = (this.props.tab || 0) > (prev.tab || 0) ? -1 : 1; // عربي: التبويب اللي بعده على الشمال
      main = go(box, [{ transform: `translateX(${d * 36}px)`, opacity: 0.3 }, { transform: 'none', opacity: 1 }], { duration: 240, easing: EASE });
    } else {
      main = go(box, [{ opacity: 0 }, { opacity: 1 }], { duration: 200 }); this.rise(box, 0);
    }
    let over = false;
    this.finish = () => { if (over) return; over = true; this.busy.forEach((f) => { try { f(); } catch (e) {} }); this.busy = []; done.forEach((f) => f()); this.finish = null; };
    main.onfinish = this.finish; setTimeout(this.finish, 900);
    this.watch(kind);
  }
  componentWillUnmount() { this.stop(); }
  stop() { if (this.finish) this.finish(); if (this.guest) { this.guest(); this.guest = null; } }

  free(a) { this.busy.push(() => {}); return a; } // حركة بتكمّل لحالها حتى لو خلصت الفتحة
  // أيقونة الكرت بتمشي من مكانها لجنب عنوان الشاشة الجديدة
  carry(card, box, b, out) {
    const h = box.querySelector('[role="heading"],h1,h2'); if (!card.icon || !h) return;
    const from = card.at; const t = textBox(h); if (!from.width || !t.width || t.left - from.width < b.left + 4) return;
    const k = Math.min(1, 34 / from.width); const w = from.width * k;
    const d = place(card.icon, `left:${from.left - b.left}px;top:${from.top - b.top}px;width:${from.width}px;height:${from.height}px;margin:0;z-index:4;transform-origin:0 0;box-sizing:border-box`); out.appendChild(d);
    const x = t.left - w - 10 - from.left; const y = t.top + (t.height - w) / 2 - from.top;
    const a = d.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${x}px,${y}px) scale(${k})`, opacity: 1, offset: 0.55, easing: 'linear' }, { transform: `translate(${x}px,${y}px) scale(${k})`, opacity: 1, offset: 0.82, easing: 'ease-in' }, { transform: `translate(${x + w * 0.2}px,${y + w * 0.2}px) scale(${k * 0.6})`, opacity: 0 }], { duration: 1050, easing: 'cubic-bezier(.45,.05,.2,1)' });
    a.onfinish = a.oncancel = () => d.remove(); setTimeout(() => d.remove(), 1500);
    this.guest = () => d.remove();
  }
  // قطع الصفحة بتطلع ورا بعض، وسطور القوائم معها
  rise(box, wait) {
    let x = scroller(box) || box; let n = 0;
    while (x && x.children.length === 1 && n++ < 8) x = x.children[0];
    if (!x) return;
    const list = [...x.children].find((c) => c.children.length >= 3 && [...c.children].filter((q) => q.matches(BTN)).length >= 3);
    if (list) [...list.children].slice(0, 9).forEach((c, i) => { c.animate([{ opacity: 0, transform: 'translateX(22px)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: wait + 110 + i * 34, easing: EASE, fill: 'backwards' }); });
    [...x.children].slice(0, 9).forEach((c, i) => { c.animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 260, delay: wait + i * 26, easing: EASE, fill: 'backwards' }); });
  }
  // المحتوى ممكن يوصل بعد لحظة، فمنضل نرجّعه لمكانه لحد ما يوسع أو يلمس المستخدم الشاشة
  keepScroll(box, top) {
    const end = Date.now() + 1500; let live = true; const off = () => { live = false; };
    ['pointerdown', 'wheel'].forEach((e) => window.addEventListener(e, off, { once: true, passive: true }));
    const step = () => { if (!live) return; const s = scroller(box); if (s) { s.scrollTop = top; if (Math.abs(s.scrollTop - top) < 2) return; } if (Date.now() < end) requestAnimationFrame(step); };
    step();
  }
  watch(kind) {
    if (kind === 'slide') return;
    let n = 0; const t0 = performance.now();
    const step = () => { n++; if (performance.now() - t0 < 300) requestAnimationFrame(step); else if (document.visibilityState === 'visible') slow = n < 8 ? slow + 1 : Math.max(0, slow - 1); };
    requestAnimationFrame(step);
  }
  render() {
    return (
      <StageCtx.Provider value>
        <View ref={this.outer} style={{ flex: 1, overflow: 'hidden' }}>
          <View ref={this.clip} style={{ flex: 1 }}>{this.props.children}</View>
        </View>
      </StageCtx.Provider>
    );
  }
}
