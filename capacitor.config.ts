import type { CapacitorConfig } from '@capacitor/cli';

// تطبيق أندرويد «برايم كاش» الشامل: المالك والكاشير والمطبخ والعمال في تطبيق واحد.
// غلاف أصلي يفتح البرنامج المنشور نفسه (فيتحدّث تلقائياً مع كل نشر)،
// والإشعارات عبر خدمة Google (FCM) فتصل فوراً حتى والتطبيق مغلق.
const config: CapacitorConfig = {
  appId: 'com.primeview.primecash',
  appName: 'برايم كاش',
  webDir: 'dist',
  server: {
    url: 'https://jadkraeem.github.io/primecash/',
    androidScheme: 'https',
  },
  android: {
    backgroundColor: '#f6efe3',
  },
};

export default config;
