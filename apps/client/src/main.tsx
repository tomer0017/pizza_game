import './lib/strict.ts';
import '@fontsource-variable/rubik';
import './styles/base.css';
import './styles/screens.css';
import './styles/table.css';
import './styles/panels.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App.tsx';
import { Safety } from './app/Safety.tsx';
import './game/act.ts';
import './lib/friends.ts';
import { mendPictures } from './lib/art.ts';
import { enableAudio } from './lib/audio.ts';
import { finishSignIn, identify, useSession } from './lib/session.ts';
import { forgiveDoubleTaps, holdWithoutMenu } from './lib/taps.ts';
import { watchViewport } from './lib/viewport.ts';

watchViewport();
enableAudio();
mendPictures();
forgiveDoubleTaps();
holdWithoutMenu();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Safety>
      <App />
    </Safety>
  </StrictMode>,
);

void finishSignIn().then(async () => {
  if (useSession.getState().phase !== 'ready') await identify();
});

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
