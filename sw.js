// برايم كاش — عامل الخدمة: الشبكة أولاً دائماً، والنسخة المحفوظة فقط عند انقطاع الإنترنت.
// لا يحفظ أي طلب إلى القاعدة (البيانات دائماً من الخادم).
// ذاكرة المتصفح مشتركة بين كل مواقع النطاق: لا نحذف إلا نسخنا (برايم تيم على ‎/primeteam/ له نسخه الخاصة)
const PREFIX = self.location.pathname.startsWith('/primeteam/') ? 'primeteam-' : 'primecash-';
const CACHE = `${PREFIX}v1`;
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE)); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// ---------- إشعارات الجوال (push-send) ----------
// نفس الملف يخدم تطبيقين: برايم كاش (‎/primecash/) وتطبيق الموظفين (‎/primecash/staff/)، ولكل منهما اشتراك إشعارات خاص
const BASE = new URL('./', self.registration.scope);          // صفحات التطبيق (للفتح عند الضغط على الإشعار)
const ROOT = new URL('./', self.location);                     // الملفات الثابتة (الأيقونات) في ‎/primecash/
const STAFF = BASE.pathname.endsWith('/staff/') || BASE.pathname.startsWith('/primeteam/');
self.addEventListener('push', (e) => {
  let m = {};
  try { m = e.data.json(); } catch { /* رسالة غير مفهومة: نعرض تنبيهاً عاماً */ }
  e.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window' });
    const seen = open.some((c) => c.visibilityState === 'visible' && c.focused);   // البرنامج أمامه وفيه صوته: إشعار صامت
    await self.registration.showNotification(m.title || (STAFF ? 'برايم تيم' : 'برايم كاش'), {
      body: m.body || '', tag: m.tag || 'pc', renotify: !seen, silent: seen, lang: 'ar', dir: 'rtl',
      icon: new URL(STAFF ? 'icons/staff-192.png' : 'icons/icon-192.png', ROOT).href, badge: new URL('icons/badge.png', ROOT).href,
      vibrate: seen ? undefined : [200, 100, 200], data: { path: m.path || '', cafe: m.cafe || '' },
    });
  })());
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const { path, cafe } = e.notification.data || {};
  e.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).filter((c) => c.url.startsWith(BASE.href));
    // نافذة مفتوحة: ننبّهها لتفتح الشاشة دون إعادة تحميل (قد يكون فيها طلب لم يُرسل)
    if (open.length) { const c = open.find((x) => x.focused) || open[0]; await c.focus().catch(() => {}); c.postMessage({ type: 'pc-open', path, cafe }); return; }
    const to = new URL(path || '', BASE);
    if (cafe) to.searchParams.set('b', cafe);
    await self.clients.openWindow(to.href);
  })());
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(new URL(self.registration.scope).pathname)) return;
  // ملفات البناء لا تتغير أبداً (اسمها يحمل بصمتها): المحفوظة أولاً، فتبقى الصفحة المفتوحة تعمل بعد نشر نسخة جديدة
  if (url.pathname.includes('/assets/')) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    })));
    return;
  }
  e.respondWith(
    fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then((r) => r || (req.mode === 'navigate' ? caches.match(new URL('./', self.registration.scope).href) : undefined)).then((r) => r || Response.error())),
  );
});
