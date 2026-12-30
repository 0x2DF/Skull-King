import { loadVeryHard } from '@skull-king/bots';
import veryHardUrl from '@skull-king/bots/very-hard.bot?url';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '../App.tsx';
import { HowToPlay } from '../components/HowToPlay.tsx';
import { useStore } from '../state/store.ts';
import '../styles.css';
import { LocalGame } from './LocalGame.ts';

// The Room lets the page breathe between bot moves with Node's setImmediate.
globalThis.setImmediate ??= ((fn: () => void) => setTimeout(fn)) as unknown as typeof setImmediate;

/** The app's menu opens the same page for its How to play button. */
const lesson = location.hash === '#how-to-play';

if (!lesson) {
  // The Very hard bot's weights: a browser can't read them off the disk as the server does.
  void fetch(veryHardUrl)
    .then((r) => r.arrayBuffer())
    .then(loadVeryHard);

  const name = localStorage.getItem('sk:name') || 'Captain';
  useStore.setState({ solo: true });
  useStore.getState().connect((handlers) => new LocalGame(handlers, name));

  // Leaving the app (or turning the screen off) pauses; coming back waits for Resume.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) useStore.getState().setPaused(true);
  });
}

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    {lesson ? (
      // The app watches for this address and closes the screen.
      <HowToPlay onClose={() => location.assign('skullking://menu')} />
    ) : (
      <App />
    )}
  </StrictMode>,
);
