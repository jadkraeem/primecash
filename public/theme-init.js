// برايم كاش: اختيار الوضع (ليلي/نهاري) قبل رسم الصفحة لتجنّب الوميض.
// نفس المفتاح في تطبيق PrimeView: الاختيار يتبع المستخدم بين التطبيقين.
(function () {
  var t = null;
  try { t = localStorage.getItem('pv-theme'); } catch (e) { /* تجاهل */ }
  if (t !== 'light' && t !== 'dark') t = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', t);
  var m = document.querySelector('meta[name="theme-color"]');
  if (m) m.setAttribute('content', t === 'dark' ? '#0c1719' : '#f6efe3');
})();
