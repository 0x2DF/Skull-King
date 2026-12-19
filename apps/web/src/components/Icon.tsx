const ICONS = {
  copy: 'M8 2h11a2 2 0 012 2v12h-2V4H8zM5 6h9a2 2 0 012 2v12a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2zm0 2v12h9V8z',
  qr: 'M3 3h8v8H3zM5 5v4h4V5zM13 3h8v8h-8zM15 5v4h4V5zM3 13h8v8H3zM5 15v4h4v-4zM13 13h3v3h-3zM18 13h3v3h-3zM13 18h3v3h-3zM18 18h3v3h-3z',
  check: 'M9.5 17.6L3.7 11.8l2.5-2.5 3.3 3.3 8.3-8.3 2.5 2.5z',
  door: 'M4 3h11v6h-2V5H8l3 2v10h2v-2h2v4h-4v3l-7-3zm13 5l5 4-5 4v-3h-6v-2h6z',
  pause: 'M6 4h4v16H6zM14 4h4v16h-4z',
  cross:
    'M6.4 4.6L12 10.2l5.6-5.6 1.8 1.8-5.6 5.6 5.6 5.6-1.8 1.8-5.6-5.6-5.6 5.6-1.8-1.8 5.6-5.6-5.6-5.6z',
  addPlayer:
    'M9 4a4 4 0 110 8 4 4 0 010-8zm0 10c4 0 7 2 7 4.5V20H2v-1.5C2 16 5 14 9 14zm9-7h2v3h3v2h-3v3h-2v-3h-3v-2h3z',
  speaker:
    'M3 9h4l5-4v14l-5-4H3zm11.5-.5a5 5 0 010 7l-1.2-1.2a3.3 3.3 0 000-4.6zm2.7-2.7a8.8 8.8 0 010 12.4L16 17a7.1 7.1 0 000-10z',
  muted:
    'M3 9h4l5-4v14l-5-4H3zm11.3 1.1l1.2-1.2 2 2 2-2 1.2 1.2-2 2 2 2-1.2 1.2-2-2-2 2-1.2-1.2 2-2z',
};

export function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={ICONS[name]} fill="currentColor" />
    </svg>
  );
}
