import type { Avatar } from '@skull-king/protocol';

export const avatarUrl = (avatar: Avatar): string => `/avatars/${avatar}.webp`;

/** A player's face in a circle. Decoration: the name is always beside it. */
export function Portrait({ avatar }: { avatar: Avatar | undefined }) {
  return (
    <span
      className="portrait"
      aria-hidden="true"
      style={avatar && { backgroundImage: `url(${avatarUrl(avatar)})` }}
    />
  );
}
