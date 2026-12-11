# Aurum (Unreal Engine) — دليل التشغيل والمخطط

## 1) أي نسخة تحمّل
- **Unreal Engine 4.27** من Epic Games Launcher (Library ← + ← 4.27.2).
- المشروع محفوظ أصلاً بنسخة 4.24، و4.27 بتفتحه وبتحوّله لحالها. لا تفتحه بـ UE5 هلأ (بعدين بنعمل نقل مدروس).
- كمان ثبّت **Git LFS** و **GitHub Desktop** (الملفات الكبيرة مخزّنة بـ LFS، حجمها ~3.6GB).

## 2) تحميل الملفات
1. GitHub Desktop ← File ← Clone repository ← `mujahidsa-w/Aurum`.
2. بدّل للفرع `claude/kind-thompson-8px446` (Current branch).
3. استنى ليخلص تحميل LFS (الخريطة `Level_Battle.umap` لحالها ~900MB).
   - إذا ملف `.umap` حجمه 1KB، يعني LFS ما نزّل: افتح Repository ← Open in Command Prompt واكتب `git lfs pull`.
   - لا تستعمل "Download ZIP" من GitHub، ما بيجيب ملفات LFS.

## 3) فتح المشروع
1. دبل كليك على `PUBG_BP_Project/Aurum.uproject`.
2. إذا سأل عن النسخة اختار 4.27، وإذا سأل "Convert in-place" اختار نعم (خليه بنسخة احتياطية).
3. أول فتح بياخد وقت (Compiling Shaders). المحرر بيفتح على `Level_Test` (خفيفة).
4. للعب: افتح `Content/Maps/Level_Battle` واضغط Play.

## 4) شو أنا جهّزت
المشروع كان **ناقصه ملف المشروع والإعدادات** (كان في بس مجلد Content). رجّعتهم:
- `Aurum.uproject` — ملف المشروع (UE 4.27، إضافة PhysXVehicles).
- `Config/DefaultEngine.ini` — الخريطة الافتراضية، GameMode = `MyGameMode`، GameInstance = `MyGameInstance`.
- `Config/DefaultGame.ini` — اسم اللعبة وإعدادات التصدير.
- `Config/DefaultInput.ini` — الأزرار. استخرجت أسماءها من الـ Blueprints، والمفاتيح أنا اخترتها:

| الأمر | الزر | الأمر | الزر |
|---|---|---|---|
| تحرك | W A S D | Fire | زر الماوس اليسار |
| Aiming | زر الماوس اليمين | Jump | Space |
| Crouch | C | Prone | Z |
| Reload | R | Interaction (التقاط) | F |
| ShowInventory | Tab | Walk | Left Ctrl |
| LeftShift (ركض) | Left Shift | Alt (نظر حر) | Left Alt |
| DiscardWeapon | G | TakeBackGun | X |
| ShootMode | B | سلاح 1 / 2 | 1 / 2 |

غيّرهم من Edit ← Project Settings ← Input. (K و L و 3 مربوطين مباشرة بالـ Blueprint.)

## 5) إذا صار مشكلة
- **أخطاء Blueprint عند الفتح**: Window ← Developer Tools ← Message Log، وابعتلي الصورة.
- **الشخصية ما بتتحرك/ما بترمي**: تأكد من Project Settings ← Maps & Modes إنه Default GameMode = `MyGameMode`.
- **بطء**: Settings ← Engine Scalability ← Medium.
- **ملفات Missing**: يعني LFS ما نزّل كل شي ← `git lfs pull`.

## 6) المخطط الكامل
**المرحلة 1 — يشتغل (هلأ):** فتح بـ 4.27، تصليح أي Blueprint مكسور، Package لويندوز (File ← Package Project ← Windows 64-bit).
**المرحلة 2 — هوية Aurum:** تغيير اسم المجلد والأسماء والشعارات والواجهات من أي اسم لعبة ثانية لهوية Aurum خاصة (أهم شي قانونياً قبل النشر)، قائمة رئيسية، إعدادات (صوت/حساسية/جرافيك).
**المرحلة 3 — اللعب:** دائرة الأمان (SafeZone) + الطيارة والمظلة، Loot متوازن من DataTables، صحة/Boost، أسلحة وملحقات، ضرر حسب الجسم.
**المرحلة 4 — بوتات:** AI بسيط (Behavior Tree) عشان تجرّب لعبة كاملة لحالك.
**المرحلة 5 — أونلاين:** Dedicated Server + Replication (أكبر شغلة؛ الـ Blueprints الحالية غالباً لاعب واحد).
**المرحلة 6 — النشر:** تحسين الأداء (LODs، HLOD للخريطة)، Package Shipping، صفحة Steam/itch.io.
**بعدين — UE5:** نقل لـ UE5 بعد ما يثبت كل شي على 4.27.
