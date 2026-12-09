import { useState } from 'react';
import { MAX_NAME_LENGTH } from '@skull-king/protocol';
import { useStore } from '../state/store.ts';

const initialCode = () => location.hash.replace('#', '').toUpperCase().slice(0, 5);

export function Home() {
  const send = useStore((s) => s.send);
  const status = useStore((s) => s.status);
  const [name, setName] = useState(() => localStorage.getItem('sk:name') ?? '');
  const [code, setCode] = useState(initialCode);
  const ok = name.trim().length > 0 && status === 'open';
  const remember = () => localStorage.setItem('sk:name', name.trim());

  return (
    <main className="home">
      <img className="logo" src="/favicon.svg" alt="" />
      <h1>Skull King</h1>
      <label>
        Your name
        <input
          value={name}
          maxLength={MAX_NAME_LENGTH}
          onChange={(e) => setName(e.target.value)}
          placeholder="Captain…"
        />
      </label>
      <div className="row">
        <button
          className="btn primary"
          disabled={!ok}
          onClick={() => {
            remember();
            send('createRoom', { name: name.trim() });
          }}
        >
          Create room
        </button>
      </div>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ok || code.length !== 5) return;
          remember();
          send('joinRoom', { code, name: name.trim() });
        }}
      >
        <input
          className="code"
          value={code}
          maxLength={5}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="ROOM"
          aria-label="Room code"
        />
        <button className="btn" type="submit" disabled={!ok || code.length !== 5}>
          Join
        </button>
      </form>
    </main>
  );
}
