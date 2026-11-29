// Applies the theme chosen in settings. "system" leaves the root untouched so
// the device (or an embedding page) decides.
let setByApp = false;

export function applyTheme(theme) {
  const root = document.documentElement;
  if (theme === 'light' || theme === 'dark') {
    root.setAttribute('data-theme', theme);
    setByApp = true;
  } else if (setByApp) {
    root.removeAttribute('data-theme');
    setByApp = false;
  }
  const attr = root.getAttribute('data-theme');
  const dark = attr ? attr === 'dark' : window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0d1418' : '#0b6e66');
}
