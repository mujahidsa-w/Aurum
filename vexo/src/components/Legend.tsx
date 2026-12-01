// Legendary effects from the shop: real filmed footage playing in the profile banner, and a
// glowing ring in its colours around the picture. Every clip is free-licensed footage cut into
// a short seamless loop; who filmed it and its licence show on the shop card (LEGEND_CREDITS)
// and in public/fx/CREDITS.md.
import { useEffect, useRef } from 'react';

export type Legend = 'storm' | 'wolf' | 'eagle' | 'tiger' | 'lion';
export const LEGENDS: Legend[] = ['storm', 'wolf', 'eagle', 'tiger', 'lion'];
export const isLegend = (fx: string | undefined): fx is Legend => !!fx && (LEGENDS as string[]).includes(fx);

/** Who filmed each clip, under which licence, and where it comes from. */
export const LEGEND_CREDITS: Record<Legend, { by: string; license: string; url: string }> = {
  storm: { by: 'GalaxyDoge72 · MrNousia', license: 'CC BY-SA 4.0 · CC BY 3.0', url: 'https://commons.wikimedia.org/wiki/File:LightningStrike240FPS.webm' },
  wolf: { by: 'Yellowstone National Park · Damien Vicart', license: 'public domain · CC BY 3.0', url: 'https://commons.wikimedia.org/wiki/File:Vicart_-_loups.webm' },
  eagle: { by: 'U.S. Fish and Wildlife Service', license: 'public domain', url: 'https://commons.wikimedia.org/wiki/File:Bald_Eagle_(Haliaeetus_leucocephalus)_in_USA.webm' },
  tiger: { by: 'Brian Gratwicke', license: 'CC BY 2.0', url: 'https://commons.wikimedia.org/wiki/File:Sumatran_tiger_(Panthera_tigris_sumatrae)_vocalising.webm' },
  lion: { by: 'ZDF / Terra X', license: 'CC BY 4.0', url: 'https://commons.wikimedia.org/wiki/File:Die_Lebensr%C3%A4ume_der_L%C3%B6wen.webm' },
};

const file = (fx: Legend, ext: 'mp4' | 'jpg') => `${import.meta.env.BASE_URL}fx/${fx}.${ext}`;
const reducedMotion = () => document.documentElement.dataset.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A profile banner: the clip, playing while it is on screen (its still picture when motion is reduced). */
export function LegendScene({ fx }: { fx: Legend }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.muted = true;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !reducedMotion()) v.play().catch(() => {});
      else v.pause();
    });
    io.observe(v);
    return () => io.disconnect();
  }, [fx]);
  return (
    <span className={`lg-scene lg-${fx}`} aria-hidden>
      <video ref={ref} src={file(fx, 'mp4')} poster={file(fx, 'jpg')} muted loop playsInline preload="metadata" disablePictureInPicture disableRemotePlayback />
    </span>
  );
}
