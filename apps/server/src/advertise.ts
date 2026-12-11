import { execFileSync } from 'node:child_process';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import Bonjour from 'bonjour-service';
import { PROTOCOL_VERSION } from '@skull-king/protocol';

/** DNS-SD service type the Android app browses for: `_skullking._tcp`. */
export const SERVICE_TYPE = 'skullking';

/**
 * The name the app lists this server under: the git repository's name (from `origin`, else the
 * checkout's folder), so the PC's own name never goes out on the network.
 */
export function serviceName(): string {
  const git = (...args: string[]) => {
    try {
      return execFileSync('git', args, {
        cwd: fileURLToPath(new URL('.', import.meta.url)),
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
        timeout: 2000,
      }).trim();
    } catch {
      return '';
    }
  };
  return repoName(git('remote', 'get-url', 'origin'), git('rev-parse', '--show-toplevel'));
}

/** `https://github.com/0x2DF/Skull-King.git` → `Skull-King`; falls back to the folder name. */
export function repoName(remote: string, toplevel: string): string {
  const fromRemote = remote
    .replace(/\.git$/, '')
    .split(/[/:]/)
    .pop();
  return fromRemote || (toplevel && basename(toplevel)) || 'Skull King';
}

export interface Advert {
  stop(): Promise<void>;
}

/**
 * Announce this server on the local network over mDNS, so the app can list it without an
 * address being typed. `port` is the one players load the page from (Vite's, when it serves it).
 */
export function advertise(port: number, name = serviceName()): Advert {
  const bonjour = new Bonjour();
  bonjour.publish({
    name,
    type: SERVICE_TYPE,
    port,
    txt: { v: String(PROTOCOL_VERSION), path: '/' },
    disableIPv6: true,
  });
  return {
    stop: () =>
      new Promise<void>((done) => {
        bonjour.unpublishAll(() => bonjour.destroy(() => done()));
      }),
  };
}
