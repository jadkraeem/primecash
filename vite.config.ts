import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// برايم كاش يُنشر على GitHub Pages تحت /primecash/
// و«برايم تيم» (تطبيق العمال) هو الكود نفسه مبنياً بـ VITE_TEAM=1 تحت /primeteam/ في مستودعه الخاص
const TEAM = process.env.VITE_TEAM === '1'
// 404.html نسخة من index.html: أي رابط داخلي (مثل /primecash/reports) يفتح التطبيق نفسه
export default defineConfig({
  base: TEAM ? '/primeteam/' : '/primecash/',
  plugins: [
    react(),
    {
      name: 'spa-404',
      closeBundle() {
        if (TEAM) {
          // برايم تيم: ملفه التعريفي هو ملف تطبيق العمال بمسارات ‎/primeteam/، واسمه وأيقونته في الصفحة
          const m = JSON.parse(readFileSync(resolve('public/staff/manifest.webmanifest'), 'utf8'))
          m.id = '/primeteam/'
          m.icons = m.icons.map((i: { src: string }) => ({ ...i, src: i.src.replace('../', './') }))
          writeFileSync(resolve('dist/manifest.webmanifest'), JSON.stringify(m, null, 2))
          rmSync(resolve('dist/staff'), { recursive: true, force: true })
          const page = readFileSync(resolve('dist/index.html'), 'utf8')
            .replace('/primeteam/icons/apple-touch-icon.png', '/primeteam/icons/staff-apple-touch-icon.png')
            .replace(/<title>[^<]*<\/title>/, '<title>برايم تيم — فريق العمل</title>')
          writeFileSync(resolve('dist/index.html'), page)
          copyFileSync(resolve('dist/index.html'), resolve('dist/404.html'))
          return
        }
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
