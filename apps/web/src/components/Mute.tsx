import { useStore } from '../state/store.ts';
import { Icon } from './Icon.tsx';

/** Whether you have muted a player, and the switch for it. Only you ever know. */
export function useMute(playerId: string) {
  const send = useStore((s) => s.send);
  const muted = useStore((s) => s.view?.you.muted.includes(playerId) ?? false);
  return { muted, toggle: () => send('mute', { playerId, muted: !muted }) };
}

export function MuteButton({ playerId, name }: { playerId: string; name: string }) {
  const { muted, toggle } = useMute(playerId);
  const label = `${muted ? 'Unmute' : 'Mute'} ${name}`;
  return (
    <button
      type="button"
      className="mini-btn mute-btn"
      aria-label={label}
      title={label}
      onClick={toggle}
    >
      <Icon name={muted ? 'muted' : 'speaker'} />
    </button>
  );
}
