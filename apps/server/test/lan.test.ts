import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NetworkInterfaceInfo } from 'node:os';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { repoName } from '../src/advertise.ts';
import { isLoopback, lanAddresses } from '../src/lan.ts';
import { buildServer, type SkullKingServer } from '../src/server.ts';

const nic = (address: string, over: Partial<NetworkInterfaceInfo> = {}) =>
  ({
    address,
    family: 'IPv4',
    internal: false,
    netmask: '255.255.255.0',
    mac: '00:00:00:00:00:00',
    cidr: null,
    ...over,
  }) as NetworkInterfaceInfo;

describe('lanAddresses', () => {
  it('puts physical private adapters first and drops loopback, link-local and IPv6', () => {
    const got = lanAddresses({
      'vEthernet (WSL (Hyper-V firewall))': [nic('172.30.128.1')],
      'Loopback Pseudo-Interface 1': [nic('127.0.0.1', { internal: true })],
      Ethernet: [nic('169.254.10.2'), nic('fe80::1', { family: 'IPv6' })],
      'Wi-Fi': [nic('192.168.100.99')],
      docker0: [nic('172.17.0.1')],
      eth1: [nic('8.8.4.4')],
    });
    expect(got[0]).toBe('192.168.100.99');
    expect(got.slice(1, 2)).toEqual(['8.8.4.4']);
    expect(got.slice(2).sort()).toEqual(['172.17.0.1', '172.30.128.1']);
  });

  it('is empty with no network', () => {
    expect(lanAddresses({ lo: [nic('127.0.0.1', { internal: true })] })).toEqual([]);
  });
});

describe('isLoopback', () => {
  it.each([
    ['127.0.0.1', true],
    ['::1', true],
    ['::ffff:127.0.0.1', true],
    ['192.168.1.5', false],
    ['::ffff:10.0.0.2', false],
    [undefined, false],
  ])('%s → %s', (addr, want) => expect(isLoopback(addr)).toBe(want));
});

describe('/api/lan-info', () => {
  let server: SkullKingServer;
  afterEach(() => server.close());

  it('lists the addresses for a request from this machine', async () => {
    server = buildServer({ secureCookies: false, lanAddresses: () => ['192.168.1.20'] });
    const port = await server.listen(0);
    const res = await fetch(`http://127.0.0.1:${port}/api/lan-info`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ addresses: ['192.168.1.20'] });
  });

  it('answers 404 to other devices', async () => {
    server = buildServer({ secureCookies: false, lanAddresses: () => ['192.168.1.20'] });
    const res = await server.app.inject({
      url: '/api/lan-info',
      remoteAddress: '192.168.1.33',
    });
    expect(res.statusCode).toBe(404);
  });
});

describe('serving the web app', () => {
  let root: string;
  let server: SkullKingServer;
  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), 'sk-web-'));
    mkdirSync(join(root, 'assets'));
    mkdirSync(join(root, 'cards'));
    writeFileSync(join(root, 'index.html'), '<!doctype html><title>SK</title>');
    writeFileSync(join(root, 'assets', 'index-abc123.js'), 'console.log(1)');
    writeFileSync(join(root, 'cards', '1.webp'), 'webp');
    writeFileSync(join(root, 'cards', 'song.mp3'), '0123456789');
    writeFileSync(join(tmpdir(), 'sk-secret.txt'), 'secret');
  });
  afterAll(() => {
    rmSync(root, { recursive: true, force: true });
    rmSync(join(tmpdir(), 'sk-secret.txt'), { force: true });
  });
  afterEach(() => server.close());

  const get = async (url: string) => {
    server = buildServer({ secureCookies: false, webRoot: root });
    return server.app.inject({ url });
  };

  it('serves index.html at the root, uncached', async () => {
    const res = await get('/');
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.headers['cache-control']).toBe('no-cache');
    expect(res.body).toContain('<title>SK</title>');
  });

  it('serves fingerprinted assets with a long cache and the right type', async () => {
    const res = await get('/assets/index-abc123.js');
    expect(res.headers['content-type']).toMatch(/text\/javascript/);
    expect(res.headers['cache-control']).toMatch(/immutable/);
    expect(res.body).toBe('console.log(1)');
  });

  it('serves public files', async () => {
    const res = await get('/cards/1.webp');
    expect(res.headers['content-type']).toBe('image/webp');
    expect(res.headers['cache-control']).toBe('no-cache');
  });

  it('answers range requests for audio, which Safari needs', async () => {
    server = buildServer({ secureCookies: false, webRoot: root });
    const ask = (range?: string) =>
      server.app.inject({ url: '/cards/song.mp3', headers: range ? { range } : {} });
    const whole = await ask();
    expect(whole.statusCode).toBe(200);
    expect(whole.headers['accept-ranges']).toBe('bytes');
    expect(whole.body).toBe('0123456789');
    const part = await ask('bytes=2-4');
    expect(part.statusCode).toBe(206);
    expect(part.headers['content-range']).toBe('bytes 2-4/10');
    expect(part.body).toBe('234');
    expect((await ask('bytes=8-')).body).toBe('89');
    expect((await ask('bytes=-3')).body).toBe('789');
    expect((await ask('bytes=20-')).statusCode).toBe(416);
  });

  it('falls back to index.html for unknown paths', async () => {
    const res = await get('/some/client/route');
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('<title>SK</title>');
  });

  it('never falls back for /api paths', async () => {
    const res = await get('/api/nope');
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: 'not found' });
  });

  it('keeps the API routes working', async () => {
    const res = await get('/healthz');
    expect(res.json()).toMatchObject({ ok: true });
  });

  it('does not serve files outside the root', async () => {
    const res = await get('/..%2Fsk-secret.txt');
    expect(res.body).not.toContain('secret');
    const res2 = await get('/%2e%2e/%2e%2e/sk-secret.txt');
    expect(res2.body).not.toContain('secret');
  });

  it('rejects malformed paths', async () => {
    const res = await get('/%E0%A4%A');
    expect(res.statusCode).toBe(400);
  });

  it('is off without a web root', async () => {
    server = buildServer({ secureCookies: false });
    const res = await server.app.inject({ url: '/' });
    expect(res.statusCode).toBe(404);
  });
});

describe('/lan join page', () => {
  let server: SkullKingServer;
  afterEach(() => server.close());

  const page = (addresses: string[], over: { serviceName?: string } = {}, remote = '127.0.0.1') => {
    server = buildServer({ secureCookies: false, lanAddresses: () => addresses, lanPage: over });
    return server.app.inject({
      url: '/lan',
      remoteAddress: remote,
      headers: { host: 'localhost:3000' },
    });
  };

  it('shows a QR code of the best address, on the port the page was opened on', async () => {
    const res = await page(['192.168.1.20', '172.30.128.1']);
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toContain('aria-label="QR code for http://192.168.1.20:3000/"');
    expect(res.body).toContain('<p class="url">http://192.168.1.20:3000/</p>');
    expect(res.body).toContain('<li>http://172.30.128.1:3000/</li>');
    expect(res.body).not.toContain('Android app');
  });

  it('names the server for the Android app, escaped', async () => {
    const res = await page(['192.168.1.20'], { serviceName: 'Skull<King>' });
    expect(res.body).toContain('Pick <b>Skull&#60;King&#62;</b>');
  });

  it('says so when the PC has no network', async () => {
    const res = await page([]);
    expect(res.body).toContain("isn't on a network yet");
    expect(res.body).not.toContain('class="qr"');
  });

  it('is only shown on this machine', async () => {
    const res = await page(['192.168.1.20'], {}, '192.168.1.33');
    expect(res.statusCode).toBe(404);
  });

  it('is off unless asked for', async () => {
    server = buildServer({ secureCookies: false });
    const res = await server.app.inject({ url: '/lan' });
    expect(res.statusCode).toBe(404);
  });
});

describe('repoName', () => {
  it.each([
    ['https://github.com/0x2DF/Skull-King.git', '', 'Skull-King'],
    ['git@github.com:0x2DF/Skull-King.git', '', 'Skull-King'],
    ['https://example.com/me/cards', '/x/y', 'cards'],
    ['', 'D:/Projects/My-Fork', 'My-Fork'],
    ['', '', 'Skull King'],
  ])('%s, %s → %s', (remote, top, want) => expect(repoName(remote, top)).toBe(want));
});
