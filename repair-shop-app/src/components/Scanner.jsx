import { useEffect, useRef, useState } from 'preact/hooks';
import { Sheet } from './ui.jsx';
import { inFrame } from '../lib/native.js';

// Camera barcode / QR scanning via the browser's BarcodeDetector.
// USB and Bluetooth scanners type into the search fields directly, so they need nothing here.
export const canScan = typeof window !== 'undefined' && 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia && !inFrame;

export function Scanner({ open, onClose, onResult, title = 'مسح الباركود' }) {
  const video = useRef();
  const [err, setErr] = useState('');
  const [manual, setManual] = useState('');

  useEffect(() => {
    if (!open) return;
    setErr('');
    setManual('');
    let stream;
    let stop = false;
    let detector;
    (async () => {
      try {
        detector = new window.BarcodeDetector();
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (stop) return;
        video.current.srcObject = stream;
        await video.current.play();
        const tick = async () => {
          if (stop) return;
          try {
            const codes = await detector.detect(video.current);
            if (codes.length) {
              stop = true;
              navigator.vibrate?.(60);
              onResult(codes[0].rawValue);
              return;
            }
          } catch {}
          setTimeout(tick, 180);
        };
        tick();
      } catch (e) {
        setErr('تعذر تشغيل الكاميرا. اسمح بالوصول للكاميرا أو اكتب الرمز يدوياً.');
      }
    })();
    return () => {
      stop = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [open]);

  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <div class="scanner">
        <video ref={video} playsInline muted />
        <div class="scanner-frame" />
      </div>
      {err && <p class="err-text">{err}</p>}
      <form
        class="row"
        onSubmit={(e) => {
          e.preventDefault();
          if (manual.trim()) onResult(manual.trim());
        }}
      >
        <input id="scan-manual" class="input" dir="ltr" placeholder="أو اكتب الرمز" value={manual} onInput={(e) => setManual(e.currentTarget.value)} />
        <button class="btn primary">بحث</button>
      </form>
    </Sheet>
  );
}
