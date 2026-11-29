/** Read an image file, scale it down and re-encode it so it fits inside a Firestore document. */
export async function compressImage(
  file: Blob,
  opts: { max: number; quality?: number; maxBytes: number; square?: boolean },
): Promise<{ dataUrl: string; width: number; height: number; bytes: number }> {
  const bitmap = await createImageBitmap(file);
  let { width, height } = bitmap;
  let sx = 0;
  let sy = 0;
  let sw = width;
  let sh = height;
  if (opts.square) {
    const side = Math.min(width, height);
    sx = (width - side) / 2;
    sy = (height - side) / 2;
    sw = sh = side;
    width = height = side;
  }
  const scale = Math.min(1, opts.max / Math.max(width, height));
  let w = Math.max(1, Math.round(width * scale));
  let h = Math.max(1, Math.round(height * scale));
  let quality = opts.quality ?? 0.86;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  for (let attempt = 0; attempt < 8; attempt++) {
    canvas.width = w;
    canvas.height = h;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, w, h);
    const dataUrl = canvas.toDataURL('image/webp', quality);
    const bytes = Math.round((dataUrl.length - dataUrl.indexOf(',') - 1) * 0.75);
    if (bytes <= opts.maxBytes || attempt === 7) {
      bitmap.close();
      return { dataUrl, width: w, height: h, bytes };
    }
    if (quality > 0.6) quality -= 0.1;
    else {
      w = Math.round(w * 0.8);
      h = Math.round(h * 0.8);
    }
  }
  throw new Error('compress failed');
}

export function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
