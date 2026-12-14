import { MotionConfig } from 'framer-motion';
import { useEffect } from 'react';
import { Replay } from './components/Replay.tsx';
import { Final } from './components/Final.tsx';
import { Home } from './components/Home.tsx';
import { Lobby } from './components/Lobby.tsx';
import { Table } from './components/Table.tsx';
import { Toasts } from './components/Toasts.tsx';
import { useReplayId } from './hooks.ts';
import { setScene } from './music.ts';
import { useStore } from './state/store.ts';

export function App() {
  const connect = useStore((s) => s.connect);
  const status = useStore((s) => s.status);
  const view = useStore((s) => s.view);
  const solo = useStore((s) => s.solo);
  const [replayId, closeReplay] = useReplayId();
  // A replay needs no socket, and a second one would take over a game open in another tab.
  useEffect(() => {
    if (!replayId) connect();
  }, [connect, replayId]);

  // Share the room code in the URL so it can be copied from the address bar.
  useEffect(() => {
    if (view && !replayId && location.hash !== `#${view.code}`)
      history.replaceState(null, '', `#${view.code}`);
  }, [view?.code, replayId]); // eslint-disable-line react-hooks/exhaustive-deps

  const music = replayId ? null : !view || view.status === 'lobby' ? 'menu' : 'game';
  useEffect(() => setScene(music), [music]);

  if (replayId) return <Replay key={replayId} id={replayId} onClose={closeReplay} />;

  let screen;
  // Alone there is no home screen: the next lobby is already on its way.
  if (!view) screen = solo ? null : <Home />;
  else if (view.status === 'lobby') screen = <Lobby />;
  else if (view.status === 'finished' && view.game?.phase.t === 'gameOver') screen = <Final />;
  else screen = <Table />;

  return (
    <MotionConfig reducedMotion="user">
      {status !== 'open' && (
        <div className="banner" role="alert">
          {status === 'connecting' ? 'Connecting…' : 'Connection lost — reconnecting…'}
        </div>
      )}
      {screen}
      <Toasts />
    </MotionConfig>
  );
}
