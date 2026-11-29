# Vexo

منصة دردشة لحظية للمجتمعات: سيرفرات، قنوات، أدوار وصلاحيات، رسائل خاصة، أصدقاء، بالعربية والإنجليزية.
من تطوير **مجاهد**.

A realtime community chat platform: servers, channels, roles, DMs and friends, in Arabic and English. Built by **Mujahid**.

---

## التشغيل لأول مرة (مطلوب مرة واحدة) · First-time setup

مشروع Firebase هو `vexo-3d60f`. قبل أن يعمل الموقع يجب تفعيل شيئين من Firebase Console:

1. **تسجيل الدخول** · Authentication → Sign-in method:
   - فعّل **Email/Password**.
   - فعّل **Google** (اختياري، لزر «المتابعة عبر Google»).
2. **قواعد الحماية** · Firestore Database → Rules:
   انسخ محتوى الملف [`firestore.rules`](firestore.rules) والصقه هناك ثم اضغط **Publish**.
   بدون هذه القواعد سيرفض Firestore كل الطلبات.

   أو من الطرفية / or from a terminal:

   ```bash
   npm install -g firebase-tools
   firebase login
   firebase deploy --only firestore:rules
   ```

## النشر على الإنترنت · Deploy

```bash
npm install
npm run build
firebase deploy --only hosting
```

سيصبح الموقع على: **https://vexo-3d60f.web.app**
(هذا النطاق مسموح مسبقاً لتسجيل الدخول في المشروع.)

## التطوير محلياً · Local development

```bash
npm install
npm run dev            # يتصل بمشروع Firebase الحقيقي
npm run dev:emu        # يتصل بالمحاكيات المحلية (بيانات تجريبية)
```

لتشغيل المحاكيات / to run the local emulators (needs Java):

```bash
firebase emulators:start --only auth,firestore
```

## ما الموجود · Features

- حسابات بالبريد أو Google، اسم مستخدم فريد، استعادة كلمة المرور
- سيرفرات من قوالب (ألعاب، أصدقاء، دراسة، نادٍ)، فئات وقنوات نصية وقنوات إعلانات
- أدوار بألوان و7 صلاحيات، طرد وحظر، نقل الملكية، روابط دعوة، صفحة استكشاف للسيرفرات العامة
- رسائل لحظية: تنسيق Markdown، إشارات @ و#، ردود، تفاعلات، تثبيت، تعديل وحذف، صور وملفات، مؤشر الكتابة
- تتبّع غير المقروء وعدّاد الإشارات، صفحة الإشارات، إشعارات وصوت
- أصدقاء وطلبات صداقة وحظر، رسائل خاصة ومجموعات حتى 10 أشخاص
- حالة الاتصال (متصل، خامل، عدم الإزعاج، مخفي) وحالة مخصصة
- إعدادات المستخدم والسيرفر، ثلاث سمات، وضع مضغوط، حجم الخط
- واجهة عربية كاملة من اليمين لليسار، والتنقّل السريع Ctrl+K، وتصميم للجوال

## ملاحظات تقنية · Notes

- الصور والملفات تُضغط وتُحفظ داخل Firestore (حتى 700 ك.ب للملف)، لذلك لا يحتاج المشروع
  خطة Blaze ولا Cloud Storage.
- إعدادات Firebase في `src/firebase.ts` ليست سرية؛ الحماية تأتي من `firestore.rules`.
- المكالمات الصوتية والمرئية غير موجودة في هذا الإصدار.
