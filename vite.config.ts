import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// برايم كاش يُنشر على GitHub Pages تحت /primecash/
// 404.html نسخة من index.html: أي رابط داخلي (مثل /primecash/reports) يفتح التطبيق نفسه
export default defineConfig({
  base: '/primecash/',
  plugins: [
    react(),
    {
      name: 'spa-404',
      closeBundle() {
        copyFileSync(resolve('dist/index.html'), resolve('dist/404.html'))
        // تطبيق الموظفين: صفحة رئيسية حقيقية على ‎/primecash/staff/ بملفه التعريفي وأيقونته (ليُثبَّت تطبيقاً مستقلاً)
        const html = readFileSync(resolve('dist/index.html'), 'utf8')
          .replace('/primecash/manifest.webmanifest', '/primecash/staff/manifest.webmanifest')
          .replace('/primecash/icons/apple-touch-icon.png', '/primecash/icons/staff-apple-touch-icon.png')
          .replace(/<title>[^<]*<\/title>/, '<title>برايم تيم — فريق العمل</title>')
        mkdirSync(resolve('dist/staff'), { recursive: true })
        writeFileSync(resolve('dist/staff/index.html'), html)
      },
    },
  ],
  build: {
    target: 'es2022',
    sourcemap: false,
    // المكتبات في ملفات مستقلة: تبقى محفوظة في المتصفح عند تحديث كودنا
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler|react-router)[\\/]/ },
            { name: 'supabase', test: /node_modules[\\/]@supabase[\\/]/ },
            { name: 'icons', test: /node_modules[\\/]lucide-react[\\/]/ },
          ],
        },
      },
    },
  },
})
