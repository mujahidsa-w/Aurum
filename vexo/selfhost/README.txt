VIBE server: host the VIBE website on your own computer and your own domain
==========================================================================

What it does
  Your computer serves the VIBE website. Cloudflare Tunnel carries it to your domain
  (for example https://vibe.example.com), so you do not open any ports on your router
  and your home IP address stays hidden. The site updates itself: every 10 minutes it
  checks for a newer VIBE build and switches to it.
  Accounts, messages and calls still run on VIBE's online services (Firebase), the same
  as on https://vexo-3d60f.web.app, so both addresses show the same app and the same people.

You need
  - A domain you own (for example example.com), added to a free Cloudflare account
    (cloudflare.com > Add a site, then change the domain's nameservers to Cloudflare's
    at the place you bought it).
  - This computer on and connected to the internet whenever you want the site online.

Windows
  1. Unzip this folder somewhere it can stay (for example Documents\VIBE Server).
     Right-click the zip > Properties > Unblock first, if Windows offers it.
  2. Double-click "Setup VIBE Server (Windows).bat".
     It installs Node.js and Cloudflare Tunnel if needed, asks for the address
     (for example vibe.example.com), opens Cloudflare for you to sign in and pick your
     domain, then starts the server. From then on it starts by itself when you sign in.
  3. So people can sign in on the new address: Firebase console > Authentication >
     Settings > Authorized domains > Add domain > your address.
  Stop it: "Stop VIBE Server (Windows).bat". Logs: the logs folder.

macOS / Linux
  Install Node.js and cloudflared, then:
    cloudflared tunnel login
    cloudflared tunnel create vibe
    cloudflared tunnel route dns vibe vibe.example.com
  Make config.yml in this folder:
    tunnel: <the tunnel id>
    credentials-file: /home/you/.cloudflared/<the tunnel id>.json
    ingress:
      - hostname: vibe.example.com
        service: http://127.0.0.1:8090
      - service: http_status:404
  Then run ./start-mac-linux.sh

------------------------------------------------------------------
سيرفر VIBE: خلّي موقع VIBE يشتغل من جهازك وعلى الدومين تبعك

شو بيعمل
  جهازك بيصير الهوست لموقع VIBE، و Cloudflare Tunnel بيوصله للدومين تبعك
  (مثلاً https://vibe.example.com)، بدون ما تفتح أي بورت بالراوتر وبدون ما يبين عنوان IP تبع بيتك.
  الموقع بيحدّث حاله: كل 10 دقايق بيشوف إذا في نسخة أجدد وبينقل عليها.
  الحسابات والرسائل والمكالمات بتضل على خدمات VIBE أونلاين (Firebase)، يعني نفس الناس
  ونفس التطبيق على العنوانين.

بدك
  - دومين إلك (مثلاً example.com) مضاف على حساب Cloudflare مجاني
    (cloudflare.com > Add a site، وبعدين بتغيّر الـ nameservers للدومين لتبع Cloudflare من المكان اللي اشتريته منه).
  - الجهاز يكون شغّال وعلى الإنترنت طول ما بدك الموقع يشتغل.

ويندوز
  1. فك الضغط عن المجلد بمكان رح يضل فيه (مثلاً Documents\VIBE Server).
     إذا ويندوز عرض، كبسة يمين على الملف المضغوط > Properties > Unblock قبل.
  2. دبل كليك على "Setup VIBE Server (Windows).bat".
     بيثبّت Node.js و Cloudflare Tunnel إذا مش موجودين، بيسألك عن العنوان (مثلاً vibe.example.com)،
     بيفتحلك Cloudflare تسجّل دخول وتختار الدومين، وبعدين بيشغّل السيرفر. ومن بعدها بيشتغل لحاله كل ما تفوت على الويندوز.
  3. عشان الناس تقدر تسجّل دخول على العنوان الجديد: Firebase console > Authentication >
     Settings > Authorized domains > Add domain > العنوان تبعك.
  توقيفه: "Stop VIBE Server (Windows).bat". السجلات: مجلد logs.
