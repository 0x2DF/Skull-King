import { encode } from 'uqr';

export interface LanPageInput {
  /** Join URLs, best first (from `lanAddresses()`). */
  urls: string[];
  /** The mDNS name the Android app lists, when the server announces itself. */
  serviceName?: string;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** `text` as a QR code SVG: one path, dark on white, so any phone camera reads it. */
function qrSvg(text: string): string {
  const qr = encode(text, { border: 2, ecc: 'M' });
  let d = '';
  qr.data.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) d += `M${x} ${y}h1v1h-1z`;
    }),
  );
  const n = qr.data.length;
  return `<svg class="qr" viewBox="0 0 ${n} ${n}" role="img" aria-label="QR code for ${esc(text)}" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

/**
 * The host's "how to join" page: a big QR code of the join address and the few steps players
 * need. Shown on the PC that runs the game; put it on a screen everyone can see.
 */
export function lanPage({ urls, serviceName }: LanPageInput): string {
  const [main, ...others] = urls;
  const join = main
    ? `
      ${qrSvg(main)}
      <p class="url">${esc(main)}</p>
      <ol>
        <li>Connect to the <b>same Wi-Fi</b> as this PC.</li>
        <li><b>Scan the code</b> with the phone camera, or type the address into a browser.</li>
        <li>Pick a name, then <b>Join</b> with the room code or <b>Create room</b>.</li>
      </ol>
      ${
        serviceName
          ? `<p class="app">Using the Android app? Pick <b>${esc(serviceName)}</b> from the list.</p>`
          : ''
      }`
    : `
      <p class="warn">This PC isn't on a network yet. Connect it to Wi-Fi or a phone hotspot, then
      reload this page.</p>`;

  const more = others.length
    ? `<details><summary>Other addresses for this PC</summary><ul>${others
        .map((u) => `<li>${esc(u)}</li>`)
        .join('')}</ul></details>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Join Skull King</title>
<link rel="icon" type="image/png" href="/favicon.png" />
<style>
  :root { color-scheme: dark; --gold: #ffc531; --text: #fbf0d4; --muted: #bcaacb; --line: #4d3569;
    --display: 'Palatino Linotype', 'Book Antiqua', Palatino, Georgia, serif; }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 24px;
    font-family: system-ui, -apple-system, 'Segoe UI', sans-serif; color: var(--text);
    background: radial-gradient(120% 90% at 50% 40%, rgba(18,10,34,.5), rgba(18,10,34,.93)),
      #120a22 url('/board/storm.webp') center / cover fixed; }
  main { width: min(440px, 100%); text-align: center; padding: 28px 28px 22px;
    background: rgba(36,21,55,.88); border: 1px solid var(--line); border-radius: 16px;
    box-shadow: 0 10px 24px rgba(0,0,0,.45); }
  .logo { height: 96px; border-radius: 6px; }
  h1 { margin: .2em 0 .6em; font: 700 1.5rem var(--display); color: var(--gold);
    text-shadow: 0 2px 0 #1c0d24; }
  .qr { display: block; width: min(280px, 80vw); margin: 0 auto; border-radius: 12px; }
  .url { margin: 14px 0 18px; font: 600 1.25rem ui-monospace, Consolas, monospace;
    color: var(--gold); word-break: break-all; }
  ol { text-align: left; margin: 0 0 14px; padding-left: 1.3em; line-height: 1.55; }
  .app, details, .warn { font-size: .9rem; color: var(--muted); text-align: left; }
  .app { margin: 0 0 14px; }
  .warn { color: #ff7a68; font-size: 1rem; }
  details { margin: 8px 0; }
  summary { cursor: pointer; }
  details ul { margin: 6px 0 0; padding-left: 1.3em; font-family: ui-monospace, Consolas, monospace; }
  .play { display: inline-block; margin-top: 16px; padding: 10px 22px; border-radius: 10px;
    font-weight: 700; color: #2a1606; text-decoration: none;
    background: linear-gradient(#fff1a8, #ffc531 55%, #d9791a); }
</style>
</head>
<body>
<main>
  <img class="logo" src="/logo.webp" alt="Skull King" />
  <h1>Join the game</h1>
  ${join}
  ${more}
  <details>
    <summary>Phones can't connect?</summary>
    <ul style="font-family: inherit">
      <li>Allow Node through Windows Firewall on <b>Private</b> networks (see the README).</li>
      <li>Hotel, office and guest Wi-Fi often block devices from reaching each other. Use a
        phone hotspot instead, with this PC and every player on it.</li>
      <li>Changed networks? Reload this page.</li>
    </ul>
  </details>
  <a class="play" href="/">Play on this PC</a>
</main>
</body>
</html>`;
}
