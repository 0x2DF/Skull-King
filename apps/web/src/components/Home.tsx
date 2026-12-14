import { useState } from 'react';
import { MAX_NAME_LENGTH } from '@skull-king/protocol';
import { useStore } from '../state/store.ts';
import { SoundToggle } from './SoundToggle.tsx';

const CODE_LENGTH = 5;
/** What a typed or pasted code can hold: pasting " abc de " still fills the tiles. */
const cleanCode = (text: string) =>
  text
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, CODE_LENGTH);
const initialCode = () => cleanCode(location.hash);

/** One real input laid invisibly over five tiles, so typing and pasting work as usual. */
function CodeField({ code, onChange }: { code: string; onChange: (code: string) => void }) {
  return (
    <div className="code-field">
      <span className="tiles" aria-hidden="true">
        {Array.from({ length: CODE_LENGTH }, (_, i) => (
          <span
            key={i}
            className={[!code[i] && 'empty', i === Math.min(code.length, CODE_LENGTH - 1) && 'next']
              .filter(Boolean)
              .join(' ')}
          >
            {code[i]}
          </span>
        ))}
      </span>
      <input
        value={code}
        onChange={(e) => onChange(cleanCode(e.target.value))}
        // The caret is hidden, so it stays at the end: what you see is what Backspace removes.
        onSelect={(e) => e.currentTarget.setSelectionRange(code.length, code.length)}
        aria-label="Room code"
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
      />
    </div>
  );
}

export function Home() {
  const send = useStore((s) => s.send);
  const status = useStore((s) => s.status);
  const [name, setName] = useState(() => localStorage.getItem('sk:name') ?? '');
  const [code, setCode] = useState(initialCode);
  const ok = name.trim().length > 0 && status === 'open';
  const remember = () => localStorage.setItem('sk:name', name.trim());

  return (
    <main className="home">
      <img className="logo" src="/logo.webp" alt="" />
      <h1>Skull King</h1>
      <input
        className="name-field"
        value={name}
        maxLength={MAX_NAME_LENGTH}
        onChange={(e) => setName(e.target.value)}
        placeholder="Name your captain"
        aria-label="Your name"
        autoComplete="nickname"
      />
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
      <form
        className="join"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ok || code.length !== CODE_LENGTH) return;
          remember();
          send('joinRoom', { code, name: name.trim() });
        }}
      >
        <p className="muted">Have a code?</p>
        <CodeField code={code} onChange={setCode} />
        <button className="btn" type="submit" disabled={!ok || code.length !== CODE_LENGTH}>
          Join
        </button>
      </form>
      <SoundToggle />
    </main>
  );
}
