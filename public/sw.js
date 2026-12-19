// بيخلي الموقع يفتح حتى لو ما في نت: بنحفظ نسخة من ملفات التطبيق على الجهاز.
const CACHE = 'daftari-v1';
const BASE = new URL(self.registration.scope).pathname; // /daftari/

// بنحفظ الصفحة وكل الملفات اللي مذكورة فيها
async function precache() {
  const c = await caches.open(CACHE);
  try {
    const res = await fetch(BASE, { cache: 'no-store' });
    const html = await res.clone().text();
    await c.put(BASE, res);
    const urls = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => new URL(m[1], self.location.origin + BASE).href)
      .filter((u) => u.startsWith(self.location.origin));
    await Promise.all(urls.map((u) => c.add(u).catch(() => {})));
  } catch (e) {}
}
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(precache()); });

// الصفحة بتبعتلنا أسماء الملفات اللي حمّلتها (خطوط وصور) عشان نحفظها كمان
self.addEventListener('message', (e) => {
  const list = (e.data && e.data.cache) || [];
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(list
    .filter((u) => u.startsWith(self.location.origin) && !u.includes('version.json'))
    .map((u) => c.match(u).then((hit) => hit || c.add(u).catch(() => {}))))));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;            // السيرفر (البيانات) ما بنلمسه
  if (url.pathname.endsWith('version.json')) return;          // فحص النسخة دايماً من النت
  if (req.mode === 'navigate') {
    // الصفحة: من النت أول، ولو ما في نت من النسخة المحفوظة
    e.respondWith(
      fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(BASE, copy));
        return res;
      }).catch(() => caches.match(BASE).then((r) => r || caches.match(req)))
    );
    return;
  }
  // ملفات التطبيق والخطوط والصور: من الجهاز أول، ولو مش موجودة من النت ونحفظها
  e.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }))
  );
});
