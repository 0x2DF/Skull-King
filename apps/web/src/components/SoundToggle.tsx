import { useState } from 'react';
import { playCue, setSoundOn, soundOn } from '../sound.ts';

export function SoundToggle() {
  const [on, setOn] = useState(soundOn);
  return (
    <button
      type="button"
      className="btn small ghost"
      aria-pressed={on}
      aria-label="Sound"
      title={on ? 'Mute sound' : 'Turn sound on'}
      onClick={() => {
        setSoundOn(!on);
        setOn(!on);
        if (!on) playCue('turn');
      }}
    >
      {on ? '🔊' : '🔇'}
    </button>
  );
}
