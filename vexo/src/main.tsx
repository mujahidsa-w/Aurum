import { installTapSounds } from './lib/sfx';
import '@fontsource-variable/readex-pro';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/base.css';
import './styles/ui.css';
import './styles/app.css';
import './styles/auth.css';
import './styles/landing.css';
import { App } from './app/App';
import { applyPrefs, prefs } from './lib/prefs';

applyPrefs(prefs.get());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

installTapSounds();
