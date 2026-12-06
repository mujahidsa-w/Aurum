// Big files (over 700 KB) go to the file store behind the push sender, in parts, with progress.
// The server decides the limit: 300 MB, or 1 GB with VIBE Premium.
import { auth } from '../firebase';
import { PUSH_URL } from './push';
import { createStore } from './store';

/** 0..1 while a big file is going up (null when nothing is). */
export const uploadProgress$ = createStore<number | null>(null);

/** Attachment ids for stored files start with this; the rest is the key with / as ~. */
export const BIG_PREFIX = 'r2~';
export const bigUrl = (id: string) => `${PUSH_URL}/files/v/${id.slice(BIG_PREFIX.length).replace(/~/g, '/')}`;
export const canUploadBig = () => !!PUSH_URL;

export async function uploadBig(file: File, onProgress?: (p: number) => void): Promise<string> {
  const token = await auth.currentUser?.getIdToken();
  if (!token || !PUSH_URL) throw new Error('not-ready');
  const call = async (path: string, body: unknown) => {
    const r = await fetch(`${PUSH_URL}${path}`, { method: 'POST', body: JSON.stringify(body), headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `upload ${r.status}`);
    return j;
  };
  const start = await call('/files/upload/start', { type: file.type || 'application/octet-stream', size: file.size, name: file.name });
  const partSize: number = start.partSize;
  const parts: { partNumber: number; etag: string }[] = [];
  let sent = 0;
  for (let n = 1, at = 0; at < file.size; n++, at += partSize) {
    const blob = file.slice(at, Math.min(file.size, at + partSize));
    const part = await new Promise<{ partNumber: number; etag: string }>((ok, fail) => {
      const x = new XMLHttpRequest();
      x.open('PUT', `${PUSH_URL}/files/upload/part?key=${encodeURIComponent(start.key)}&uploadId=${encodeURIComponent(start.uploadId)}&n=${n}`);
      x.setRequestHeader('Authorization', `Bearer ${token}`);
      x.upload.onprogress = (e) => onProgress?.((sent + e.loaded) / file.size);
      x.onload = () => {
        try {
          const j = JSON.parse(x.responseText);
          if (x.status === 200 && j.etag) ok(j);
          else fail(new Error(j.error || `upload ${x.status}`));
        } catch {
          fail(new Error(`upload ${x.status}`));
        }
      };
      x.onerror = () => fail(new Error('network'));
      x.send(blob);
    });
    sent += blob.size;
    parts.push(part);
  }
  const { key } = await call('/files/upload/done', { key: start.key, uploadId: start.uploadId, parts });
  return BIG_PREFIX + String(key).replace(/\//g, '~');
}
