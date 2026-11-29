const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';

export function randomId(len = 10) {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  let out = '';
  for (const b of bytes) out += ALPHA[b % ALPHA.length];
  return out;
}

export function dmIdFor(a: string, b: string) {
  return [a, b].sort().join('_');
}

export const USERNAME_RE = /^[a-z0-9_.]{2,32}$/;

export function normalizeUsername(v: string) {
  return v.trim().toLowerCase().replace(/\s+/g, '_');
}
