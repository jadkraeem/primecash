# المساعد الذكي

Cloudflare Worker (Workers AI). يتحقق من جلسة الموظف والاشتراك والحد اليومي عبر `ai_begin`، ويقرأ الأرقام بصلاحيات الموظف نفسه.
التعليمات من `src/lib/help-content.ts`، نفس ملف صفحة «المساعدة».

النشر بعد تغيير التعليمات أو الكود:

```
cd worker
npx wrangler deploy
```
