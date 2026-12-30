import { useEffect, useState } from 'react';
import { MAX_NAME_LENGTH } from '@skull-king/protocol';
import { useStore } from '../state/store.ts';
import { HowToPlay } from './HowToPlay.tsx';
import { SoundToggle } from './SoundToggle.tsx';

const CODE_LENGTH = 5;
/** What a typed or pasted code can hold: pasting " abc de " still fills the tiles. */
const cleanCode = (text: string) =>
  text
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, CODE_LENGTH);
/** The room code of an invitation link or QR code (`#K7QXY`), if that is how the page was opened. */
const invitedTo = () => /^#([A-Z0-9]{5})$/i.exec(location.hash)?.[1]?.toUpperCase() ?? null;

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

/** The player's name, remembered on this device, and whether it can be used to play now. */
function useName() {
  const status = useStore((s) => s.status);
  const [name, setName] = useState(() => localStorage.getItem('sk:name') ?? '');
  const trimmed = name.trim();
  const field = (
    <input
      className="name-field"
      value={name}
      maxLength={MAX_NAME_LENGTH}
      onChange={(e) => setName(e.target.value)}
      placeholder="Name your captain"
      aria-label="Your name"
      autoComplete="nickname"
    />
  );
  return {
    name: trimmed,
    ok: trimmed.length > 0 && status === 'open',
    remember: () => localStorage.setItem('sk:name', trimmed),
    field,
  };
}

/** Opened from an invitation: the room is known, so all that is missing is a name. */
function JoinRoom({ code, onTitle }: { code: string; onTitle: () => void }) {
  const send = useStore((s) => s.send);
  const { name, ok, remember, field } = useName();
  return (
    <main className="home">
      <img className="logo" src="/logo.webp" alt="" />
      <h1>Join room {code}</h1>
      <form
        className="join"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ok) return;
          remember();
          send('joinRoom', { code, name });
        }}
      >
        {field}
        <button className="btn primary" type="submit" disabled={!ok}>
          Join
        </button>
      </form>
      <button type="button" className="link-btn" onClick={onTitle}>
        Back to title
      </button>
    </main>
  );
}

function Title({ onLearn }: { onLearn: () => void }) {
  const send = useStore((s) => s.send);
  const { name, ok, remember, field } = useName();
  const [code, setCode] = useState('');
  return (
    <main className="home">
      <img className="logo" src="/logo.webp" alt="" />
      <h1>Skull King</h1>
      {field}
      <button
        className="btn primary"
        disabled={!ok}
        onClick={() => {
          remember();
          send('createRoom', { name });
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
          send('joinRoom', { code, name });
        }}
      >
        <p className="muted">Have a code?</p>
        <CodeField code={code} onChange={setCode} />
        <button className="btn" type="submit" disabled={!ok || code.length !== CODE_LENGTH}>
          Join
        </button>
      </form>
      <button type="button" className="btn" onClick={onLearn}>
        How to play
      </button>
      <SoundToggle />
    </main>
  );
}

export function Home() {
  const [invited, setInvited] = useState(invitedTo);
  const [learning, setLearning] = useState(false);
  // An invitation pasted into a tab that is already here changes the address, not the page.
  useEffect(() => {
    const read = () => setInvited(invitedTo());
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);
  if (invited) {
    const toTitle = () => {
      history.replaceState(null, '', location.pathname);
      setInvited(null);
    };
    return <JoinRoom key={invited} code={invited} onTitle={toTitle} />;
  }
  if (learning) return <HowToPlay onClose={() => setLearning(false)} />;
  return <Title onLearn={() => setLearning(true)} />;
}
