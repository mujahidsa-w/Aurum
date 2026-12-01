// Moderation commands typed in a room's composer: /clear 20, /lock, /timeout @sara 10m …
// Each command checks the same permission the database rules check, runs, and leaves
// a note in the room and an entry in the space's moderation log.
import { copyText } from '../components/ui';
import { banMember, getOrCreateInvite, kickMember, logMod, purgeMessages, setMemberNick, setMemberRoles, setRoomLocked, setSlowmode, setTopic, timeoutMember, unbanByUsername } from '../data/api';
import { permsFor } from '../data/hooks';
import type { Channel, ChatTarget, Member, Perm, Server, UserProfile } from '../data/types';
import { t, type Key } from '../lib/i18n';
import { publicOrigin } from '../lib/native';

export interface CommandEnv {
  server: Server;
  me: string;
  member: Member | null;
  room: Channel | null;
  target: ChatTarget;
  people: { uid: string; user: UserProfile | null | undefined; name: string; member?: Member }[];
}

interface Command {
  name: string;
  /** What to type after the name, e.g. "@user 10m reason". */
  usage: Key | null;
  desc: Key;
  perm: Perm | null;
  /** Runs it; returns what to tell you (a toast). */
  run: (env: CommandEnv, args: string) => Promise<string>;
}

class CommandError extends Error {}
const fail = (key: Key, vars?: Record<string, string | number>): never => {
  throw new CommandError(t(key, vars));
};

/** "10", "30s", "5m", "2h", "1d" → seconds. "off" → 0. */
export function parseDuration(text: string, unit: 's' | 'm' = 's') {
  const m = text.trim().toLowerCase().match(/^(\d+(?:\.\d+)?)\s*(s|sec|m|min|h|hr|d|day)?$/);
  if (!m) return text.trim().toLowerCase() === 'off' ? 0 : null;
  const n = Number(m[1]);
  const u = (m[2] ?? unit)[0];
  return Math.round(n * (u === 'd' ? 86400 : u === 'h' ? 3600 : u === 'm' ? 60 : 1));
}

/** The person named by "@username", a display name, or a mention. */
function findPerson(env: CommandEnv, token: string | undefined) {
  if (!token) return fail('cmd.err.who');
  const id = token.match(/^<@([A-Za-z0-9]+)>$/)?.[1];
  const name = token.replace(/^@/, '').toLowerCase();
  const p = env.people.find((x) => x.uid === id || x.user?.username.toLowerCase() === name || x.name.toLowerCase() === name);
  if (!p) return fail('cmd.err.notFound', { name: token });
  if (p.uid === env.me) return fail('cmd.err.self');
  if (p.uid === env.server.ownerId) return fail('cmd.err.owner');
  return p;
}
const split = (args: string) => {
  const parts = args.trim().split(/\s+/).filter(Boolean);
  return { first: parts[0], rest: parts.slice(1).join(' ') };
};
const roomOnly = (env: CommandEnv) => {
  if (env.target.kind !== 'channel' || !env.room) fail('cmd.err.roomOnly');
  return env.room!;
};

export const COMMANDS: Command[] = [
  {
    name: 'clear',
    usage: 'cmd.clear.usage',
    desc: 'cmd.clear.desc',
    perm: 'manageMessages',
    run: async (env, args) => {
      const n = Number(args.trim());
      if (!Number.isInteger(n) || n < 1 || n > 100) fail('cmd.err.count');
      const done = await purgeMessages(env.target, n);
      return t('cmd.clear.done', { n: done });
    },
  },
  {
    name: 'lock',
    usage: null,
    desc: 'cmd.lock.desc',
    perm: 'manageChannels',
    run: async (env) => {
      if (roomOnly(env).locked) fail('cmd.err.already');
      await setRoomLocked(env.target, true);
      return t('cmd.lock.done');
    },
  },
  {
    name: 'unlock',
    usage: null,
    desc: 'cmd.unlock.desc',
    perm: 'manageChannels',
    run: async (env) => {
      if (!roomOnly(env).locked) fail('cmd.err.notLocked');
      await setRoomLocked(env.target, false);
      return t('cmd.unlock.done');
    },
  },
  {
    name: 'slowmode',
    usage: 'cmd.slowmode.usage',
    desc: 'cmd.slowmode.desc',
    perm: 'manageChannels',
    run: async (env, args) => {
      roomOnly(env);
      const secs = parseDuration(args || 'off');
      if (secs === null || secs > 21600) fail('cmd.err.duration');
      await setSlowmode(env.target, secs!);
      return secs ? t('cmd.slowmode.done', { time: formatSeconds(secs!) }) : t('cmd.slowmode.off');
    },
  },
  {
    name: 'topic',
    usage: 'cmd.topic.usage',
    desc: 'cmd.topic.desc',
    perm: 'manageChannels',
    run: async (env, args) => {
      roomOnly(env);
      await setTopic(env.target, args.trim());
      return t('cmd.topic.done');
    },
  },
  {
    name: 'kick',
    usage: 'cmd.user.reason',
    desc: 'cmd.kick.desc',
    perm: 'kick',
    run: async (env, args) => {
      const { first, rest } = split(args);
      const p = findPerson(env, first);
      await kickMember(env.server.id, p.uid);
      await logMod(env.target, env.server.id, { a: 'kick', u: p.uid, n: p.name, v: rest.slice(0, 200) });
      return t('cmd.kick.done', { name: p.name });
    },
  },
  {
    name: 'ban',
    usage: 'cmd.user.reason',
    desc: 'cmd.ban.desc',
    perm: 'ban',
    run: async (env, args) => {
      const { first, rest } = split(args);
      const p = findPerson(env, first);
      await banMember(env.server.id, p.uid, rest);
      await logMod(env.target, env.server.id, { a: 'ban', u: p.uid, n: p.name, v: rest.slice(0, 200) });
      return t('cmd.ban.done', { name: p.name });
    },
  },
  {
    name: 'unban',
    usage: 'cmd.unban.usage',
    desc: 'cmd.unban.desc',
    perm: 'ban',
    run: async (env, args) => {
      const name = args.trim().replace(/^@/, '');
      if (!name) fail('cmd.err.who');
      const uid = await unbanByUsername(env.server.id, name).catch(() => fail('cmd.err.notFound', { name }));
      await logMod(env.target, env.server.id, { a: 'unban', u: uid as string, n: name });
      return t('cmd.unban.done', { name });
    },
  },
  {
    name: 'timeout',
    usage: 'cmd.timeout.usage',
    desc: 'cmd.timeout.desc',
    perm: 'kick',
    run: async (env, args) => {
      const parts = args.trim().split(/\s+/);
      const p = findPerson(env, parts[0]);
      const secs = parseDuration(parts[1] ?? '10m', 'm');
      if (!secs || secs > 28 * 86400) fail('cmd.err.duration');
      await timeoutMember(env.server.id, p.uid, p.name, Math.ceil(secs! / 60), env.target, parts.slice(2).join(' '));
      return t('cmd.timeout.done', { name: p.name, time: formatSeconds(secs!) });
    },
  },
  {
    name: 'untimeout',
    usage: 'cmd.user',
    desc: 'cmd.untimeout.desc',
    perm: 'kick',
    run: async (env, args) => {
      const p = findPerson(env, split(args).first);
      await timeoutMember(env.server.id, p.uid, p.name, 0, env.target);
      return t('cmd.untimeout.done', { name: p.name });
    },
  },
  {
    name: 'nick',
    usage: 'cmd.nick.usage',
    desc: 'cmd.nick.desc',
    perm: 'manageRoles',
    run: async (env, args) => {
      const { first, rest } = split(args);
      const p = findPerson(env, first);
      const nick = rest.trim().toLowerCase() === 'reset' ? '' : rest.trim();
      await setMemberNick(env.server.id, p.uid, p.name, nick, env.target);
      return nick ? t('cmd.nick.done', { name: p.name, nick }) : t('cmd.nick.reset', { name: p.name });
    },
  },
  {
    name: 'role',
    usage: 'cmd.role.usage',
    desc: 'cmd.role.desc',
    perm: 'manageRoles',
    run: async (env, args) => {
      const { first, rest } = split(args);
      const p = findPerson(env, first);
      const want = rest.trim().toLowerCase();
      const entry = Object.entries(env.server.roles).find(([, r]) => r.name.toLowerCase() === want);
      if (!entry) fail('cmd.err.role', { name: rest.trim() });
      const [rid, role] = entry!;
      const current = p.member?.roles ?? [];
      const has = current.includes(rid);
      await setMemberRoles(env.server.id, p.uid, has ? current.filter((x) => x !== rid) : [...current, rid]);
      await logMod(env.target, env.server.id, { a: has ? 'unrole' : 'role', u: p.uid, n: p.name, v: role.name });
      return has ? t('cmd.role.removed', { name: p.name, role: role.name }) : t('cmd.role.added', { name: p.name, role: role.name });
    },
  },
  {
    name: 'invite',
    usage: null,
    desc: 'cmd.invite.desc',
    perm: null,
    run: async (env) => {
      const code = await getOrCreateInvite(env.server.id);
      copyText(`${publicOrigin()}/invite/${code}`);
      return t('cmd.invite.done');
    },
  },
  {
    name: 'help',
    usage: null,
    desc: 'cmd.help.desc',
    perm: null,
    run: async () => t('cmd.help.done'),
  },
];

export const canUse = (env: CommandEnv, c: Command) => !c.perm || permsFor(env.server, env.member, env.me).has(c.perm);

/** Commands you may use whose name starts with this. */
export function commandsFor(env: CommandEnv, prefix: string) {
  return COMMANDS.filter((c) => c.name.startsWith(prefix.toLowerCase()) && canUse(env, c));
}

export function usageOf(c: Command) {
  return `/${c.name}${c.usage ? ` ${t(c.usage)}` : ''}`;
}

/** Run "/name args". Returns the message to show, or throws with one. */
export async function runCommand(env: CommandEnv, text: string) {
  const m = text.match(/^\/(\S+)\s*([\s\S]*)$/);
  const c = m ? COMMANDS.find((x) => x.name === m[1].toLowerCase()) : null;
  if (!c) throw new CommandError(t('cmd.err.unknown'));
  if (!canUse(env, c)) throw new CommandError(t('cmd.err.perm'));
  return c.run(env, m![2]);
}
export const isCommandError = (e: unknown): e is Error => e instanceof CommandError;

export function formatSeconds(secs: number) {
  if (secs % 86400 === 0) return t('dur.d', { n: secs / 86400 });
  if (secs % 3600 === 0) return t('dur.h', { n: secs / 3600 });
  if (secs % 60 === 0) return t('dur.m', { n: secs / 60 });
  return t('dur.s', { n: secs });
}
