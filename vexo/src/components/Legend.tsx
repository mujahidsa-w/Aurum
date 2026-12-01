// Legendary effects from the shop: a drawn, animated creature around the avatar and a
// scene in the profile banner. Lion, dragon, phoenix, wolf, galaxy and thunder.
// Small avatars (chat, lists) show a glowing ring in the same colours instead.
import { useId, type ReactNode } from 'react';

export type Legend = 'lion' | 'dragon' | 'phoenix' | 'wolf' | 'galaxy' | 'thunder';
export const LEGENDS: Legend[] = ['lion', 'dragon', 'phoenix', 'wolf', 'galaxy', 'thunder'];
export const isLegend = (fx: string | undefined): fx is Legend => !!fx && (LEGENDS as string[]).includes(fx);

const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/** Around the avatar: an svg 1.6 times its size, centred on it. */
export function LegendRing({ fx }: { fx: Legend }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg className={`lg-ring lg-${fx}`} viewBox="0 0 200 200" aria-hidden focusable="false">
      {RINGS[fx](id)}
    </svg>
  );
}

/** The banner of a profile card. */
export function LegendScene({ fx }: { fx: Legend }) {
  const id = useId().replace(/:/g, '');
  return (
    <svg className={`lg-scene lg-${fx}`} viewBox="0 0 400 160" preserveAspectRatio="xMidYMid slice" aria-hidden focusable="false">
      {SCENES[fx](id)}
    </svg>
  );
}

// ---------- rings (avatar: a circle of radius 62.5 around 100,100) ----------
const RINGS: Record<Legend, (id: string) => ReactNode> = {
  lion: (id) => (
    <>
      <defs>
        <radialGradient id={`${id}g`}>
          <stop offset="0" stopColor="#ffb02e" stopOpacity="0" />
          <stop offset="0.6" stopColor="#ffb02e" stopOpacity="0" />
          <stop offset="0.66" stopColor="#ffb02e" stopOpacity="0.55" />
          <stop offset="1" stopColor="#ffb02e" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}f`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#a8470a" />
          <stop offset="0.5" stopColor="#f59e0b" />
          <stop offset="1" stopColor="#fff3b0" />
        </linearGradient>
      </defs>
      <circle cx="100" cy="100" r="98" fill={`url(#${id}g)`} className="lg-breathe" />
      <g className="lg-spin" style={{ animationDuration: '60s' }}>
        {range(20)
          .filter((i) => i > 1 && i < 19)
          .map((i) => (
            <g key={i} transform={`rotate(${i * 18} 100 100)`}>
              <path d="M92 42 Q95 22 100 5 Q105 22 108 42 Z" fill={`url(#${id}f)`} className="lg-flicker" style={{ animationDelay: `${(i % 5) * -0.23}s` }} />
            </g>
          ))}
      </g>
      <g className="lg-spin lg-rev" style={{ animationDuration: '40s' }}>
        {range(20)
          .filter((i) => i > 1 && i < 19)
          .map((i) => (
            <path key={i} d="M95 41 Q97.5 30 100 19 Q102.5 30 105 41 Z" transform={`rotate(${i * 18 + 9} 100 100)`} fill="#ffd56b" opacity="0.9" />
          ))}
      </g>
      <circle cx="100" cy="100" r="63.5" fill="none" stroke="#ffcf5a" strokeWidth="3" />
      <circle cx="100" cy="100" r="63.5" fill="none" stroke="#fff1b8" strokeWidth="2" className="lg-roar" />
      <g className="lg-bob">
        <path d="M76 30 L82 9 L91 21 L100 3 L109 21 L118 9 L124 30 Z" fill="#ffc83d" stroke="#9a5a06" strokeWidth="1.6" strokeLinejoin="round" />
        <rect x="76" y="28" width="48" height="6" rx="2" fill="#e8a317" stroke="#9a5a06" strokeWidth="1.4" />
        <circle cx="100" cy="18" r="3.2" fill="#ff3d5a" className="lg-gem" />
        <circle cx="86" cy="24" r="2.3" fill="#38bdf8" className="lg-gem" style={{ animationDelay: '-0.6s' }} />
        <circle cx="114" cy="24" r="2.3" fill="#4ade80" className="lg-gem" style={{ animationDelay: '-1.2s' }} />
      </g>
    </>
  ),
  dragon: (id) => (
    <>
      <defs>
        <radialGradient id={`${id}g`}>
          <stop offset="0" stopColor="#7c3aed" stopOpacity="0" />
          <stop offset="0.6" stopColor="#7c3aed" stopOpacity="0" />
          <stop offset="0.66" stopColor="#7c3aed" stopOpacity="0.5" />
          <stop offset="1" stopColor="#7c3aed" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#22d3ee" />
          <stop offset="1" stopColor="#7c3aed" />
        </linearGradient>
      </defs>
      <circle cx="100" cy="100" r="98" fill={`url(#${id}g)`} className="lg-breathe" />
      <g className="lg-spin" style={{ animationDuration: '7s' }}>
        {/* the body: an arc that thins to the tail */}
        <path d="M100 18 A82 82 0 1 1 26 140" fill="none" stroke={`url(#${id}b)`} strokeWidth="11" strokeLinecap="round" />
        <path d="M100 18 A82 82 0 1 1 26 140" fill="none" stroke="#0b0820" strokeWidth="11" strokeDasharray="2 7" strokeLinecap="butt" opacity="0.35" />
        <path d="M26 140 A82 82 0 0 1 22 88" fill="none" stroke="#7c3aed" strokeWidth="6" strokeLinecap="round" />
        <path d="M22 88 A82 82 0 0 1 34 56" fill="none" stroke="#a78bfa" strokeWidth="2.5" strokeLinecap="round" />
        {/* spines along the back */}
        {range(9).map((i) => (
          <path key={i} d="M100 9 L104 14 L96 14 Z" transform={`rotate(${30 + i * 26} 100 100)`} fill="#c4b5fd" />
        ))}
        {/* the head at the front of the arc, looking forward */}
        <g transform="translate(100 18) rotate(-90)">
          <path d="M-7 -8 L14 -5 L24 0 L14 5 L-7 8 Z" fill="#22d3ee" stroke="#0e7490" strokeWidth="1.2" strokeLinejoin="round" />
          <path d="M-4 -7 L-12 -16 L0 -8 Z M-4 7 L-12 16 L0 8 Z" fill="#e9d5ff" />
          <circle cx="8" cy="-2.5" r="2.2" fill="#fde047" className="lg-gem" />
          <path d="M24 0 Q34 -6 40 0 Q34 6 24 0" fill="#f0abfc" opacity="0.8" className="lg-breath" />
        </g>
      </g>
      {range(6).map((i) => (
        <circle key={i} cx={100 + Math.cos(i) * 88} cy={100 + Math.sin(i) * 88} r="2" fill="#e9d5ff" className="lg-twinkle" style={{ animationDelay: `${i * -0.4}s` }} />
      ))}
    </>
  ),
  phoenix: (id) => (
    <>
      <defs>
        <radialGradient id={`${id}g`}>
          <stop offset="0" stopColor="#ff5a1f" stopOpacity="0" />
          <stop offset="0.6" stopColor="#ff5a1f" stopOpacity="0" />
          <stop offset="0.66" stopColor="#ff5a1f" stopOpacity="0.6" />
          <stop offset="1" stopColor="#ff5a1f" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}w`} x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#b91c1c" />
          <stop offset="0.5" stopColor="#f97316" />
          <stop offset="1" stopColor="#fde68a" />
        </linearGradient>
      </defs>
      <circle cx="100" cy="100" r="98" fill={`url(#${id}g)`} className="lg-breathe" />
      {/* wings: feathers fanning out from the shoulders */}
      {[1, -1].map((side) => (
        <g key={side} transform={side < 0 ? 'translate(200 0) scale(-1 1)' : undefined}>
          <g className="lg-flap" style={{ transformOrigin: '62px 96px' }}>
            {range(6).map((i) => (
              <path key={i} d={`M62 96 Q${30 - i * 3} ${78 - i * 10} ${6 + i * 2} ${70 - i * 13} Q${36 - i * 2} ${92 - i * 8} 62 104 Z`} fill={`url(#${id}w)`} opacity={1 - i * 0.08} />
            ))}
          </g>
        </g>
      ))}
      {/* tail flames */}
      {[-14, 0, 14].map((x, i) => (
        <path key={x} d={`M${100 + x * 0.4} 160 Q${100 + x} 178 ${100 + x * 1.6} 196 Q${100 + x * 0.6} 182 ${100 + x * 0.2} 160 Z`} fill={`url(#${id}w)`} className="lg-flicker" style={{ animationDelay: `${i * -0.3}s` }} />
      ))}
      <circle cx="100" cy="100" r="63.5" fill="none" stroke="#fb923c" strokeWidth="2.5" />
      {/* crest */}
      <path d="M100 37 Q94 22 98 10 Q101 22 104 14 Q106 26 100 37 Z" fill="#fde68a" className="lg-flicker" />
      {range(8).map((i) => (
        <circle key={i} cx={60 + i * 11} cy="170" r={1.5 + (i % 3)} fill="#fdba74" className="lg-ember" style={{ animationDelay: `${i * -0.45}s` }} />
      ))}
    </>
  ),
  wolf: (id) => (
    <>
      <defs>
        <radialGradient id={`${id}g`}>
          <stop offset="0" stopColor="#93c5fd" stopOpacity="0" />
          <stop offset="0.6" stopColor="#93c5fd" stopOpacity="0" />
          <stop offset="0.66" stopColor="#93c5fd" stopOpacity="0.5" />
          <stop offset="1" stopColor="#93c5fd" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="100" cy="100" r="98" fill={`url(#${id}g)`} className="lg-breathe" />
      {/* ice shards circling */}
      <g className="lg-spin" style={{ animationDuration: '24s' }}>
        {range(8).map((i) => (
          <g key={i} transform={`rotate(${i * 45} 100 100)`}>
            <path d="M100 8 L106 24 L100 36 L94 24 Z" fill="#e0f2fe" stroke="#7dd3fc" strokeWidth="1.2" className="lg-shine" style={{ animationDelay: `${i * -0.35}s` }} />
          </g>
        ))}
      </g>
      <circle cx="100" cy="100" r="63.5" fill="none" stroke="#bae6fd" strokeWidth="2.5" />
      {/* a crescent moon passing behind */}
      <g className="lg-spin lg-rev" style={{ animationDuration: '18s' }}>
        <path d="M168 38 A17 17 0 1 1 150 22 A13 13 0 1 0 168 38 Z" fill="#fef9c3" opacity="0.95" />
      </g>
      {range(7).map((i) => (
        <circle key={i} cx={30 + i * 23} cy={14 + (i % 2) * 8} r="1.6" fill="#fff" className="lg-snow" style={{ animationDelay: `${i * -0.7}s` }} />
      ))}
    </>
  ),
  galaxy: (id) => (
    <>
      <defs>
        <radialGradient id={`${id}g`}>
          <stop offset="0" stopColor="#f0abfc" stopOpacity="0" />
          <stop offset="0.6" stopColor="#f0abfc" stopOpacity="0" />
          <stop offset="0.66" stopColor="#f0abfc" stopOpacity="0.7" />
          <stop offset="0.8" stopColor="#6366f1" stopOpacity="0.45" />
          <stop offset="1" stopColor="#0f172a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g className="lg-spin" style={{ animationDuration: '14s' }}>
        <ellipse cx="100" cy="100" rx="98" ry="98" fill={`url(#${id}g)`} />
        {range(3).map((i) => (
          <path key={i} d="M100 100 m-90 0 a90 90 0 0 1 90 -90" fill="none" stroke={['#c4b5fd', '#f0abfc', '#67e8f9'][i]} strokeWidth="3" strokeLinecap="round" opacity="0.8" transform={`rotate(${i * 120} 100 100)`} />
        ))}
      </g>
      <g className="lg-spin" style={{ animationDuration: '5s' }}>
        <circle cx="100" cy="22" r="6" fill="#fcd34d" />
        <circle cx="100" cy="22" r="10" fill="none" stroke="#fde68a" strokeWidth="1" opacity="0.7" />
      </g>
      <g className="lg-spin lg-rev" style={{ animationDuration: '9s' }}>
        <circle cx="100" cy="186" r="4.5" fill="#67e8f9" />
      </g>
      {range(12).map((i) => (
        <g key={i} transform={`translate(${100 + Math.cos(i * 0.52) * (78 + (i % 3) * 7)} ${100 + Math.sin(i * 0.52) * (78 + (i % 3) * 7)})`}>
          <path d="M0 -4 L1 -1 L4 0 L1 1 L0 4 L-1 1 L-4 0 L-1 -1 Z" fill="#fff" className="lg-twinkle" style={{ animationDelay: `${i * -0.3}s` }} />
        </g>
      ))}
      <circle cx="100" cy="100" r="63.5" fill="none" stroke="#e9d5ff" strokeWidth="2.5" />
    </>
  ),
  thunder: (id) => (
    <>
      <defs>
        <radialGradient id={`${id}g`}>
          <stop offset="0" stopColor="#38bdf8" stopOpacity="0" />
          <stop offset="0.6" stopColor="#38bdf8" stopOpacity="0" />
          <stop offset="0.66" stopColor="#38bdf8" stopOpacity="0.55" />
          <stop offset="1" stopColor="#38bdf8" stopOpacity="0" />
        </radialGradient>
        <filter id={`${id}z`} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="2" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <circle cx="100" cy="100" r="98" fill={`url(#${id}g)`} className="lg-breathe" />
      <circle cx="100" cy="100" r="66" fill="none" stroke="#7dd3fc" strokeWidth="2" strokeDasharray="6 5" className="lg-spin" style={{ animationDuration: '3s' }} />
      <g filter={`url(#${id}z)`}>
        {range(6).map((i) => (
          <g key={i} transform={`rotate(${i * 60} 100 100)`}>
            <path d="M100 6 L92 22 L101 22 L94 38 L110 18 L101 18 L107 6 Z" fill="#f0f9ff" stroke="#38bdf8" strokeWidth="1" className="lg-zap" style={{ animationDelay: `${i * -0.37}s` }} />
          </g>
        ))}
      </g>
      <circle cx="100" cy="100" r="63.5" fill="none" stroke="#e0f2fe" strokeWidth="2.5" className="lg-zap-ring" />
    </>
  ),
};

// ---------- banner scenes (400 × 160) ----------
const SCENES: Record<Legend, (id: string) => ReactNode> = {
  lion: (id) => (
    <>
      <defs>
        <linearGradient id={`${id}sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3b1d06" />
          <stop offset="1" stopColor="#7a3d0a" />
        </linearGradient>
        <radialGradient id={`${id}sun`}>
          <stop offset="0" stopColor="#ffe08a" stopOpacity="0.9" />
          <stop offset="1" stopColor="#ffb02e" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${id}fur`} cx="0.5" cy="0.4">
          <stop offset="0" stopColor="#ffd27a" />
          <stop offset="1" stopColor="#d98a1e" />
        </radialGradient>
        <linearGradient id={`${id}mane`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c2410c" />
          <stop offset="1" stopColor="#7c2d12" />
        </linearGradient>
      </defs>
      <rect width="400" height="160" fill={`url(#${id}sky)`} />
      <circle cx="300" cy="82" r="120" fill={`url(#${id}sun)`} className="lg-breathe" />
      <g transform="translate(300 84)">
        {/* mane: spikes around the head, swaying */}
        <g className="lg-sway">
          {range(18).map((i) => (
            <path key={i} d="M-12 -40 L0 -74 L12 -40 Z" transform={`rotate(${i * 20})`} fill={`url(#${id}mane)`} />
          ))}
          <circle r="52" fill="#9a3412" />
        </g>
        {/* ears */}
        <circle cx="-30" cy="-36" r="11" fill="#d98a1e" />
        <circle cx="30" cy="-36" r="11" fill="#d98a1e" />
        <circle cx="-30" cy="-36" r="5" fill="#7c2d12" />
        <circle cx="30" cy="-36" r="5" fill="#7c2d12" />
        {/* face */}
        <path d="M0 -44 C28 -44 40 -24 40 0 C40 26 22 44 0 48 C-22 44 -40 26 -40 0 C-40 -24 -28 -44 0 -44 Z" fill={`url(#${id}fur)`} />
        {/* eyes */}
        <g className="lg-blink">
          <path d="M-24 -6 Q-15 -15 -6 -6 Q-15 -1 -24 -6 Z" fill="#fef3c7" />
          <path d="M24 -6 Q15 -15 6 -6 Q15 -1 24 -6 Z" fill="#fef3c7" />
          <circle cx="-15" cy="-7.5" r="3" fill="#78350f" />
          <circle cx="15" cy="-7.5" r="3" fill="#78350f" />
        </g>
        <path d="M-24 -16 Q-15 -20 -6 -14 M24 -16 Q15 -20 6 -14" stroke="#7c2d12" strokeWidth="2.5" fill="none" strokeLinecap="round" />
        {/* nose and muzzle */}
        <path d="M-8 10 L8 10 L0 20 Z" fill="#5b2306" strokeLinejoin="round" stroke="#5b2306" strokeWidth="3" />
        <circle cx="-8" cy="27" r="10" fill="#fde7b0" />
        <circle cx="8" cy="27" r="10" fill="#fde7b0" />
        <path d="M0 20 L0 28 M-6 34 Q0 38 6 34" stroke="#5b2306" strokeWidth="2" fill="none" strokeLinecap="round" />
      </g>
      {range(14).map((i) => (
        <circle key={i} cx={20 + i * 27} cy={150} r={1.5 + (i % 3) * 0.8} fill="#fcd34d" className="lg-ember" style={{ animationDelay: `${i * -0.5}s`, animationDuration: `${3 + (i % 4)}s` }} />
      ))}
    </>
  ),
  dragon: (id) => (
    <>
      <defs>
        <radialGradient id={`${id}bg`} cx="0.75" cy="0.5">
          <stop offset="0" stopColor="#3b0764" />
          <stop offset="1" stopColor="#0b0820" />
        </radialGradient>
        <radialGradient id={`${id}iris`}>
          <stop offset="0" stopColor="#fef08a" />
          <stop offset="0.45" stopColor="#f59e0b" />
          <stop offset="1" stopColor="#7c2d12" />
        </radialGradient>
        <clipPath id={`${id}eye`}>
          <path d="M210 80 Q290 20 370 80 Q290 140 210 80 Z" />
        </clipPath>
      </defs>
      <rect width="400" height="160" fill={`url(#${id}bg)`} />
      {/* scales */}
      {range(8).map((r) =>
        range(14).map((c) => <path key={`${r}-${c}`} d={`M${c * 30 + (r % 2) * 15} ${r * 22} q15 18 30 0`} fill="none" stroke="#6d28d9" strokeOpacity="0.35" strokeWidth="1.5" />),
      )}
      <path d="M200 80 Q290 8 380 80 Q290 152 200 80 Z" fill="#1e1b4b" stroke="#a78bfa" strokeWidth="2" />
      <g clipPath={`url(#${id}eye)`}>
        <rect x="200" y="20" width="180" height="120" fill="#120a2e" />
        <g className="lg-look">
          <circle cx="290" cy="80" r="46" fill={`url(#${id}iris)`} />
          <ellipse cx="290" cy="80" rx="6" ry="40" fill="#0b0820" className="lg-pupil" />
          <circle cx="306" cy="62" r="6" fill="#fff" opacity="0.7" />
        </g>
        {/* eyelids closing now and then */}
        <rect x="200" y="20" width="180" height="62" fill="#1e1b4b" className="lg-lid-top" />
        <rect x="200" y="78" width="180" height="62" fill="#1e1b4b" className="lg-lid-bottom" />
      </g>
      {range(5).map((i) => (
        <ellipse key={i} cx={40 + i * 50} cy={130} rx="40" ry="10" fill="#a78bfa" opacity="0.12" className="lg-smoke" style={{ animationDelay: `${i * -1.3}s` }} />
      ))}
    </>
  ),
  phoenix: (id) => (
    <>
      <defs>
        <linearGradient id={`${id}sky`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#7f1d1d" />
          <stop offset="1" stopColor="#1c0a05" />
        </linearGradient>
        <linearGradient id={`${id}w`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#dc2626" />
          <stop offset="0.5" stopColor="#f97316" />
          <stop offset="1" stopColor="#fde68a" />
        </linearGradient>
      </defs>
      <rect width="400" height="160" fill={`url(#${id}sky)`} />
      <circle cx="300" cy="70" r="90" fill="#f97316" opacity="0.18" className="lg-breathe" />
      <g transform="translate(300 74)">
        {[1, -1].map((side) => (
          <g key={side} transform={`scale(${side} 1)`}>
            <g className="lg-flap" style={{ transformOrigin: '6px 0px' }}>
              {range(7).map((i) => (
                <path key={i} d={`M6 0 Q${40 + i * 6} ${-30 - i * 4} ${70 + i * 8} ${-56 + i * 13} Q${46 + i * 4} ${-10 + i * 2} 6 10 Z`} fill={`url(#${id}w)`} opacity={1 - i * 0.07} />
              ))}
            </g>
          </g>
        ))}
        <path d="M0 -30 Q10 -10 8 20 Q0 40 -8 20 Q-10 -10 0 -30 Z" fill="#fdba74" />
        <circle cx="0" cy="-30" r="9" fill="#fed7aa" />
        <path d="M0 -38 Q-6 -54 0 -66 Q4 -52 8 -58 Q8 -44 0 -38 Z" fill="#fde68a" className="lg-flicker" />
        <path d="M6 -31 L16 -28 L6 -26 Z" fill="#facc15" />
        {[-18, -6, 6, 18].map((x, i) => (
          <path key={x} d={`M${x * 0.3} 30 Q${x} 58 ${x * 2} 84 Q${x * 0.6} 62 ${x * 0.1} 30 Z`} fill={`url(#${id}w)`} className="lg-flicker" style={{ animationDelay: `${i * -0.25}s` }} />
        ))}
      </g>
      {range(16).map((i) => (
        <circle key={i} cx={12 + i * 25} cy="158" r={1.2 + (i % 3)} fill="#fdba74" className="lg-ember" style={{ animationDelay: `${i * -0.4}s`, animationDuration: `${2.6 + (i % 4) * 0.6}s` }} />
      ))}
    </>
  ),
  wolf: (id) => (
    <>
      <defs>
        <linearGradient id={`${id}sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#020617" />
          <stop offset="1" stopColor="#1e3a5f" />
        </linearGradient>
        <radialGradient id={`${id}moon`}>
          <stop offset="0.6" stopColor="#fefce8" />
          <stop offset="1" stopColor="#fde68a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="400" height="160" fill={`url(#${id}sky)`} />
      {range(24).map((i) => (
        <circle key={i} cx={(i * 67) % 400} cy={(i * 37) % 90} r={0.8 + (i % 3) * 0.5} fill="#fff" className="lg-twinkle" style={{ animationDelay: `${i * -0.33}s` }} />
      ))}
      <circle cx="300" cy="58" r="48" fill={`url(#${id}moon)`} className="lg-breathe" />
      <circle cx="300" cy="58" r="34" fill="#fef9c3" />
      <circle cx="288" cy="50" r="6" fill="#fde68a" opacity="0.7" />
      <circle cx="312" cy="66" r="4" fill="#fde68a" opacity="0.7" />
      {/* hills */}
      <path d="M0 160 L0 128 Q60 110 120 124 Q200 140 260 118 Q330 96 400 116 L400 160 Z" fill="#0f172a" />
      {/* the wolf on the rock, howling at the moon */}
      <g transform="translate(232 70)" fill="#020617">
        <path d="M-30 62 L50 62 L44 50 L-24 52 Z" />
        <path d="M-14 52 C-16 34 -12 18 -2 8 C2 -4 6 -14 14 -22 L18 -34 L22 -24 L28 -30 L28 -18 C36 -16 44 -20 50 -26 L54 -22 C48 -12 40 -6 32 -4 C30 6 30 18 34 30 C38 40 36 48 30 52 L22 52 C24 44 22 36 18 30 C16 40 12 48 8 52 Z" />
        <path d="M-14 50 C-26 46 -34 40 -38 30 C-30 36 -22 38 -12 38 Z" />
      </g>
      {[0, 1, 2].map((i) => (
        <path key={i} d={`M${292 - i * 10} ${36 - i * 8} q8 -8 16 0`} fill="none" stroke="#bae6fd" strokeWidth="1.5" strokeLinecap="round" className="lg-howl" style={{ animationDelay: `${i * 0.4}s` }} />
      ))}
      {range(18).map((i) => (
        <circle key={i} cx={(i * 23) % 400} cy="-4" r={1 + (i % 2)} fill="#e0f2fe" className="lg-snow-fall" style={{ animationDelay: `${i * -0.6}s`, animationDuration: `${5 + (i % 4)}s` }} />
      ))}
    </>
  ),
  galaxy: (id) => (
    <>
      <defs>
        <radialGradient id={`${id}core`}>
          <stop offset="0" stopColor="#fff7ed" />
          <stop offset="0.25" stopColor="#f0abfc" />
          <stop offset="0.6" stopColor="#6366f1" stopOpacity="0.6" />
          <stop offset="1" stopColor="#0f172a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="400" height="160" fill="#05030f" />
      <ellipse cx="90" cy="40" rx="120" ry="50" fill="#7c3aed" opacity="0.18" className="lg-smoke" />
      <ellipse cx="160" cy="140" rx="140" ry="40" fill="#0891b2" opacity="0.16" className="lg-smoke" style={{ animationDelay: '-3s' }} />
      <g transform="translate(300 80) scale(1 0.55)">
        <g className="lg-spin" style={{ animationDuration: '30s' }}>
          <circle r="110" fill={`url(#${id}core)`} />
          {range(4).map((i) => (
            <path key={i} d="M0 0 C40 -10 80 10 100 50" fill="none" stroke={['#c4b5fd', '#f0abfc', '#67e8f9', '#fde68a'][i]} strokeWidth="5" strokeLinecap="round" opacity="0.65" transform={`rotate(${i * 90})`} />
          ))}
        </g>
      </g>
      {range(40).map((i) => (
        <circle key={i} cx={(i * 97) % 400} cy={(i * 53) % 160} r={0.6 + (i % 4) * 0.4} fill="#fff" className="lg-twinkle" style={{ animationDelay: `${i * -0.21}s` }} />
      ))}
      <circle cx="120" cy="96" r="10" fill="#38bdf8" />
      <ellipse cx="120" cy="96" rx="18" ry="4" fill="none" stroke="#bae6fd" strokeWidth="1.5" />
    </>
  ),
  thunder: (id) => (
    <>
      <defs>
        <linearGradient id={`${id}sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#020617" />
          <stop offset="1" stopColor="#1e293b" />
        </linearGradient>
      </defs>
      <rect width="400" height="160" fill={`url(#${id}sky)`} />
      <rect width="400" height="160" fill="#e0f2fe" className="lg-flash" />
      {[
        [80, 30, 90],
        [200, 20, 110],
        [320, 34, 100],
        [140, 46, 80],
        [270, 48, 90],
      ].map(([x, y, rx], i) => (
        <ellipse key={i} cx={x} cy={y} rx={rx} ry="26" fill={i % 2 ? '#1e293b' : '#334155'} className="lg-drift" style={{ animationDelay: `${i * -2}s` }} />
      ))}
      {[
        'M300 40 L284 84 L298 84 L282 136 L318 74 L302 74 L316 40 Z',
        'M120 50 L110 80 L120 80 L108 120 L134 74 L122 74 L130 50 Z',
      ].map((d, i) => (
        <path key={i} d={d} fill="#f0f9ff" stroke="#7dd3fc" strokeWidth="2" className="lg-bolt" style={{ animationDelay: `${i * -1.1}s` }} />
      ))}
      {range(30).map((i) => (
        <line key={i} x1={(i * 41) % 400} y1="0" x2={((i * 41) % 400) - 6} y2="14" stroke="#7dd3fc" strokeOpacity="0.5" strokeWidth="1" className="lg-rain" style={{ animationDelay: `${i * -0.09}s` }} />
      ))}
    </>
  ),
};
