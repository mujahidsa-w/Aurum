// Adjusts the Capacitor-generated Android project: native print plugin,
// camera permission, launcher icons and splash in the app's colors.
import { readFileSync, writeFileSync, existsSync, readdirSync, mkdirSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { iconSvg, foregroundSvg, splashSvg, TEAL } from './art.mjs';

const appId = JSON.parse(readFileSync('capacitor.config.json', 'utf8')).appId;
const pkgDir = join('android/app/src/main/java', ...appId.split('.'));
const res = 'android/app/src/main/res';

// 1. Print plugin + register it in MainActivity.
mkdirSync(pkgDir, { recursive: true });
writeFileSync(join(pkgDir, 'PrintPlugin.java'), readFileSync('native/PrintPlugin.java', 'utf8').replace(/^package .*;/m, `package ${appId};`));
writeFileSync(
  join(pkgDir, 'MainActivity.java'),
  `package ${appId};

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PrintPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
`
);

// 2. Camera permission for barcode scanning.
const manifestPath = 'android/app/src/main/AndroidManifest.xml';
let manifest = readFileSync(manifestPath, 'utf8');
if (!manifest.includes('android.permission.CAMERA')) {
  manifest = manifest.replace(
    '</manifest>',
    '    <uses-permission android:name="android.permission.CAMERA" />\n    <uses-feature android:name="android.hardware.camera" android:required="false" />\n</manifest>'
  );
  writeFileSync(manifestPath, manifest);
}

// 3. Launcher icons.
const legacy = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
for (const [d, size] of Object.entries(legacy)) {
  const dir = join(res, `mipmap-${d}`);
  mkdirSync(dir, { recursive: true });
  await sharp(Buffer.from(iconSvg(true))).resize(size, size).png().toFile(join(dir, 'ic_launcher.png'));
  const round = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><clipPath id="c"><circle cx="256" cy="256" r="256"/></clipPath><g clip-path="url(#c)">${iconSvg(false).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</g></svg>`;
  await sharp(Buffer.from(round)).resize(size, size).png().toFile(join(dir, 'ic_launcher_round.png'));
  const fg = Math.round((size * 108) / 48);
  await sharp(Buffer.from(foregroundSvg())).resize(fg, fg).png().toFile(join(dir, 'ic_launcher_foreground.png'));
}
const bgPath = join(res, 'values/ic_launcher_background.xml');
if (existsSync(bgPath)) {
  writeFileSync(bgPath, readFileSync(bgPath, 'utf8').replace(/#[0-9A-Fa-f]{6,8}/, TEAL));
}

// 4. Splash images: redraw every existing splash.png at its own size.
for (const dir of readdirSync(res)) {
  const p = join(res, dir, 'splash.png');
  if (!existsSync(p)) continue;
  const { width, height } = await sharp(p).metadata();
  const tmp = p + '.new.png';
  await sharp(Buffer.from(splashSvg(width, height))).png().toFile(tmp);
  copyFileSync(tmp, p);
  (await import('node:fs')).unlinkSync(tmp);
}

console.log('android project patched for', appId);
