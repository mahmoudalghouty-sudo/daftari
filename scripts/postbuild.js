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
<link rel="manifest" href="${base}/manifest.json">
<link rel="apple-touch-icon" href="${base}/icons/icon-180.png">
<meta name="apple-mobile-web-app-title" content="معلّم">
<link rel="preconnect" href="https://vltjazmhuegrynpgdeip.supabase.co" crossorigin>
${js ? `<link rel="preload" href="${js}" as="script">` : ''}
${fonts.slice(0, 2).map(([n]) => `<link rel="preload" href="${base}/fonts/rp-${n}.woff2" as="font" type="font/woff2" crossorigin>`).join('\n')}
<style id="daftari-fonts">
${fonts.map(([n]) => `@font-face{font-family:'ReadexPro_${n}';src:url(${base}/fonts/rp-${n}.woff2) format('woff2');font-display:swap}`).join('\n')}
#boot{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;background:#1B1B3A repeating-linear-gradient(180deg,rgba(255,255,255,.045) 0 2px,transparent 2px 34px);font-family:'ReadexPro_600SemiBold',system-ui,sans-serif;z-index:2000}
#boot:after{content:"";position:absolute;top:100%;left:0;right:0;height:34px;margin-top:-1px;background:radial-gradient(circle at 25% 0,#F2B134 0 16px,transparent 16.6px) 0 0/68px 34px repeat-x,radial-gradient(circle at 75% 0,#fff 0 16px,transparent 16.6px) 0 0/68px 34px repeat-x;filter:drop-shadow(0 6px 8px rgba(27,27,58,.25))}
#boot .name{font-size:30px;color:#fff;line-height:1.6}
#boot .bar{width:120px;height:4px;border-radius:4px;background:rgba(255,255,255,.16);overflow:hidden}
#boot .bar i{display:block;width:40%;height:100%;background:#F2B134;border-radius:4px;animation:bt 1s ease-in-out infinite}
@keyframes bt{0%{transform:translateX(150%)}100%{transform:translateX(-260%)}}
</style>`;

const boot = `<div id="boot" dir="rtl"><svg width="120" height="120" viewBox="6 3 88 88"><path d="M18 50L14 24a3 3 0 0 1 5 -2.600L34 35L47.500 17a3.200 3.200 0 0 1 5 0L66 35L81 21.400a3 3 0 0 1 5 2.600L82 50Z" fill="#F2B134" /><path d="M16 56h17v14a8.500 8.500 0 0 1 -17 0Z" fill="#FFFFFF" /><path d="M33 56h17v14a8.500 8.500 0 0 1 -17 0Z" fill="#F2B134" /><path d="M50 56h17v14a8.500 8.500 0 0 1 -17 0Z" fill="#FFFFFF" /><path d="M67 56h17v14a8.500 8.500 0 0 1 -17 0Z" fill="#F2B134" /></svg><div class="name">معلّم</div><div class="bar"><i></i></div></div>`;

if (!html.includes('daftari-fonts')) {
  html = html.replace('</head>', head + '\n</head>');
  html = html.replace('<div id="root"></div>', `<div id="root"></div>${boot}`);
}
fs.writeFileSync(file, html);
console.log('postbuild: boot screen + fonts ok');
