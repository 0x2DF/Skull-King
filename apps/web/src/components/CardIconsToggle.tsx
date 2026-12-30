import { Icon } from './Icon.tsx';

const KEY = 'sk:card-icons';
/** Whether the suit and special-card icons are drawn over the cards. Remembered on this device. */
export const cardIconsOn = (): boolean => globalThis.localStorage?.getItem(KEY) !== 'off';

export function CardIconsToggle({
  on,
  onChange,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <button
      type="button"
      className="btn small ghost card-icons-btn"
      aria-pressed={on}
      aria-label="Card icons"
      title={on ? 'Hide card icons' : 'Show card icons'}
      onClick={() => {
        globalThis.localStorage?.setItem(KEY, on ? 'off' : 'on');
        onChange(!on);
      }}
    >
      <Icon name={on ? 'eye' : 'eyeOff'} />
    </button>
  );
}
