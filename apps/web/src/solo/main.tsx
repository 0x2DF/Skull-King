import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '../App.tsx';
import { useStore } from '../state/store.ts';
import '../styles.css';
import { LocalGame } from './LocalGame.ts';

// The Room lets the page breathe between bot moves with Node's setImmediate.
globalThis.setImmediate ??= ((fn: () => void) => setTimeout(fn)) as unknown as typeof setImmediate;

const name = localStorage.getItem('sk:name') || 'Captain';
useStore.setState({ solo: true });
useStore.getState().connect((handlers) => new LocalGame(handlers, name));

// Leaving the app (or turning the screen off) pauses; coming back waits for Resume.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) useStore.getState().setPaused(true);
});

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
