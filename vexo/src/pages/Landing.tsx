// The VIBE website's front page: what VIBE is (spaces, calls with video and screen share,
// messages and events), shown with the product itself drawn in HTML, in English or
// Arabic. Phones that open the app go to /welcome instead.
import { ArrowRight, AtSign, BadgeCheck, CalendarDays, Flag, Gift, Hash, Link2, Mic, MicOff, MonitorUp, PhoneOff, Plus, Trophy, Shield, Sparkles, Users, Video, Volume2 } from 'lucide-react';
import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { Logo } from '../components/Avatar';
import { useSession } from '../data/session';
import { prefs, setPref } from '../lib/prefs';
import { navigate } from '../lib/router';

const COPY = {
  en: {
    nav: ['Spaces', 'Calls', 'Events', 'Gifts'],
    login: 'Log in',
    signup: 'Join VIBE',
    open: 'Open VIBE',
    chip: 'Spaces · Voice · Video · Events',
    h1a: 'Your community.',
    h1b: 'Your space.',
    h1c: 'Your VIBE.',
    sub: 'Spaces for your community: rooms by topic, voice and video calls with screen sharing, events, roles and messages. One app, in Arabic and English, free.',
    start: 'Create your free account',
    browser: 'Works in any browser · iPhone · Android',
    marquee: ['Voice rooms', 'Video calls', 'Screen share', 'Spaces', 'Events', 'Forums', 'Gifts', 'Arabic & English', 'Roles', 'Invite links'],
    bentoH: 'Everything your community does, in one place',
    bentoP: 'No more one app for chat, one for calls and another for events. VIBE brings them together, and they work together.',
    spacesH: 'Spaces',
    spacesP: 'Rooms by topic, roles with their own permissions, events and one invite link. A home page shows newcomers what is going on.',
    callsH: 'Calls & screen share',
    callsP: 'Hop into a voice room, turn on your camera or share your screen. Everyone sees it live.',
    msgH: 'Messages',
    msgP: 'Replies, reactions, mentions, photos and voice notes, with friends or the whole space.',
    reelsH: 'Events',
    reelsP: 'Tournaments, movie nights and meetups. Members tap Interested and get a reminder.',
    liveH: 'Gifts',
    liveP: 'Send a rose or a lion: it plays full screen, and the person gets real coins.',
    arH: 'Arabic first',
    arP: 'Every screen in Arabic and English. Mixed chats read the right way round.',
    stepsH: 'Up and running in a minute',
    steps: [
      ['Make a space', 'Pick a template for gaming, study or a club, or start empty.'],
      ['Send one link', 'Friends tap the invite and land right in your space.'],
      ['Talk, call, share', 'Text, jump into a voice room, turn on your camera, share your screen.'],
    ],
    safeH: 'Safe by design',
    safe: ['Report any post, comment or person', 'Block in one tap', 'Admins and moderators for every space', 'Verified creators'],
    closeH: 'Find your vibe.',
    closeP: 'Free, in your browser and on your phone.',
    by: 'Made by Mujahid',
    lang: 'العربية',
    room: 'Squad room',
    sharing: 'Mujahid is sharing',
    plan: 'Match plan',
  },
  ar: {
    nav: ['المساحات', 'المكالمات', 'الفعاليات', 'الهدايا'],
    login: 'تسجيل الدخول',
    signup: 'انضم لـ VIBE',
    open: 'افتح VIBE',
    chip: 'مساحات · صوت · فيديو · فعاليات',
    h1a: 'مجتمعك.',
    h1b: 'مساحتك.',
    h1c: 'ڤايبك.',
    sub: 'مساحات لمجتمعك: غرف حسب الموضوع، مكالمات صوت وفيديو مع مشاركة الشاشة، فعاليات، أدوار ورسائل. تطبيق واحد، بالعربي والإنجليزي، ومجاناً.',
    start: 'أنشئ حسابك مجاناً',
    browser: 'يعمل بأي متصفح · آيفون · أندرويد',
    marquee: ['غرف صوتية', 'مكالمات فيديو', 'مشاركة الشاشة', 'مساحات', 'فعاليات', 'منتديات', 'هدايا', 'عربي وإنجليزي', 'أدوار', 'روابط دعوة'],
    bentoH: 'كل شي بيعمله مجتمعك، بمكان واحد',
    bentoP: 'خلص من تطبيق للدردشة وتطبيق للمكالمات وتطبيق للفعاليات. VIBE بيجمعهم، وبيشتغلوا مع بعض.',
    spacesH: 'المساحات',
    spacesP: 'غرف حسب الموضوع، أدوار بصلاحيات خاصة، فعاليات ورابط دعوة واحد. وصفحة رئيسية بتعرّف الجديد على اللي صاير.',
    callsH: 'مكالمات ومشاركة شاشة',
    callsP: 'ادخل غرفة صوتية، شغّل الكاميرا أو شارك شاشتك. الكل بيشوفها مباشرة.',
    msgH: 'الرسائل',
    msgP: 'ردود وتفاعلات وإشارات وصور ورسائل صوتية، مع أصحابك أو المساحة كلها.',
    reelsH: 'الفعاليات',
    reelsP: 'بطولات وسهرات أفلام ولقاءات. الأعضاء بيكبسوا مهتم وبيوصلهم تذكير.',
    liveH: 'الهدايا',
    liveP: 'ابعت وردة أو أسد: بتشتغل على كامل الشاشة، والشخص بياخد عملات حقيقية.',
    arH: 'العربي أولاً',
    arP: 'كل شاشة بالعربي والإنجليزي. والمحادثات المختلطة بتنقرأ بالاتجاه الصح.',
    stepsH: 'جاهز خلال دقيقة',
    steps: [
      ['اعمل مساحة', 'اختار قالب للألعاب أو الدراسة أو نادي، أو ابدأ فاضي.'],
      ['ابعت رابط واحد', 'أصحابك بيكبسوا الدعوة وبيوصلوا لمساحتك مباشرة.'],
      ['احكوا، اتصلوا، شاركوا', 'اكتب، ادخل غرفة صوتية، شغّل الكاميرا، شارك شاشتك.'],
    ],
    safeH: 'آمن من الأساس',
    safe: ['بلّغ عن أي منشور أو تعليق أو شخص', 'حظر بكبسة وحدة', 'مشرفين ومسؤولين لكل مساحة', 'صناع محتوى موثّقين'],
    closeH: 'لاقي ڤايبك.',
    closeP: 'مجاني، على المتصفح وعلى تلفونك.',
    by: 'من تطوير مجاهد',
    lang: 'English',
    room: 'غرفة الفريق',
    sharing: 'مجاهد عم يشارك شاشته',
    plan: 'خطة المباراة',
  },
};
type Copy = (typeof COPY)['en'];

function Btn({ to, kind = 'primary', children }: { to: string; kind?: 'primary' | 'ghost'; children: ReactNode }) {
  return (
    <a
      href={to}
      className={`v-btn v-btn-${kind}`}
      onClick={(e) => {
        e.preventDefault();
        navigate(to);
      }}
    >
      {children}
    </a>
  );
}

const Av = ({ h, t, s = 34, ring }: { h: number; t: string; s?: number; ring?: boolean }) => (
  <span className={ring ? 'v-av is-talking' : 'v-av'} style={{ '--h': h, '--s': `${s}px` } as CSSProperties} aria-hidden>
    {t}
  </span>
);

/** A space with a video call going on and a screen being shared. */
function CallWindow({ c, ar }: { c: Copy; ar: boolean }) {
  return (
    <div className="v-win" dir={ar ? 'rtl' : 'ltr'} aria-hidden>
      <div className="v-win-bar">
        <i />
        <i />
        <i />
        <span>
          <Volume2 size={13} /> {c.room}
        </span>
      </div>
      <div className="v-win-body">
        <div className="v-win-side">
          <span className="v-space-ic">NS</span>
          <b>Night Squad</b>
          <span className="v-ch">
            <Hash size={13} /> {ar ? 'عام' : 'general'}
          </span>
          <span className="v-ch">
            <CalendarDays size={13} /> {ar ? 'الفعاليات' : 'events'}
          </span>
          <span className="v-ch is-on">
            <Volume2 size={13} /> {c.room}
          </span>
          <span className="v-in">
            <Av h={262} t="M" s={20} ring /> <Av h={196} t="S" s={20} /> <Av h={152} t="O" s={20} /> <Av h={330} t="L" s={20} ring />
          </span>
          <span className="v-ch">
            <Hash size={13} /> {ar ? 'لقطات' : 'clips'}
          </span>
        </div>
        <div className="v-call">
          <div className="v-share">
            <span className="v-share-tag">
              <MonitorUp size={12} /> {c.sharing}
            </span>
            <div className="v-slide">
              <b>{c.plan}</b>
              <span className="v-map">
                <i style={{ left: '22%', top: '30%' }} />
                <i style={{ left: '60%', top: '55%' }} />
                <i style={{ left: '40%', top: '70%' }} className="is-b" />
                <em />
              </span>
            </div>
          </div>
          <div className="v-tiles">
            <span className="v-tile is-talking" style={{ '--h': 262 } as CSSProperties}>
              <Av h={262} t="M" s={30} />
              <small>Mujahid</small>
            </span>
            <span className="v-tile is-cam">
              <video src="/fx/wolf.mp4" poster="/fx/wolf.jpg" autoPlay muted loop playsInline />
              <small>Sara</small>
            </span>
            <span className="v-tile" style={{ '--h': 152 } as CSSProperties}>
              <Av h={152} t="O" s={30} />
              <small>
                Omar <MicOff size={10} />
              </small>
            </span>
            <span className="v-tile is-talking" style={{ '--h': 330 } as CSSProperties}>
              <Av h={330} t="L" s={30} />
              <small>Layla</small>
            </span>
          </div>
          <div className="v-ctrls">
            <span>
              <Mic size={15} />
            </span>
            <span>
              <Video size={15} />
            </span>
            <span className="is-on">
              <MonitorUp size={15} />
            </span>
            <span className="is-end">
              <PhoneOff size={15} />
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

/** A phone showing a space: its banner, rooms with unread counts, and a voice room in use. */
function Phone({ ar }: { ar: boolean }) {
  const rooms: [string, string, number?][] = ar
    ? [['#', 'الإعلانات', 2], ['#', 'الدردشة-العامة', 99], ['#', 'الألعاب']]
    : [['#', 'announcements', 2], ['#', 'general-chat', 99], ['#', 'gaming-talk']];
  return (
    <div className="v-phone is-space" dir={ar ? 'rtl' : 'ltr'} aria-hidden>
      <div className="v-sp-banner">
        <video src="/fx/storm.mp4" poster="/fx/storm.jpg" autoPlay muted loop playsInline />
        <span className="v-sp-icon">
          <Logo size={34} bare />
        </span>
      </div>
      <div className="v-sp-body">
        <b className="v-sp-name">{ar ? 'ڤايب جيمنغ' : 'VIBE Gaming'}</b>
        <span className="v-sp-meta">
          <i className="v-dot" /> {ar ? '٤٢٨ ألف عضو · ١٢٫٥ ألف متصل' : '428K members · 12.5K online'}
        </span>
        <span className="v-sp-join">{ar ? 'انضم للمساحة' : 'Join Space'}</span>
        <span className="v-sp-cat">{ar ? 'غرف نصية' : 'TEXT ROOMS'}</span>
        {rooms.map(([h, n, u]) => (
          <span key={n} className={u ? 'v-sp-room is-unread' : 'v-sp-room'}>
            <i>{h}</i> {n} {u ? <b>{u > 98 ? '99+' : u}</b> : null}
          </span>
        ))}
        <span className="v-sp-cat">{ar ? 'غرف صوتية' : 'VOICE ROOMS'}</span>
        <span className="v-sp-room is-voice">
          <Volume2 size={13} /> {ar ? 'لوبي' : 'Lobby'}
          <span className="v-sp-faces">
            <Av h={24} t="M" s={20} ring />
            <Av h={196} t="S" s={20} />
            <Av h={270} t="A" s={20} />
          </span>
        </span>
      </div>
    </div>
  );
}

/** An event card: tournament with who is going. */
function EventCard({ ar }: { ar: boolean }) {
  return (
    <div className="v-event" dir={ar ? 'rtl' : 'ltr'} aria-hidden>
      <div className="v-event-art">
        <Trophy size={44} />
      </div>
      <b>{ar ? 'بطولة VIBE' : 'VIBE Tournament'}</b>
      <span>{ar ? 'ألعاب · رياضات إلكترونية' : 'Gaming · Esports'}</span>
      <span className="v-event-when">
        <CalendarDays size={13} /> {ar ? 'السبت ١٤ كانون الأول · ٨ مساءً' : 'Sat, Dec 14 · 8:00 PM'}
      </span>
      <span className="v-event-foot">
        <span className="v-sp-faces">
          <Av h={24} t="M" s={22} />
          <Av h={196} t="S" s={22} />
          <Av h={150} t="O" s={22} />
        </span>
        <small>{ar ? '٢٫٤ ألف رايحين' : '2.4K going'}</small>
        <em>{ar ? 'مهتم' : 'Interested'}</em>
      </span>
    </div>
  );
}

function ChatCard({ ar }: { ar: boolean }) {
  return (
    <div className="v-chat" dir={ar ? 'rtl' : 'ltr'} aria-hidden>
      <div className="v-msg">
        <Av h={196} t="S" s={28} />
        <div>
          <b>Sara</b>
          <p dir="auto">{ar ? 'مين جاهز للجولة الثانية؟ 🎮' : 'Who’s up for round two? 🎮'}</p>
        </div>
      </div>
      <div className="v-msg is-me">
        <div>
          <p dir="auto">
            <span className="v-mention">@Sara</span> {ar ? 'أنا! خلينا بالغرفة الصوتية' : 'me! jump in the voice room'}
          </p>
          <span className="v-reacts">
            <i>🔥 4</i>
            <i>😂 2</i>
          </span>
        </div>
      </div>
    </div>
  );
}

/** Things fade and rise into place as you scroll to them. */
function useReveal() {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const els = root.current?.querySelectorAll<HTMLElement>('[data-reveal]');
    if (!els) return;
    if (!('IntersectionObserver' in window)) return els.forEach((e) => e.classList.add('is-in'));
    const io = new IntersectionObserver(
      (es) =>
        es.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add('is-in');
            io.unobserve(e.target);
          }
        }),
      { rootMargin: '0px 0px -8% 0px', threshold: 0.12 },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, []);
  return root;
}

/** The hero leans a little toward the pointer. */
function useTilt() {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const n = el.current;
    if (!n || !window.matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches) return;
    let raf = 0;
    const move = (e: PointerEvent) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const x = e.clientX / window.innerWidth - 0.5;
        const y = e.clientY / window.innerHeight - 0.5;
        n.style.setProperty('--tx', x.toFixed(3));
        n.style.setProperty('--ty', y.toFixed(3));
      });
    };
    window.addEventListener('pointermove', move, { passive: true });
    return () => {
      window.removeEventListener('pointermove', move);
      cancelAnimationFrame(raf);
    };
  }, []);
  return el;
}

export function Landing() {
  const locale = prefs.use((p) => p.locale);
  const s = useSession();
  const c: Copy = COPY[locale] ?? COPY.en;
  const ar = locale === 'ar';
  const signedIn = s.phase === 'ready';
  const root = useReveal();
  const stage = useTilt();

  // The app locks the body (it scrolls inside its panes); the website scrolls as a normal page.
  useEffect(() => {
    document.body.classList.add('is-scroll');
    return () => document.body.classList.remove('is-scroll');
  }, []);

  useEffect(() => {
    document.title = ar ? 'VIBE — مجتمعك. مساحتك.' : 'VIBE — Your Community. Your Space.';
    return () => {
      document.title = 'VIBE';
    };
  }, [ar]);

  const primary = signedIn ? (
    <Btn to="/channels/@me">
      {c.open} <ArrowRight size={18} className="flip-rtl" />
    </Btn>
  ) : (
    <Btn to="/register">
      {c.start} <ArrowRight size={18} className="flip-rtl" />
    </Btn>
  );
  const ids = ['spaces', 'calls', 'events', 'gifts'];

  return (
    <div className="vl" ref={root}>
      <div className="vl-glow" aria-hidden>
        <i />
        <i />
        <i />
      </div>
      <header className="vl-nav">
        <a href="/" className="vl-brand" aria-label="VIBE">
          <Logo size={30} wordmark />
        </a>
        <nav className="vl-links" aria-label="VIBE">
          {c.nav.map((n, i) => (
            <a key={n} href={`#${ids[i]}`}>
              {n}
            </a>
          ))}
        </nav>
        <div className="vl-nav-end">
          <button type="button" className="vl-lang" onClick={() => setPref('locale', ar ? 'en' : 'ar')} lang={ar ? 'en' : 'ar'}>
            {c.lang}
          </button>
          {signedIn ? null : (
            <Btn to="/login" kind="ghost">
              {c.login}
            </Btn>
          )}
          <Btn to={signedIn ? '/channels/@me' : '/register'}>{signedIn ? c.open : c.signup}</Btn>
        </div>
      </header>

      <main>
        <section className="vl-hero">
          <span className="vl-chip">
            <Sparkles size={14} /> {c.chip}
          </span>
          <h1>
            <span>{c.h1a}</span> <span>{c.h1b}</span> <span className="vl-grad">{c.h1c}</span>
          </h1>
          <p className="vl-sub">{c.sub}</p>
          <div className="vl-cta">
            {primary}
            {signedIn ? null : (
              <Btn to="/login" kind="ghost">
                {c.login}
              </Btn>
            )}
          </div>
          <p className="vl-note">{c.browser}</p>

          <div className="vl-stage" ref={stage}>
            <div className="vl-stage-win">
              <CallWindow c={c} ar={ar} />
            </div>
            <div className="vl-stage-phone">
              <Phone ar={ar} />
            </div>
            <div className="vl-stage-chat">
              <ChatCard ar={ar} />
            </div>
          </div>
        </section>

        <div className="vl-marquee" aria-hidden>
          <div>
            {[...c.marquee, ...c.marquee].map((m, i) => (
              <span key={i}>
                {m} <Logo size={16} mono />
              </span>
            ))}
          </div>
        </div>

        <section className="vl-sec" id="spaces">
          <div className="vl-head" data-reveal>
            <h2>{c.bentoH}</h2>
            <p>{c.bentoP}</p>
          </div>
          <div className="vl-bento">
            <article className="vl-card is-spaces" data-reveal>
              <div className="vl-card-text">
                <span className="vl-ic">
                  <Users size={20} />
                </span>
                <h3>{c.spacesH}</h3>
                <p>{c.spacesP}</p>
              </div>
              <div className="vl-spaces" dir={ar ? 'rtl' : 'ltr'} aria-hidden>
                <span className="vl-role" style={{ '--c': '#4aa8ff' } as CSSProperties}>
                  {ar ? 'المشرفون' : 'Moderators'}
                </span>
                <span className="vl-role" style={{ '--c': '#3ccf8e' } as CSSProperties}>
                  {ar ? 'الكباتن' : 'Captains'}
                </span>
                <span className="vl-role" style={{ '--c': '#f2b84b' } as CSSProperties}>
                  {ar ? 'الضيوف' : 'Guests'}
                </span>
                <span className="vl-event">
                  <CalendarDays size={16} />
                  <span>
                    <b>{ar ? 'بطولة الجمعة' : 'Friday tournament'}</b>
                    <small>{ar ? '9 مساءً · 24 مهتم' : '9 PM · 24 interested'}</small>
                  </span>
                </span>
                <span className="vl-invite">
                  <Link2 size={14} /> <span dir="ltr">vibe.app/invite/aB3dE9</span>
                </span>
              </div>
            </article>

            <article className="vl-card is-calls" id="calls" data-reveal>
              <div className="vl-card-text">
                <span className="vl-ic">
                  <MonitorUp size={20} />
                </span>
                <h3>{c.callsH}</h3>
                <p>{c.callsP}</p>
              </div>
              <div className="vl-mini-call" aria-hidden>
                {[262, 196, 152, 330].map((h, i) => (
                  <span key={h} className={i % 3 === 0 ? 'is-talking' : ''} style={{ '--h': h } as CSSProperties}>
                    <Av h={h} t={'MSOL'[i]} s={34} />
                  </span>
                ))}
              </div>
            </article>

            <article className="vl-card is-msg" data-reveal>
              <div className="vl-card-text">
                <span className="vl-ic">
                  <AtSign size={20} />
                </span>
                <h3>{c.msgH}</h3>
                <p>{c.msgP}</p>
              </div>
              <ChatCard ar={ar} />
            </article>

            <article className="vl-card is-reels" id="events" data-reveal>
              <EventCard ar={ar} />
              <div className="vl-card-text">
                <span className="vl-ic">
                  <CalendarDays size={20} />
                </span>
                <h3>{c.reelsH}</h3>
                <p>{c.reelsP}</p>
              </div>
            </article>

            <article className="vl-card is-live" id="gifts" data-reveal>
              <div className="vl-live" aria-hidden>
                <video src="/fx/storm.mp4" poster="/fx/storm.jpg" autoPlay muted loop playsInline />
                <span className="vl-gift">🌹</span>
                <span className="vl-gift is-2">💎</span>
                <span className="vl-gift is-3">🚀</span>
              </div>
              <div className="vl-card-text">
                <span className="vl-ic">
                  <Gift size={20} />
                </span>
                <h3>{c.liveH}</h3>
                <p>{c.liveP}</p>
              </div>
            </article>

            <article className="vl-card is-ar" data-reveal>
              <div className="vl-hello" aria-hidden>
                <span lang="ar" dir="rtl">
                  أهلاً
                </span>
                <span lang="en" dir="ltr">
                  Hello
                </span>
              </div>
              <div className="vl-card-text">
                <h3>{c.arH}</h3>
                <p>{c.arP}</p>
              </div>
            </article>
          </div>
        </section>

        <section className="vl-sec">
          <div className="vl-head" data-reveal>
            <h2>{c.stepsH}</h2>
          </div>
          <ol className="vl-steps">
            {c.steps.map(([h, p], i) => (
              <li key={h} data-reveal style={{ '--d': `${i * 90}ms` } as CSSProperties}>
                <span className="vl-step-n">{i + 1}</span>
                <span className="vl-step-ic">{[<Plus key="a" size={22} />, <Link2 key="b" size={22} />, <Video key="c" size={22} />][i]}</span>
                <h3>{h}</h3>
                <p>{p}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="vl-sec vl-safe" data-reveal>
          <span className="vl-ic is-big">
            <Shield size={26} />
          </span>
          <h2>{c.safeH}</h2>
          <ul>
            {c.safe.map((x, i) => (
              <li key={x}>
                {[<Flag key="a" size={16} />, <Shield key="b" size={16} />, <Users key="c" size={16} />, <BadgeCheck key="d" size={16} />][i]} {x}
              </li>
            ))}
          </ul>
        </section>

        <section className="vl-close" data-reveal>
          <span className="vl-close-logo">
            <Logo size={96} />
          </span>
          <h2>{c.closeH}</h2>
          <p>{c.closeP}</p>
          <div className="vl-cta">{primary}</div>
        </section>
      </main>

      <footer className="vl-foot">
        <Logo size={24} wordmark />
        <span>{c.by}</span>
        <span className="vl-foot-links">
          <a
            href="/login"
            onClick={(e) => {
              e.preventDefault();
              navigate('/login');
            }}
          >
            {c.login}
          </a>
          <button type="button" className="vl-lang" onClick={() => setPref('locale', ar ? 'en' : 'ar')}>
            {c.lang}
          </button>
        </span>
      </footer>
    </div>
  );
}
