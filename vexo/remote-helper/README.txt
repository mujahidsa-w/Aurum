VIBE Remote
===========

Lets someone in your VIBE call control your computer while you share your screen,
only after you press Allow. You can stop it at any time.

1. Install Node.js (LTS) from https://nodejs.org if you don't have it.
2. Open the file for your computer:
     Windows:  "Start VIBE Remote (Windows).bat"
     Mac:      "Start VIBE Remote (Mac).command"  (right-click > Open the first time)
     Linux:    start-linux.sh
   The first time it installs itself (about a minute). Keep the window open.
   On a Mac, allow Terminal in System Settings > Privacy & Security > Accessibility.
3. In VIBE, share your ENTIRE screen (not a window or a tab) in a call.
4. When someone asks to control it, press Allow. Press Stop, stop sharing, or close
   the VIBE Remote window to end it.

Windows "Smart App Control" blocks the Start file?
  It blocks files from the internet that are not signed. Either:
  a) Right-click vibe-remote.zip > Properties > tick "Unblock" > OK, then unzip it
     again and open the Start file; or
  b) Open the "VIBE Remote" folder, type  cmd  in the address bar, press Enter, then run:
       npm install --omit=dev
       node helper.mjs

Use Chrome or Edge on the computer that shares. Chrome may ask to let VIBE reach
"apps on this device": allow it, that is VIBE Remote.
With more than one monitor, share your main monitor.

Safety: VIBE Remote only listens on this computer (127.0.0.1), only accepts the VIBE
website, and does nothing until you allow someone in a call.

---

VIBE Remote (بالعربي)
=====================

بخلي حدا معك بمكالمة VIBE يتحكم بكمبيوترك وانت عامل مشاركة شاشة، بس بعد ما تكبس «اسمح».

١. نزّل Node.js (نسخة LTS) من https://nodejs.org إذا مش موجود.
٢. افتح الملف المناسب: ويندوز "Start VIBE Remote (Windows).bat" ، ماك "Start VIBE Remote (Mac).command".
   أول مرة بيثبت حاله (دقيقة تقريباً). خلي الشباك مفتوح.
   عالماك: اسمح لـ Terminal من System Settings > Privacy & Security > Accessibility.
٣. بـ VIBE شارك الشاشة كاملة (مش نافذة ولا تبويب).
إذا ويندوز (Smart App Control) منع ملف Start:
   أ) كبسة يمين على vibe-remote.zip ← خصائص (Properties) ← علّم «إلغاء الحظر / Unblock» ← موافق، وبعدها فك الضغط من جديد وافتح ملف Start.
   ب) أو افتح مجلد "VIBE Remote"، اكتب cmd بشريط العنوان واكبس Enter، وبعدها اكتب:
        npm install --omit=dev
        node helper.mjs
٤. لما حدا يطلب التحكم اكبس «اسمح». بتقدر توقفه بأي وقت من زر «إيقاف» أو بإيقاف المشاركة أو بسكر الشباك.
