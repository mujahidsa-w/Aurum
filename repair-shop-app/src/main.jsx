import { render } from 'preact';
import './styles.css';
import { load } from './lib/db.js';
import { applyTheme } from './lib/theme.js';
import { isNative, inFrame } from './lib/native.js';
import { App } from './app.jsx';

const root = document.getElementById('app');

load().then((db) => {
  applyTheme(db.settings.theme);
  render(<App />, root);
});

// Offline support for the installed web app (not needed inside the Android shell).
if (!isNative && !inFrame && 'serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
