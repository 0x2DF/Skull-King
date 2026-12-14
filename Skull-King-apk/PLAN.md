# Skull King Android app

A thin Android client for offline LAN games hosted on a PC. It finds the host, then plays in a
full-screen WebView. The PC does all the hosting. The app only joins.

Status: Phase 1 done, 2026-12-10.

---

## What the host already provides

The app relies on these, already built on `lan-play` (PR #16):

- **`pnpm lan`** serves the game and the built web app from one process on port 3000, over
  plain http.
- **mDNS/DNS-SD:** the host announces `_skullking._tcp` on the LAN. The service name is the git
  repo's name (`Skull-King`). The TXT record carries `v=<protocol version>` and `path=/`.
- **QR codes:** the host's join page (`/lan`) and the lobby's QR button encode the join URL
  (`http://<pc-ip>:3000/`, or with `#<room code>` for a room invite).
- **Reconnects:** the server keeps a player's seat when the connection drops.

**Known limit:** two PCs on one network running the same repo announce the same name. The
second one isn't published (`bonjour-service` logs "name already in use") and won't appear in
the app's list. Its players join by QR code or address instead.

---

## Single player — 2026-12-14

The app opens on a menu: **Single player** or **LAN game** (Phase 1, unchanged). This is the one
exception to "the game UI is never bundled".

- The page in `apps/web/src/solo/` runs the server's own `Room` in the WebView, so rules, bots and
  timers match a LAN game and there is no second copy of them. `LocalGame` stands in for the socket.
- Gradle builds it (`pnpm --filter @skull-king/web build:solo`) into the APK's assets, so building
  the app now needs Node, pnpm and `pnpm install`. The LAN web build does not include it.
- "New game" on the score board, or abandoning a game, gives a new empty lobby. The lobby's leave
  button goes back to the menu.
- The player is never marked away (that would pause a table with one human for good).
- A game is not saved: it is lost if Android closes the app.

## Phases

### Phase 1: Join app (`Skull-King-apk/app/`) — done, played on a phone

The game UI is always loaded **from the PC**, never bundled, so the app and the server can't
drift out of sync and the app doesn't change when the game does.

- **Find a game:**
  - Browse `_skullking._tcp` with `NsdManager`, holding a `MulticastLock` while scanning. Resolve
    each service to host + port (`registerServiceInfoCallback` on Android 14+, `resolveService`
    before) and read `path` from the TXT attributes.
  - Also offer "Scan QR" and "Enter address". Accept a bare address and fill in `http://` and
    `:3000`.
  - Remember recent hosts.
- **Play:**
  - Full-screen WebView at the host's URL, with JavaScript, DOM storage and cookies on.
  - Keep the screen on during a game.
  - The back button goes back in the WebView and asks before leaving the game.
  - If the page fails to load or the connection drops, show "Reconnect".
  - Open a room link (`…/#CODE`) from a scanned QR code directly.
- **Manifest:**
  - Permissions: `INTERNET`, `ACCESS_NETWORK_STATE`, `CHANGE_WIFI_MULTICAST_STATE`, `CAMERA`
    (QR).
  - The network-security config must allow cleartext HTTP in `base-config`, because it can't
    whitelist arbitrary LAN IP addresses.
- **Stack:** Kotlin, minSdk 26, ZXing for offline QR scanning. No Google Play services needed
  at runtime.
- **Size:** a few MB. No Node and no game assets are in the APK.

**Implemented 2026-12-10:** `MainActivity` (network list, QR scan, typed address, recent hosts),
`HostDiscovery` (NsdManager + multicast lock), `GameActivity` (immersive WebView, keep-awake,
back-to-leave, Reconnect), `HostAddress` and `RecentHosts` (pure, unit-tested). Toolchain matches
Whetstone: AGP 9.4.1 (built-in Kotlin), Gradle 9.8.2, compileSdk/targetSdk 37, minSdk 26. Debug
APK is about 3 MB. ZXing (`zxing-android-embedded`) does the QR scanning. The TXT `v` mismatch
shows as "different version" in the list, which covers the Phase 2 check.

**Exit criteria (still to run on a phone):** with a PC running `pnpm lan` on a phone hotspot, the app lists the host, joins
a room from the list and from a room QR code, survives screen-off and reconnects after Wi-Fi
drops.

### Phase 2: Polish (optional)

- Signed release APK for sideloading; never published to the Play Store (the game's name and
  art belong to their owners).

---

## Layout

```
Skull-King/
  Skull-King-apk/       # Android project (Gradle), not a pnpm workspace package
    PLAN.md             # this file
    app/                # Phase 1
```

The Android project stays out of `pnpm-workspace.yaml`; Gradle owns it. Its build outputs are
ignored in the root `.gitignore`.
