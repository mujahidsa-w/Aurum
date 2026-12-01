# Vexo push sender · مُرسِل الإشعارات

خادم صغير مجاني على Cloudflare يرسل الإشعارات إلى الجوالات والمتصفحات، فتصل الرسالة
والجهاز مقفل أو Vexo مغلق. بعد أن يرسل أحدهم رسالة، يطلب تطبيقه من هذا الخادم إشعار
المعنيين بها (الطرف الآخر في الرسائل الخاصة، أو من تمت الإشارة إليه أو الرد عليه في سيرفر).

A small free Cloudflare Worker that sends push notifications through Firebase Cloud
Messaging, so messages arrive while the phone is locked or Vexo is closed.

## الإعداد (مرة واحدة) · Setup (once)

1. **مفتاح الخادم من Firebase** · Firebase Console ← ⚙ Project settings ← **Service accounts**
   ← **Generate new private key**. سينزل ملف JSON. احتفظ به عندك ولا ترفعه إلى GitHub ولا ترسله لأحد.

2. **حساب Cloudflare مجاني** من [dash.cloudflare.com](https://dash.cloudflare.com/sign-up) (لا يحتاج بطاقة).

3. من الطرفية (cmd) داخل مجلد المشروع:

   ```bat
   cd vexo\push
   npx wrangler login
   npx wrangler deploy
   npx wrangler secret put FIREBASE_SERVICE_ACCOUNT < "C:\path\to\vexo-3d60f-firebase-adminsdk.json"
   ```

   يطبع `deploy` عنوان الخادم، مثل `https://vexo-push.your-name.workers.dev`.
   افتحه في المتصفح، يجب أن ترى `{"service":"vexo-push","ready":true}`.

   (بدل الأمر الأخير يمكنك من لوحة Cloudflare: Workers ← vexo-push ← Settings ← Variables and Secrets
   ← Add ← Secret، الاسم `FIREBASE_SERVICE_ACCOUNT` والقيمة محتوى ملف JSON كاملاً.)

4. ضع العنوان في الملف `vexo/.env`:

   ```
   VITE_PUSH_URL=https://vexo-push.your-name.workers.dev
   ```

   ثم انشر القواعد والموقع: `npm run build` و `firebase deploy --only firestore:rules,hosting`.

## ماذا يفعل · What it does

- يتحقق من هوية من يطلب (رمز Firebase) وأن الرسالة رسالته وأُرسلت قبل أقل من دقيقتين.
- يقرأ الرسالة والمستلمين من Firestore، ويتخطى من وضعه «عدم الإزعاج»، والمتصفح المفتوح على Vexo الآن.
- يرسل إلى كل جهاز مسجّل في `pushTokens/{uid}`، ويحذف الأجهزة التي لم تعد تقبل الإشعارات.
- يحترم أوضاع التركيز (من ملف المستخدم) والمساحات المكتومة (`userSettings/{uid}.muted`).
- **إرسال لاحقاً:** مؤقّت كل دقيقة (`[triggers] crons` في `wrangler.toml`) يرسل الرسائل المجدولة
  التي حان وقتها من مجموعة `scheduled`، حتى لو كان تطبيق الكاتب مغلقاً. بعد أي تحديث لهذا الملف
  أعد النشر: `npx -y wrangler deploy`.

Send later: a one-minute cron trigger sends due messages from `scheduled` as their author (after checking they may
still post there), with one commit that also removes the entry, so the author's open app and the Worker never both
send it. Redeploy with `npx -y wrangler deploy` to pick up the trigger.

The free plan covers 100,000 requests a day, far more than a small community needs.

## اختياري: خادم وسيط للمكالمات · Optional: a relay for calls

على بعض شبكات الجوال لا تتصل المكالمات مباشرة. Cloudflare يقدّم خادماً وسيطاً (TURN) مجاناً حتى 1000 غيغا شهرياً:
لوحة Cloudflare ← **Realtime** ← **TURN Server** ← Create، ثم:

```bat
npx wrangler secret put TURN_KEY_ID
npx wrangler secret put TURN_KEY_API_TOKEN
```

The Worker also serves link previews (`/preview`) for cards under links in messages.

Tests: `node push/test.mjs` with the Firebase emulators running.
