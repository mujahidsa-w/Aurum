import type { Key } from './i18n';

export interface Emoji {
  e: string;
  n: string; // primary shortcode
  k: string; // extra search words
}

const RAW: Record<string, string> = {
  people:
    '😀 grinning|😃 smiley happy|😄 smile|😁 grin|😆 laughing|😅 sweat_smile|🤣 rofl|😂 joy tears|🙂 slight_smile|🙃 upside_down|😉 wink|😊 blush|😇 innocent halo|🥰 smiling_hearts love|😍 heart_eyes|🤩 star_struck|😘 kissing_heart|😋 yum|😛 tongue|😜 stuck_out_tongue_winking|🤪 zany|😝 squint_tongue|🤑 money_mouth|🤗 hugging|🤭 hand_over_mouth|🤫 shush|🤔 thinking|🤐 zipper_mouth|🤨 raised_eyebrow|😐 neutral|😑 expressionless|😶 no_mouth|😏 smirk|😒 unamused|🙄 eye_roll|😬 grimacing|😌 relieved|😔 pensive|😪 sleepy|🤤 drooling|😴 sleeping|😷 mask|🤒 thermometer sick|🤕 head_bandage|🤢 nauseated|🤮 vomiting|🥵 hot|🥶 cold|🥴 woozy|😵 dizzy|🤯 exploding_head mind_blown|🤠 cowboy|🥳 partying party|😎 sunglasses cool|🤓 nerd|🧐 monocle|😕 confused|😟 worried|🙁 slight_frown|😮 open_mouth|😯 hushed|😲 astonished|😳 flushed|🥺 pleading|😦 frowning|😧 anguished|😨 fearful|😰 cold_sweat|😥 sad_relieved|😢 cry|😭 sob|😱 scream|😖 confounded|😣 persevere|😞 disappointed|😓 sweat|😩 weary|😫 tired|🥱 yawning|😤 triumph|😡 rage|😠 angry|🤬 cursing|😈 smiling_imp|👿 imp|💀 skull dead|💩 poop|🤡 clown|👻 ghost|👽 alien|🤖 robot|😺 smiley_cat|😹 joy_cat|😻 heart_eyes_cat|🙈 see_no_evil|🙉 hear_no_evil|🙊 speak_no_evil|👋 wave hello|🤚 raised_back_of_hand|✋ raised_hand|🖖 vulcan|👌 ok_hand|🤌 pinched_fingers|🤏 pinching|✌️ v peace|🤞 crossed_fingers|🤟 love_you|🤘 metal|🤙 call_me|👈 point_left|👉 point_right|👆 point_up|👇 point_down|👍 thumbsup +1 like yes|👎 thumbsdown -1 no|✊ fist|👊 punch|👏 clap|🙌 raised_hands|👐 open_hands|🤲 palms_up|🤝 handshake|🙏 pray thanks please|💪 muscle strong|👀 eyes|👁️ eye|🧠 brain|🫶 heart_hands|💅 nail_care|🙋 raising_hand|🤷 shrug|🤦 facepalm|🙇 bow|💁 tipping_hand|🧑‍💻 technologist coder|🥷 ninja|🧙 mage wizard|👑 crown king',
  nature:
    '🐶 dog|🐱 cat|🐭 mouse|🐹 hamster|🐰 rabbit|🦊 fox|🐻 bear|🐼 panda|🐨 koala|🐯 tiger|🦁 lion|🐮 cow|🐷 pig|🐸 frog|🐵 monkey|🐔 chicken|🐧 penguin|🐦 bird|🦅 eagle|🦉 owl|🦇 bat|🐺 wolf|🐴 horse|🦄 unicorn|🐝 bee|🦋 butterfly|🐌 snail|🐞 ladybug|🐢 turtle|🐍 snake|🦖 t_rex dinosaur|🐙 octopus|🦑 squid|🐬 dolphin|🐳 whale|🦈 shark|🐪 camel|🦒 giraffe|🐘 elephant|🌵 cactus|🌲 evergreen tree|🌴 palm_tree|🌱 seedling|🌿 herb|🍀 four_leaf_clover luck|🍁 maple_leaf|🍂 fallen_leaf|🌷 tulip|🌹 rose|🌻 sunflower|🌸 cherry_blossom|💐 bouquet|🌙 crescent_moon ramadan|⭐ star|🌟 star2 glowing|✨ sparkles|⚡ zap lightning|🔥 fire lit|🌈 rainbow|☀️ sunny sun|⛅ partly_sunny|☁️ cloud|🌧️ rain|⛈️ thunder|❄️ snowflake|☃️ snowman|🌊 ocean wave|💧 droplet|🌍 earth_africa globe|🌙 moon',
  food:
    '🍏 green_apple|🍎 apple|🍐 pear|🍊 orange|🍋 lemon|🍌 banana|🍉 watermelon|🍇 grapes|🍓 strawberry|🫐 blueberries|🍒 cherries|🍑 peach|🥭 mango|🍍 pineapple|🥥 coconut|🥝 kiwi|🍅 tomato|🥑 avocado|🌶️ hot_pepper|🌽 corn|🥕 carrot|🥔 potato|🥐 croissant|🍞 bread|🧀 cheese|🥚 egg|🍳 cooking|🥞 pancakes|🧇 waffle|🥓 bacon|🍗 poultry_leg|🍖 meat|🌭 hotdog|🍔 burger|🍟 fries|🍕 pizza|🥪 sandwich|🌮 taco|🌯 burrito|🥙 falafel shawarma|🧆 falafel|🥗 salad|🍝 spaghetti|🍜 ramen|🍲 stew|🍣 sushi|🍱 bento|🥟 dumpling|🍤 shrimp|🍚 rice|🍦 icecream|🍩 doughnut|🍪 cookie|🎂 birthday cake|🍰 cake|🧁 cupcake|🍫 chocolate|🍬 candy|🍭 lollipop|🍯 honey|☕ coffee|🍵 tea|🧃 juice|🥤 cup_with_straw soda|🧋 bubble_tea|🧉 mate|🥛 milk|🍷 wine|🍺 beer|🧊 ice',
  activity:
    '⚽ soccer football|🏀 basketball|🏈 american_football|⚾ baseball|🎾 tennis|🏐 volleyball|🏉 rugby|🎱 8ball|🏓 ping_pong|🏸 badminton|🥊 boxing|🥋 martial_arts|⛳ golf|🏹 bow_and_arrow|🎣 fishing|🛹 skateboard|⛸️ ice_skate|🎿 ski|🏂 snowboarder|🏋️ weight_lifting|🤸 cartwheel|🏆 trophy|🥇 first_place gold|🥈 second_place|🥉 third_place|🏅 medal|🎖️ military_medal|🎗️ reminder_ribbon|🎫 ticket|🎪 circus|🎭 performing_arts|🎨 art|🎬 clapper movie|🎤 microphone|🎧 headphones|🎼 music_score|🎹 piano|🥁 drum|🎷 saxophone|🎺 trumpet|🎸 guitar|🎻 violin|🎲 game_die|♟️ chess|🎯 dart bullseye|🎳 bowling|🎮 video_game controller|🕹️ joystick|🧩 jigsaw puzzle|🎉 tada party|🎊 confetti|🎈 balloon|🎁 gift|🪅 pinata',
  travel:
    '🚗 car|🚕 taxi|🚌 bus|🏎️ race_car|🚓 police_car|🚑 ambulance|🚒 fire_engine|🚚 truck|🚲 bike|🛵 scooter|🏍️ motorcycle|🚨 rotating_light|🚄 train|✈️ airplane|🛫 departure|🛬 arrival|🚀 rocket|🛸 ufo|🚁 helicopter|⛵ sailboat|🚤 speedboat|🚢 ship|⚓ anchor|🗺️ map|🧭 compass|🏔️ mountain_snow|⛰️ mountain|🌋 volcano|🏕️ camping|🏖️ beach|🏜️ desert|🏝️ island|🏟️ stadium|🏛️ classical_building|🏠 house home|🏡 house_garden|🏢 office|🏥 hospital|🏫 school|🕌 mosque|🕋 kaaba|⛪ church|🗼 tokyo_tower|🗽 statue_of_liberty|🎡 ferris_wheel|🎢 roller_coaster|🌃 night_city|🌆 city_dusk|🌇 sunset|🌉 bridge_night|🌌 milky_way',
  objects:
    '⌚ watch|📱 iphone phone|💻 laptop|⌨️ keyboard|🖥️ desktop|🖨️ printer|🖱️ mouse_computer|💾 floppy_disk|💿 cd|📷 camera|📸 camera_flash|🎥 movie_camera|📺 tv|📻 radio|🎙️ studio_microphone|⏰ alarm_clock|⌛ hourglass|🔋 battery|🔌 electric_plug|💡 bulb idea|🔦 flashlight|🕯️ candle|🧯 fire_extinguisher|💸 money_wings|💵 dollar|💰 moneybag|💳 credit_card|💎 gem diamond|🔧 wrench|🔨 hammer|🛠️ tools|⚙️ gear|🧲 magnet|🔫 water_gun|💣 bomb|🔪 knife|🗡️ dagger|⚔️ crossed_swords|🛡️ shield|🔮 crystal_ball|💊 pill|💉 syringe|🧬 dna|🔭 telescope|🔬 microscope|🧹 broom|🧸 teddy_bear|🛒 shopping_cart|🎀 ribbon|📦 package|📫 mailbox|✉️ envelope|📝 memo note|📚 books|📖 book|🔖 bookmark|📎 paperclip|📌 pushpin|📍 round_pushpin|✂️ scissors|🔒 lock|🔓 unlock|🔑 key|🗝️ old_key|📅 calendar|📈 chart_up|📉 chart_down|📊 bar_chart|🔔 bell|🔕 no_bell|📣 mega|📢 loudspeaker',
  symbols:
    '❤️ heart love|🧡 orange_heart|💛 yellow_heart|💚 green_heart|💙 blue_heart|💜 purple_heart|🖤 black_heart|🤍 white_heart|🤎 brown_heart|💔 broken_heart|❣️ heart_exclamation|💕 two_hearts|💞 revolving_hearts|💓 heartbeat|💗 heartpulse|💖 sparkling_heart|💘 cupid|💝 gift_heart|💯 100 hundred|💢 anger|💥 boom|💫 dizzy_star|💦 sweat_drops|💨 dash|🕳️ hole|💬 speech_balloon|💭 thought_balloon|💤 zzz|✅ white_check_mark done|☑️ ballot_box_with_check|✔️ heavy_check_mark|❌ x cross|❎ negative_cross|➕ plus|➖ minus|➗ divide|❓ question|❔ grey_question|❗ exclamation|‼️ bangbang|⁉️ interrobang|⚠️ warning|🚫 no_entry_sign|⛔ no_entry|🔞 underage|📛 name_badge|♻️ recycle|🔆 high_brightness|🔅 low_brightness|🆗 ok|🆕 new|🆒 cool_button|🆓 free|🔝 top|🔜 soon|🔴 red_circle|🟠 orange_circle|🟡 yellow_circle|🟢 green_circle|🔵 blue_circle|🟣 purple_circle|⚫ black_circle|⚪ white_circle|🔺 red_triangle|🔻 red_triangle_down|🔷 large_blue_diamond|▶️ arrow_forward play|⏸️ pause|⏹️ stop|⏺️ record|⏭️ next_track|⏮️ previous_track|🔀 shuffle|🔁 repeat|🔂 repeat_one|⬆️ arrow_up|⬇️ arrow_down|⬅️ arrow_left|➡️ arrow_right|↩️ leftwards_arrow|🔃 clockwise|☪️ star_and_crescent|☮️ peace_symbol|♾️ infinity|©️ copyright|®️ registered|™️ tm',
};

export const CATEGORIES: { id: string; label: Key; icon: string }[] = [
  { id: 'people', label: 'emo.people', icon: '😀' },
  { id: 'nature', label: 'emo.nature', icon: '🌿' },
  { id: 'food', label: 'emo.food', icon: '🍕' },
  { id: 'activity', label: 'emo.activity', icon: '🎮' },
  { id: 'travel', label: 'emo.travel', icon: '🚀' },
  { id: 'objects', label: 'emo.objects', icon: '💡' },
  { id: 'symbols', label: 'emo.symbols', icon: '❤️' },
];

export const EMOJI: Record<string, Emoji[]> = {};
export const BY_CODE = new Map<string, string>();
const seen = new Set<string>();

for (const cat of Object.keys(RAW)) {
  EMOJI[cat] = [];
  for (const item of RAW[cat].split('|')) {
    const [e, n, ...rest] = item.trim().split(' ');
    if (!e || !n) continue;
    if (!BY_CODE.has(n)) BY_CODE.set(n, e);
    for (const alias of rest) if (/^[a-z0-9_+-]+$/.test(alias) && !BY_CODE.has(alias)) BY_CODE.set(alias, e);
    if (seen.has(e)) continue;
    seen.add(e);
    EMOJI[cat].push({ e, n, k: rest.join(' ') });
  }
}

export const ALL_EMOJI: Emoji[] = Object.values(EMOJI).flat();

export function searchEmoji(q: string, limit = 60): Emoji[] {
  const s = q.toLowerCase().replace(/^:/, '');
  if (!s) return [];
  const starts: Emoji[] = [];
  const contains: Emoji[] = [];
  for (const em of ALL_EMOJI) {
    if (em.n.startsWith(s)) starts.push(em);
    else if (em.n.includes(s) || em.k.includes(s)) contains.push(em);
  }
  return [...starts, ...contains].slice(0, limit);
}

/** Replace :shortcodes: with emoji characters. */
export function replaceShortcodes(text: string) {
  return text.replace(/:([a-z0-9_+-]{2,32}):/g, (m, code) => BY_CODE.get(code) ?? m);
}

const RECENT_KEY = 'vexo:recentEmoji';
export function getRecent(): string[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]').slice(0, 24);
  } catch {
    return [];
  }
}
export function pushRecent(e: string) {
  try {
    const list = [e, ...getRecent().filter((x) => x !== e)].slice(0, 24);
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}

export const QUICK_REACTIONS = ['👍', '❤️', '😂', '🔥', '😮', '🙏'];

/** True when the message is only 1–27 emoji (rendered large, like Discord's jumbo emoji). */
export function isEmojiOnly(text: string) {
  const t = text.trim();
  if (!t || t.length > 60) return false;
  return /^(?:\p{Extended_Pictographic}|\p{Emoji_Component}|‍|️|\s)+$/u.test(t) && /\p{Extended_Pictographic}/u.test(t);
}
