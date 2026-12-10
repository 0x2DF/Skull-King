# Skull King on a LAN: PC host and the Android app

Goal: play **offline**. The PC runs the game server. Everyone on the same network joins from a
browser or the Android app. No internet and no cloud server.

Status: draft, 2026-12-10. Lives in `Skull-King-apk/` inside the monorepo; branch `android-lan-host`.

---

## 1. Phases

### Phase 1: LAN play from a browser — done

**Already works.** Tested on 2026-12-10 with the current code: with the game server
(`INSECURE_COOKIES=1`) and Vite running, a browser at `http://<pc-ip>:5173` created a room, and a
second client with its own session joined it. The session cookie, the WebSocket through Vite's
proxy and the server's origin check all pass over a LAN IP. Not covered: a real second device
(traffic to the PC's own IP skips the firewall).

**Required:**

1. **Copy-link fallback** (`apps/web/src/components/Lobby.tsx:254`). On a plain-HTTP LAN address
   `navigator.clipboard` is undefined, so the button silently does nothing. Use `navigator.share`
   when available, otherwise show the link selected so it can be copied by hand.
2. **Invite link from `localhost`** (`Lobby.tsx:238`). The link is built from `location.origin`,
   so a host on `localhost`/`127.0.0.1` shares a `localhost` link. Add a small
   `GET /api/lan-info` (the PC's non-loopback IPv4 addresses, from `os.networkInterfaces()`) and
   build the link from it when the page is on a loopback address.
3. **README: "Play offline on your LAN".** Start both processes, find the PC's IP, and allow
   Node through Windows Firewall on **Private** networks. On the dev PC, Node is currently allowed
   only on Public, while the Wi-Fi is Private:

   ```powershell
   New-NetFirewallRule -DisplayName "Node.js (Private)" -Direction Inbound -Program "C:\Program Files\nodejs\node.exe" -Action Allow -Profile Private
   ```

   With no router, turn on a phone hotspot with mobile data off and connect the PC and all guests
   to it.

**Optional:**

4. **One process, production build.** The server serves `apps/web/dist` (SPA fallback to
   `index.html`) so there's one port and phones load the minified build instead of Vite's dev
   build.
5. **QR code** of the join link in the lobby, built from `/api/lan-info`.
6. **Root script `pnpm lan`:** builds the web app, starts the server with insecure cookies, and
   prints the join URLs (and a QR code in the terminal).

**Implemented 2026-12-10:** all six items. `pnpm lan` serves the build on port 3000 and prints the
join URL with a terminal QR code; `/api/lan-info` answers only on loopback. Verified in a browser:
host on `localhost` gets a LAN invite link and QR code, a second player joined over the LAN IP,
and Copy falls back to the selected link.

**Exit criteria (still to run on real phones):** with the PC on a phone hotspot and mobile data off, 3+ phones finish an
8-player game with Hard bots.

### Phase 2: Find the PC without typing an address — done

- The server advertises itself over mDNS/DNS-SD (`_skullking._tcp`, e.g. with `bonjour-service`)
  when an env flag is set (e.g. `ADVERTISE=1`). It must advertise the port players load the page
  from: 5173 while Vite serves it, the server's own port once Phase 1 item 4 is done. Browsers
  can't use this; the app can (Phase 3). Browsers keep using the QR code or a typed address.
  Implemented in `apps/server/src/advertise.ts`; `pnpm lan` turns it on. Verified with a separate
  mDNS browser on the same PC.
- The TXT record carries `v=<protocol version>` and `path=/`, for the app's version check (Phase 4).

### Phase 3: Android app (`Skull-King-apk/`), join only

A thin Kotlin client. The game UI is always loaded **from the PC**, never bundled, so the app and
the server can't drift out of sync and the app doesn't change when the game does.

- **Find a game:** a list of PCs found on the network (Android `NsdManager`, holding a
  `MulticastLock` while scanning), plus "Scan QR" and "Enter address". Remembers recent hosts.
- **Play:** a full-screen WebView at the host's URL, with JavaScript, DOM storage and cookies on.
  Keep the screen on during a game. The back button goes back in the WebView and asks before
  leaving the game. If the connection drops, show "Reconnect" (the server keeps the seat).
- **Manifest:** `INTERNET`, `ACCESS_NETWORK_STATE`, `CHANGE_WIFI_MULTICAST_STATE`, `CAMERA` (QR).
  The network-security config must allow cleartext HTTP in `base-config`, because it can't
  whitelist arbitrary LAN IP addresses.
- **Size:** a few MB. No Node and no game assets are in the APK.

### Phase 4: Polish (optional)

- Signed release APK for sideloading.
- The app compares its version with the host's and warns if they're too far apart.

---

## 2. Layout

```
Skull-King/
  apps/server, apps/web, packages/*   # Phases 1–2 edit here
  Skull-King-apk/                     # Android project (Gradle), not a pnpm workspace package
    PLAN.md                           # this file
    app/                              # Phase 3
```

The Android project stays out of `pnpm-workspace.yaml`; Gradle owns it. Its build outputs are
ignored in the root `.gitignore`.
