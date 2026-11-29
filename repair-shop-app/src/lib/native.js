import { Capacitor, registerPlugin } from '@capacitor/core';

// Bridges to the Android app (Capacitor). In a browser these are unused and the
// web fallbacks below take over.
export const isNative = Capacitor.isNativePlatform();
export const inFrame = (() => {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
})();

const Printer = registerPlugin('Printer');
const Share = registerPlugin('Share');
const Filesystem = registerPlugin('Filesystem');
const AppPlugin = registerPlugin('App');

// Printing is unavailable when the app runs embedded in another page.
export const canPrint = isNative || !inFrame;

export async function printHtml(html, name = 'receipt') {
  if (isNative) {
    await Printer.print({ html, name });
    return;
  }
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;left:0;bottom:0;';
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  doc.open();
  doc.write(html);
  doc.close();
  await new Promise((r) => setTimeout(r, 350));
  try {
    await doc.fonts?.ready;
  } catch {}
  frame.contentWindow.focus();
  frame.contentWindow.print();
  setTimeout(() => frame.remove(), 60000);
}

// Save a text file: Android shares it (Drive, WhatsApp, Files...), browsers download it.
export async function saveTextFile(filename, text, mime = 'application/json') {
  if (isNative) {
    const res = await Filesystem.writeFile({ path: filename, data: text, directory: 'CACHE', encoding: 'utf8' });
    await Share.share({ title: filename, files: [res.uri], dialogTitle: 'حفظ النسخة الاحتياطية' });
    return 'shared';
  }
  if (inFrame) {
    // Embedded previews cannot download files; hand the backup over through the clipboard.
    await navigator.clipboard.writeText(text);
    return 'copied';
  }
  const blob = new Blob([text], { type: mime });
  const file = typeof File !== 'undefined' ? new File([blob], filename, { type: mime }) : null;
  if (file && navigator.canShare?.({ files: [file] }) && /Android|iPhone|iPad/i.test(navigator.userAgent)) {
    try {
      await navigator.share({ files: [file], title: filename });
      return 'shared';
    } catch (e) {
      if (e?.name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return 'downloaded';
}

export function onBackButton(handler) {
  if (!isNative) return () => {};
  let sub;
  AppPlugin.addListener('backButton', handler).then((s) => (sub = s));
  return () => sub?.remove();
}

export function exitApp() {
  if (isNative) AppPlugin.exitApp();
}

export function openExternal(url) {
  const w = window.open(url, '_blank', 'noopener');
  if (!w && !isNative) location.href = url;
}
