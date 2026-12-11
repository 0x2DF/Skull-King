// `pnpm lan`: host an offline game on this machine for everyone on the same network.
// One process serves the built web app and the game, over plain http, and announces itself
// over mDNS for the Android app. Each setting can still be overridden from the environment.
// It opens the join page (QR code and steps) in the browser; OPEN=0 turns that off.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { lanAddresses } from './lan.ts';

process.env.INSECURE_COOKIES ??= '1';
process.env.WEB_ROOT ??= fileURLToPath(new URL('../../web/dist', import.meta.url));
process.env.ADVERTISE ??= '1';

const { listening } = await import('./main.ts');

const page = `http://localhost:${listening}/lan`;
const urls = lanAddresses().map((ip) => `http://${ip}:${listening}/`);
const lines = [
  '',
  `  Skull King is hosting on port ${listening}.`,
  `  Join page:       ${page}  (QR code and steps, opened in your browser)`,
  ...urls.map((u, i) => (i === 0 ? `  Players join at: ${u}` : `                   ${u}`)),
  ...(urls.length ? [] : ['  No network found: connect to Wi-Fi or a hotspot so others can join.']),
  '',
];
process.stdout.write(lines.join('\n') + '\n');

if (process.env.OPEN !== '0') openInBrowser(page);

/** Best effort: a missing browser or desktop must never stop the server. */
function openInBrowser(url: string): void {
  const [cmd, args] =
    process.platform === 'win32'
      ? ['cmd', ['/c', 'start', '', url]]
      : process.platform === 'darwin'
        ? ['open', [url]]
        : ['xdg-open', [url]];
  try {
    const child = spawn(cmd, args, { stdio: 'ignore', detached: true, windowsHide: true });
    child.on('error', () => {});
    child.unref();
  } catch {
    // no browser here; the address above still works
  }
}
