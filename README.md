# الخطة الأسبوعية — مدرسة الأمير مشعل بن سعود الثانوية

## الملفات
- `index.html` — الموقع كاملاً (صفحة الدخول، صفحة المعلم، لوحة المسؤول) ومعه جداول الفصول والمعلمين.
- `netlify/functions/api.mjs` — الخادم: يحفظ الخطط في Netlify Blobs (تخزين مجاني داخل Netlify).
- `netlify/functions/data.json` — نفس الجداول، يستخدمها الخادم للتحقق.
- `package.json` و `netlify.toml` — إعدادات Netlify.

## طريقة الرفع (عن طريق GitHub)
1. أنشئ مستودعاً جديداً في GitHub وارفع فيه كل الملفات والمجلدات كما هي.
2. في Netlify: Add new site ← Import an existing project ← GitHub ← اختر المستودع.
3. اترك الإعدادات كما هي واضغط Deploy.

ملاحظة: رفع المجلد بالسحب والإفلات (Netlify Drop) لا يشغّل الخادم، فلا يُحفظ شيء. استخدم GitHub أو Netlify CLI.

## دخول المسؤول
- الافتراضي: اسم المستخدم `admin` وكلمة المرور `Mishal1448`.
- غيّرها من داخل الموقع: الإعدادات ← تغيير بيانات دخول المسؤول.
- أو من Netlify قبل أول دخول: Site configuration ← Environment variables وأضف `ADMIN_USER` و `ADMIN_PASS`.

## تعديل الجداول
الجداول موجودة في `index.html` (داخل وسم DATA) وفي `netlify/functions/data.json`. أي تعديل يكون في الاثنين.
