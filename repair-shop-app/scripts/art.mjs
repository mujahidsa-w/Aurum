// Shared artwork for app icons and splash, drawn as SVG.
export const TEAL = '#0b6e66';
export const AMBER = '#f0a53a';

// Phone outline with a check mark; `scale` keeps it inside adaptive-icon safe zones.
export function glyph(scale = 1) {
  const s = scale;
  const t = (x) => 256 + (x - 256) * s;
  return `<g>
  <rect x="${t(150)}" y="${t(92)}" width="${212 * s}" height="${328 * s}" rx="${36 * s}" fill="none" stroke="#ffffff" stroke-width="${28 * s}"/>
  <rect x="${t(220)}" y="${t(122)}" width="${72 * s}" height="${14 * s}" rx="${7 * s}" fill="#ffffff"/>
  <path d="M${t(300)} ${t(250)}l${-62 * s} ${62 * s}l${-26 * s} ${-26 * s}l${-38 * s} ${38 * s}l${64 * s} ${64 * s}l${100 * s} ${-100 * s}z" fill="${AMBER}"/>
</g>`;
}

export const iconSvg = (rounded = true) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" ${rounded ? 'rx="112"' : ''} fill="${TEAL}"/>${glyph(1)}</svg>`;

export const foregroundSvg = () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${glyph(0.62)}</svg>`;

export const splashSvg = (w, h) => {
  const size = Math.min(w, h) * 0.32;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="${TEAL}"/>
<g transform="translate(${(w - size) / 2} ${(h - size) / 2}) scale(${size / 512})">${glyph(1)}</g></svg>`;
};
