import { AtSign, Check, ChevronDown, Crown, Hash, Megaphone, Pin, Plus, Reply, Settings, SmilePlus, Users, X } from 'lucide-react';
import { useEffect, type CSSProperties, type ReactNode } from 'react';
import { Logo } from '../components/Avatar';
import { useSession } from '../data/session';
import { prefs, setPref } from '../lib/prefs';
import { navigate } from '../lib/router';

const COPY = {
  en: {
    navServers: 'Servers',
    navMessages: 'Messages',
    navArabic: 'Arabic',
    navFriends: 'Friends',
    login: 'Log in',
    signup: 'Create a free account',
    open: 'Open Vexo',
    h1: 'Group chat for gaming crews and communities',
    sub: 'Vexo gives your group servers, text channels, direct messages and a friends list that update live, in English or Arabic. Free to use in any browser.',
    s1h: 'Servers with channels, roles and invites',
    s1p: 'Start from a gaming, study or club template. Sort channels into categories, give each role a colour and its own permissions, then share one invite link.',
    s2h: 'Messages with replies and reactions',
    s2p: 'Reply to a message, react with an emoji, pin what matters and paste images straight in. When someone mentions you, the server shows a count until you read it.',
    s3h: 'A full Arabic interface, right to left',
    s3p: 'Every screen is translated. In Arabic the layout mirrors, and each message keeps its own direction, so a chat that mixes Arabic and English reads correctly.',
    s4h: 'Friends, direct messages and group chats',
    s4p: 'Add people by username, see who is online, and message one friend or up to nine at once. Block someone and they can no longer message you.',
    closeH: 'Set up your server in a minute',
    closeP: 'Sign up with email or Google, pick a template and send the invite link to your friends.',
    by: 'Built by Mujahid',
    lang: 'العربية',
  },
  ar: {
    navServers: 'السيرفرات',
    navMessages: 'الرسائل',
    navArabic: 'العربية',
    navFriends: 'الأصدقاء',
    login: 'تسجيل الدخول',
    signup: 'أنشئ حساباً مجانياً',
    open: 'افتح Vexo',
    h1: 'دردشة جماعية لفرق الألعاب والمجتمعات',
    sub: 'يمنح Vexo مجموعتك سيرفرات وقنوات نصية ورسائل خاصة وقائمة أصدقاء تتحدّث لحظياً، بالعربية أو الإنجليزية. مجاني ويعمل في أي متصفح.',
    s1h: 'سيرفرات بقنوات وأدوار ودعوات',
    s1p: 'ابدأ من قالب للألعاب أو الدراسة أو النوادي. رتّب القنوات في فئات، وامنح كل دور لوناً وصلاحيات خاصة، ثم شارك رابط دعوة واحداً.',
    s2h: 'رسائل بالردود والتفاعلات',
    s2p: 'رُدّ على رسالة، وتفاعل بإيموجي، وثبّت المهم، والصق الصور مباشرة. وعندما يشير إليك أحد يظهر عدّاد على السيرفر حتى تقرأ.',
    s3h: 'واجهة عربية كاملة من اليمين لليسار',
    s3p: 'كل شاشة مترجمة. بالعربية تنعكس الواجهة، وتحتفظ كل رسالة باتجاهها، فتُقرأ المحادثة التي تخلط العربية والإنجليزية بشكل صحيح.',
    s4h: 'أصدقاء ورسائل خاصة ومحادثات جماعية',
    s4p: 'أضف الناس باسم المستخدم، واعرف من المتصل، وراسل صديقاً واحداً أو حتى تسعة معاً. احظر أي شخص فلا يعود قادراً على مراسلتك.',
    closeH: 'جهّز سيرفرك في دقيقة',
    closeP: 'سجّل بالبريد أو بحساب Google، واختر قالباً، وأرسل رابط الدعوة لأصدقائك.',
    by: 'من تطوير مجاهد',
    lang: 'English',
  },
};

type Copy = (typeof COPY)['en'];

function Btn({ to, kind = 'primary', children }: { to: string; kind?: 'primary' | 'ghost'; children: ReactNode }) {
  return (
    <a
      href={to}
      className={`l-btn l-btn-${kind}`}
      onClick={(e) => {
        e.preventDefault();
        navigate(to);
      }}
    >
      {children}
    </a>
  );
}

const av = (hue: number, text: string, size = 36) => (
  <span className="lm-av" style={{ '--h': hue, '--s': `${size}px` } as CSSProperties} aria-hidden>
    {text}
  </span>
);

/** The product itself, drawn in HTML: a Vexo server with a live conversation. */
function AppFrame({ ar }: { ar: boolean }) {
  return (
    <div className="lm-app" dir={ar ? 'rtl' : 'ltr'} aria-hidden>
      <div className="lm-rail">
        <span className="lm-home">
          <Logo size={22} />
        </span>
        <span className="lm-sep" />
        <span className="lm-tile is-on" style={{ '--h': 18 } as CSSProperties}>
          NS
        </span>
        <span className="lm-tile" style={{ '--h': 196 } as CSSProperties}>
          {ar ? 'ر' : 'R'}
          <i className="lm-badge">3</i>
        </span>
        <span className="lm-tile" style={{ '--h': 152 } as CSSProperties}>
          {ar ? 'د' : 'SG'}
        </span>
        <span className="lm-add">
          <Plus size={18} />
        </span>
      </div>
      <div className="lm-side">
        <div className="lm-side-head">
          Night Squad <ChevronDown size={14} />
        </div>
        <div className="lm-cat">{ar ? 'معلومات' : 'INFO'}</div>
        <div className="lm-ch">
          <Megaphone size={15} /> {ar ? 'الإعلانات' : 'announcements'}
        </div>
        <div className="lm-cat">{ar ? 'القنوات النصية' : 'TEXT CHANNELS'}</div>
        <div className="lm-ch is-on">
          <Hash size={15} /> {ar ? 'عام' : 'general'}
        </div>
        <div className="lm-ch is-unread">
          <Hash size={15} /> {ar ? 'لقطات' : 'clips'}
          <i className="lm-dot" />
        </div>
        <div className="lm-ch">
          <Hash size={15} /> {ar ? 'ابحث-عن-فريق' : 'looking-for-group'}
        </div>
        <div className="lm-me">
          {av(262, 'M', 28)}
          <span>
            <b>Mujahid</b>
            <small>{ar ? 'متصل' : 'Online'}</small>
          </span>
          <Settings size={15} />
        </div>
      </div>
      <div className="lm-main">
        <div className="lm-head">
          <Hash size={17} /> <b>{ar ? 'عام' : 'general'}</b>
          <span className="lm-head-tools">
            <Pin size={15} />
            <Users size={15} />
            <AtSign size={15} />
          </span>
        </div>
        <div className="lm-msgs">
          <div className="lm-msg">
            {av(196, 'SA')}
            <div>
              <p className="lm-meta">
                <b style={{ color: '#4aa8ff' }}>Sara</b> <time>{ar ? 'اليوم 9:41 م' : 'Today at 9:41 PM'}</time>
              </p>
              <p dir="auto">Ranked tonight? I can play from 10 🎮</p>
              <p dir="auto">مين جاهز للجولة الثانية؟</p>
            </div>
          </div>
          <div className="lm-msg">
            {av(262, 'M')}
            <div>
              <p className="lm-reply" dir="auto">
                <Reply size={12} /> <b>Sara</b> Ranked tonight? I can play from 10
              </p>
              <p className="lm-meta">
                <b style={{ color: '#ff8a4c' }}>Mujahid</b> <Crown size={12} className="lm-crown" /> <time>{ar ? 'اليوم 9:42 م' : 'Today at 9:42 PM'}</time>
              </p>
              <p dir="auto">
                <span className="lm-mention">@Sara</span> {ar ? 'أنا جاهز، والفريق كامل بعد ما ينضم Omar' : "I'm in. Squad is full once Omar joins"}
              </p>
              <div className="lm-reacts">
                <span className="lm-react is-mine">🔥 4</span>
                <span className="lm-react">👍 2</span>
                <span className="lm-react lm-react-add">
                  <SmilePlus size={13} />
                </span>
              </div>
            </div>
          </div>
          <div className="lm-msg">
            {av(152, 'O')}
            <div>
              <p className="lm-meta">
                <b>Omar</b> <time>{ar ? 'اليوم 9:44 م' : 'Today at 9:44 PM'}</time>
              </p>
              <div className="lm-shot" />
            </div>
          </div>
        </div>
        <div className="lm-compose">
          <Plus size={16} />
          <span>{ar ? 'راسل #عام' : 'Message #general'}</span>
        </div>
        <div className="lm-typing">
          <span className="lm-dots">
            <i />
            <i />
            <i />
          </span>
          {ar ? 'ليلى تكتب…' : 'Layla is typing…'}
        </div>
      </div>
      <div className="lm-members">
        <div className="lm-cat">{ar ? 'المشرفون — 1' : 'MODERATORS — 1'}</div>
        <div className="lm-mem">
          {av(196, 'SA', 28)}
          <b style={{ color: '#4aa8ff' }}>Sara</b>
        </div>
        <div className="lm-cat">{ar ? 'متصل — 3' : 'ONLINE — 3'}</div>
        <div className="lm-mem">
          {av(262, 'M', 28)}
          <b>Mujahid</b>
        </div>
        <div className="lm-mem">
          {av(152, 'O', 28)}
          <b>Omar</b>
        </div>
        <div className="lm-mem">
          {av(330, 'L', 28)}
          <b>Layla</b>
        </div>
      </div>
    </div>
  );
}

function ServersPanel({ ar }: { ar: boolean }) {
  const roles: [string, string, string[]][] = [
    [ar ? 'المشرفون' : 'Moderators', '#4aa8ff', [ar ? 'إدارة الرسائل' : 'Manage messages', ar ? 'طرد الأعضاء' : 'Kick members']],
    [ar ? 'الكباتن' : 'Captains', '#3ccf8e', [ar ? 'إدارة القنوات' : 'Manage channels']],
    [ar ? 'الضيوف' : 'Guests', '#f2b84b', []],
  ];
  return (
    <div className="lm-panel lm-roles" dir={ar ? 'rtl' : 'ltr'} aria-hidden>
      <div className="lm-panel-head">{ar ? 'الأدوار' : 'Roles'}</div>
      {roles.map(([name, color, perms]) => (
        <div key={name} className="lm-role">
          <span className="lm-role-dot" style={{ background: color }} />
          <b>{name}</b>
          <span className="lm-role-perms">
            {perms.map((p) => (
              <span key={p} className="lm-chip">
                {p}
              </span>
            ))}
          </span>
        </div>
      ))}
      <div className="lm-invite">
        <span dir="ltr">vexo-3d60f.web.app/invite/aB3dE9xY</span>
        <span className="lm-copy">{ar ? 'نسخ' : 'Copy'}</span>
      </div>
    </div>
  );
}

function FriendsPanel({ ar }: { ar: boolean }) {
  const rows: [string, number, string, 'on' | 'idle' | 'off'][] = [
    ['Layla', 330, ar ? 'تلعب الآن' : 'Playing ranked', 'on'],
    ['Omar', 152, ar ? 'خامل' : 'Idle', 'idle'],
    ['Sara', 196, ar ? 'متصلة' : 'Online', 'on'],
  ];
  return (
    <div className="lm-panel" dir={ar ? 'rtl' : 'ltr'} aria-hidden>
      <div className="lm-panel-head">{ar ? 'طلب صداقة وارد' : 'Incoming friend request'}</div>
      <div className="lm-friend">
        {av(18, 'Y', 34)}
        <span className="lm-friend-text">
          <b>Yousef</b>
          <small>yousef.gg</small>
        </span>
        <span className="lm-round is-good">
          <Check size={15} />
        </span>
        <span className="lm-round is-bad">
          <X size={15} />
        </span>
      </div>
      <div className="lm-panel-head">{ar ? 'المتصلون — 3' : 'Online — 3'}</div>
      {rows.map(([n, h, s, st]) => (
        <div key={n} className="lm-friend">
          <span className={`lm-av-wrap is-${st}`}>{av(h, n[0], 34)}</span>
          <span className="lm-friend-text">
            <b>{n}</b>
            <small>{s}</small>
          </span>
        </div>
      ))}
    </div>
  );
}

export function Landing() {
  const locale = prefs.use((p) => p.locale);
  const s = useSession();
  const c: Copy = COPY[locale] ?? COPY.en;
  const ar = locale === 'ar';
  const signedIn = s.phase === 'ready';

  useEffect(() => {
    document.title = ar ? 'Vexo — دردشة جماعية للمجتمعات' : 'Vexo — Group chat for gaming crews and communities';
    return () => {
      document.title = 'Vexo';
    };
  }, [ar]);

  const primary = signedIn ? <Btn to="/channels/@me">{c.open}</Btn> : <Btn to="/register">{c.signup}</Btn>;

  return (
    <div className="landing">
      <a href="#servers" className="l-skip">
        {c.navServers}
      </a>
      <header className="l-nav">
        <div className="l-wrap l-nav-row">
          <a href="/" className="l-brand" aria-label="Vexo">
            <Logo size={28} wordmark />
          </a>
          <nav className="l-links" aria-label="Vexo">
            <a href="#servers">{c.navServers}</a>
            <a href="#messages">{c.navMessages}</a>
            <a href="#arabic">{c.navArabic}</a>
            <a href="#friends">{c.navFriends}</a>
          </nav>
          <div className="l-nav-actions">
            <button type="button" className="l-lang" onClick={() => setPref('locale', ar ? 'en' : 'ar')} lang={ar ? 'en' : 'ar'}>
              {c.lang}
            </button>
            {signedIn ? null : (
              <Btn to="/login" kind="ghost">
                {c.login}
              </Btn>
            )}
            <span className="l-nav-primary">{primary}</span>
          </div>
        </div>
      </header>

      <main>
        <section className="l-hero" data-enter>
          <div className="l-wrap l-hero-grid">
            <div className="l-hero-text">
              <h1>{c.h1}</h1>
              <p className="l-lead">{c.sub}</p>
              <div className="l-actions">
                {primary}
                {signedIn ? null : (
                  <Btn to="/login" kind="ghost">
                    {c.login}
                  </Btn>
                )}
              </div>
            </div>
            <div className="l-hero-frame">
              <AppFrame ar={ar} />
            </div>
          </div>
        </section>

        <section className="l-section" id="servers">
          <div className="l-wrap l-split">
            <div className="l-copy">
              <h2>{c.s1h}</h2>
              <p>{c.s1p}</p>
            </div>
            <div className="l-visual">
              <ServersPanel ar={ar} />
            </div>
          </div>
        </section>

        <section className="l-section l-band" id="messages">
          <div className="l-wrap l-split is-flip">
            <div className="l-copy">
              <h2>{c.s2h}</h2>
              <p>{c.s2p}</p>
            </div>
            <div className="l-visual">
              <div className="lm-panel lm-thread" dir={ar ? 'rtl' : 'ltr'} aria-hidden>
                <div className="lm-msg">
                  {av(330, 'L')}
                  <div>
                    <p className="lm-meta">
                      <b>Layla</b> <time>9:48 PM</time>
                    </p>
                    <p dir="auto">Clip from last round 👀</p>
                    <div className="lm-shot is-tall" />
                    <div className="lm-reacts">
                      <span className="lm-react is-mine">😂 6</span>
                      <span className="lm-react">🔥 3</span>
                      <span className="lm-react">🎉 2</span>
                    </div>
                  </div>
                </div>
                <div className="lm-mention-row">
                  <AtSign size={14} />
                  <span>{ar ? 'أشار إليك Omar في #لقطات' : 'Omar mentioned you in #clips'}</span>
                  <i className="lm-badge is-inline">1</i>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="l-section" id="arabic">
          <div className="l-wrap l-type">
            <div className="l-type-words" aria-hidden>
              <span lang="ar" dir="rtl">
                أهلاً
              </span>
              <span lang="en" dir="ltr">
                Hello
              </span>
            </div>
            <div className="l-copy l-type-copy">
              <h2>{c.s3h}</h2>
              <p>{c.s3p}</p>
            </div>
          </div>
        </section>

        <section className="l-section l-band" id="friends">
          <div className="l-wrap l-split">
            <div className="l-copy">
              <h2>{c.s4h}</h2>
              <p>{c.s4p}</p>
            </div>
            <div className="l-visual">
              <FriendsPanel ar={ar} />
            </div>
          </div>
        </section>

        <section className="l-close">
          <div className="l-wrap l-close-inner">
            <h2>{c.closeH}</h2>
            <p>{c.closeP}</p>
            <div className="l-actions">{primary}</div>
          </div>
        </section>
      </main>

      <footer className="l-foot">
        <div className="l-wrap l-foot-row">
          <Logo size={22} wordmark />
          <span>{c.by}</span>
          <span className="l-foot-links">
            <a href="/login" onClick={(e) => { e.preventDefault(); navigate('/login'); }}>
              {c.login}
            </a>
            <button type="button" className="l-lang" onClick={() => setPref('locale', ar ? 'en' : 'ar')}>
              {c.lang}
            </button>
          </span>
        </div>
      </footer>
    </div>
  );
}
