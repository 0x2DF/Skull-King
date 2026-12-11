import { networkInterfaces, type NetworkInterfaceInfo } from 'node:os';

/** Adapters that exist on the PC but that other devices can't reach (VMs, WSL, containers). */
const VIRTUAL = /vethernet|wsl|hyper-v|docker|virtualbox|vmware|vbox|br-|veth|tailscale|zerotier/i;

/**
 * The IPv4 addresses other devices on the network can use to reach this machine, best first:
 * physical adapters before virtual ones, private ranges before anything else.
 */
export function lanAddresses(
  interfaces: NodeJS.Dict<NetworkInterfaceInfo[]> = networkInterfaces(),
): string[] {
  const found: { address: string; rank: number }[] = [];
  for (const [name, infos] of Object.entries(interfaces)) {
    for (const info of infos ?? []) {
      if (info.family !== 'IPv4' || info.internal || info.address.startsWith('169.254.')) continue;
      const rank = (VIRTUAL.test(name) ? 2 : 0) + (isPrivate(info.address) ? 0 : 1);
      found.push({ address: info.address, rank });
    }
  }
  return found.sort((a, b) => a.rank - b.rank).map((f) => f.address);
}

function isPrivate(ip: string): boolean {
  const [a, b] = ip.split('.').map(Number) as [number, number];
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

/** True for a request that came from this machine. */
export function isLoopback(address: string | undefined): boolean {
  return !!address && (address === '::1' || /^(::ffff:)?127\./.test(address));
}
