import type { Avatar } from '@skull-king/protocol';
import { artUrl } from '../cards.ts';

export const avatarUrl = (avatar: Avatar): string => `/avatars/${avatar}.webp`;

/**
 * A player's face in a circle, or part of a card's picture. Decoration: the name is always beside it.
 */
export function Portrait({ avatar, art }: { avatar?: Avatar | undefined; art?: number }) {
  const src = avatar ? avatarUrl(avatar) : art === undefined ? null : artUrl(art);
  return (
    <span
      className="portrait"
      aria-hidden="true"
      style={src ? { backgroundImage: `url(${src})` } : undefined}
    />
  );
}
