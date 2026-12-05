// Make a phone video small before it is uploaded, the way short-video apps do: play it once
// into a canvas at up to 720p (with its sound routed silently into the recorder) and record
// that at about 2.5 Mbit/s. It takes as long as the video. Returns null when the browser
// cannot do it or the result is not smaller, and the original is uploaded instead.

const pickType = () => {
  if (typeof MediaRecorder === 'undefined') return null;
  for (const t of ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']) {
    if (MediaRecorder.isTypeSupported(t)) return t;
  }
  return null;
};

export async function compressVideo(file: File, onProgress?: (p: number) => void, maxSide = 1280): Promise<File | null> {
  const type = pickType();
  const canvasOk = typeof HTMLCanvasElement !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype;
  if (!type || !canvasOk) return null;
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.src = url;
  video.playsInline = true;
  video.preload = 'auto';
  let ctx: AudioContext | null = null;
  try {
    await new Promise<void>((ok, fail) => {
      video.onloadedmetadata = () => ok();
      video.onerror = () => fail(new Error('unreadable'));
    });
    const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
    const w = Math.max(2, Math.round((video.videoWidth * scale) / 2) * 2);
    const h = Math.max(2, Math.round((video.videoHeight * scale) / 2) * 2);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext('2d');
    if (!g) return null;
    const stream = canvas.captureStream(30);
    // The sound goes into the recording, not out of the speakers.
    try {
      ctx = new AudioContext();
      const src = ctx.createMediaElementSource(video);
      const dest = ctx.createMediaStreamDestination();
      src.connect(dest);
      dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
    } catch {
      video.muted = true;
    }
    const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 2_500_000, audioBitsPerSecond: 128_000 });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const done = new Promise<void>((ok) => (rec.onstop = () => ok()));
    let raf = 0;
    const draw = () => {
      g.drawImage(video, 0, 0, w, h);
      if (video.duration) onProgress?.(Math.min(1, video.currentTime / video.duration));
      if (!video.ended) raf = requestAnimationFrame(draw);
    };
    rec.start(1000);
    await ctx?.resume().catch(() => {});
    await video.play();
    draw();
    await new Promise<void>((ok) => (video.onended = () => ok()));
    cancelAnimationFrame(raf);
    rec.stop();
    await done;
    const out = new Blob(chunks, { type: type.split(';')[0] });
    if (!out.size || out.size >= file.size * 0.9) return null;
    const ext = out.type === 'video/mp4' ? 'mp4' : 'webm';
    return new File([out], file.name.replace(/\.[^.]+$/, '') + `.${ext}`, { type: out.type });
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
    ctx?.close().catch(() => {});
    video.removeAttribute('src');
  }
}
