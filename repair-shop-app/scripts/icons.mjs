// Renders PNG icons for the installable web app into public/icons.
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';
import { iconSvg } from './art.mjs';

mkdirSync('public/icons', { recursive: true });
for (const size of [192, 512]) {
  await sharp(Buffer.from(iconSvg(false))).resize(size, size).png().toFile(`public/icons/icon-${size}.png`);
}
await sharp(Buffer.from(iconSvg(false))).resize(180, 180).png().toFile('public/icons/apple-touch-icon.png');
console.log('icons written to public/icons');
