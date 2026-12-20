// بعد البناء: شاشة تحميل فورية + خطوط صغيرة محمّلة من أول لحظة
const fs = require('fs');
const path = require('path');
const dist = path.join(__dirname, '..', 'dist');
const file = path.join(dist, 'index.html');
let html = fs.readFileSync(file, 'utf8');
const base = '/daftari';
const fonts = [['400Regular', 400], ['500Medium', 500], ['600SemiBold', 600], ['700Bold', 700]];
const js = (html.match(/src="([^"]+\.js)"/) || [])[1];

const head = `
<link rel="preconnect" href="https://vltjazmhuegrynpgdeip.supabase.co" crossorigin>
${js ? `<link rel="preload" href="${js}" as="script">` : ''}
${fonts.slice(0, 2).map(([n]) => `<link rel="preload" href="${base}/fonts/rp-${n}.woff2" as="font" type="font/woff2" crossorigin>`).join('\n')}
<style id="daftari-fonts">
${fonts.map(([n]) => `@font-face{font-family:'ReadexPro_${n}';src:url(${base}/fonts/rp-${n}.woff2) format('woff2');font-display:swap}`).join('\n')}
#boot{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;background:#F4F6FB;font-family:'ReadexPro_600SemiBold',system-ui,sans-serif}
#boot .logo{width:76px;height:76px;border-radius:24px;background:#1D4ED8;display:flex;align-items:center;justify-content:center;color:#fff;font-size:38px;box-shadow:0 10px 30px rgba(29,78,216,.25)}
#boot .name{font-size:24px;color:#0F172A}
#boot .bar{width:120px;height:4px;border-radius:4px;background:#DCE4F5;overflow:hidden}
#boot .bar i{display:block;width:40%;height:100%;background:#1D4ED8;border-radius:4px;animation:bt 1s ease-in-out infinite}
@keyframes bt{0%{transform:translateX(150%)}100%{transform:translateX(-260%)}}
</style>`;

const boot = `<div id="boot" dir="rtl"><div class="logo">د</div><div class="name">دفتري</div><div class="bar"><i></i></div></div>`;

if (!html.includes('daftari-fonts')) {
  html = html.replace('</head>', head + '\n</head>');
  html = html.replace('<div id="root"></div>', `<div id="root"></div>${boot}`);
}
fs.writeFileSync(file, html);
console.log('postbuild: boot screen + fonts ok');
