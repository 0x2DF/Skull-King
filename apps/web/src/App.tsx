import { useEffect } from 'react';
import { Final } from './components/Final.tsx';
import { Home } from './components/Home.tsx';
import { Lobby } from './components/Lobby.tsx';
import { Table } from './components/Table.tsx';
import { Toasts } from './components/Toasts.tsx';
import { useStore } from './state/store.ts';

export function App() {
  const connect = useStore((s) => s.connect);
  const status = useStore((s) => s.status);
  const view = useStore((s) => s.view);
  useEffect(() => {
    connect();
  }, [connect]);

  // Share the room code in the URL so it can be copied from the address bar.
  useEffect(() => {
    if (view && location.hash !== `#${view.code}`) history.replaceState(null, '', `#${view.code}`);
  }, [view?.code]); // eslint-disable-line react-hooks/exhaustive-deps

  let screen;
  if (!view) screen = <Home />;
  else if (view.status === 'lobby') screen = <Lobby />;
  else if (view.status === 'finished' && view.game?.phase.t === 'gameOver') screen = <Final />;
  else screen = <Table />;

  return (
    <>
      {status !== 'open' && (
        <div className="banner" role="alert">
          {status === 'connecting' ? 'Connecting…' : 'Connection lost — reconnecting…'}
        </div>
      )}
      {screen}
      <Toasts />
    </>
  );
}
