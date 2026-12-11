import { useEffect, useState } from 'react';

interface Where {
  protocol: string;
  hostname: string;
  port: string;
  pathname: string;
}

/** A page opened on this machine's own name, which nobody else can use. */
export const isLoopbackHost = (hostname: string): boolean =>
  hostname === 'localhost' || hostname === '[::1]' || /^127\./.test(hostname);

/**
 * The link to share for a room. On localhost it swaps in the machine's LAN address, keeping the
 * port so it works whether Vite or the game server serves the page.
 */
export function inviteLink(where: Where, code: string, lanAddress?: string): string {
  const host = isLoopbackHost(where.hostname) && lanAddress ? lanAddress : where.hostname;
  const port = where.port ? `:${where.port}` : '';
  return `${where.protocol}//${host}${port}${where.pathname}#${code}`;
}

let lookup: Promise<string | undefined> | undefined;

/** Ask the server for this machine's best LAN address. Only answered on localhost. */
function lanAddress(): Promise<string | undefined> {
  lookup ??= fetch('/api/lan-info')
    .then((r) => (r.ok ? (r.json() as Promise<{ addresses?: string[] }>) : null))
    .then((info) => info?.addresses?.[0])
    .catch(() => undefined);
  return lookup;
}

/** The invite link for `code`, upgraded to the LAN address once it is known. */
export function useInviteLink(code: string): string {
  const [address, setAddress] = useState<string>();
  const local = isLoopbackHost(location.hostname);
  useEffect(() => {
    if (!local) return;
    let live = true;
    void lanAddress().then((a) => live && setAddress(a));
    return () => {
      live = false;
    };
  }, [local]);
  return inviteLink(location, code, address);
}
