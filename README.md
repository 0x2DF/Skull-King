<a name="readme-top"></a>

<p align="center">
  <img src="docs/banner.webp" alt="Skull King Redux: bid your tricks, mind the Kraken, beware the mermaid" width="100%">
</p>

<p align="center">
  <a href="https://github.com/0x2DF/Skull-King/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/0x2DF/Skull-King/ci.yml?branch=master&style=for-the-badge&label=CI&color=2d8a6e"></a>
  <img alt="TypeScript strict" src="https://img.shields.io/badge/TypeScript-strict-3178c6?style=for-the-badge&logo=typescript&logoColor=white">
  <img alt="Node 26" src="https://img.shields.io/badge/Node-26-5fa04e?style=for-the-badge&logo=node.js&logoColor=white">
  <img alt="React" src="https://img.shields.io/badge/React-19-20232a?style=for-the-badge&logo=react&logoColor=61dafb">
  <img alt="Postgres" src="https://img.shields.io/badge/Postgres-17-336791?style=for-the-badge&logo=postgresql&logoColor=white">
  <a href="https://github.com/0x2DF/Skull-King/issues"><img alt="Issues" src="https://img.shields.io/github/issues/0x2DF/Skull-King?style=for-the-badge&color=e6b84c"></a>
</p>

<p align="center">
  <b>A rules-correct, server-authoritative Skull King for 3–8 players.</b><br>
  Every special card, every pirate ability, bots to fill the empty chairs, and a table that survives a server restart.
</p>

<p align="center">
  <a href="#-the-game">The game</a> ·
  <a href="#-set-sail">Play locally</a> ·
  <a href="#-the-deck">The deck</a> ·
  <a href="#-cursed-seas">Cursed Seas</a> ·
  <a href="#-how-a-round-goes">Rules</a> ·
  <a href="#-below-decks">Architecture</a>
</p>

<br>

<p align="center">
  <img src="docs/screens/table.webp" alt="The table: five players around the felt, a trick in the middle, your hand below" width="100%">
</p>

---

## ⚓ The game

Skull King is a trick-taking game with a twist: before each round you **bid exactly how many tricks you will win**, and you are rewarded for being right, not for winning a lot. Pirates, mermaids, a Skull King and a pair of sea monsters keep that from ever being easy.

This is a from-scratch rebuild of the earlier [Angular/Node version](https://github.com/0x2DF/Skull-King/tree/6ea6eed89dfd53149e2689072b20a07bc34f55c3). It takes the rules from the 2021 Grandpa Beck's rulebook and puts them in one shared, deterministic engine, so the server, the browser and the bots can never disagree about what is legal.

<table>
  <tr>
    <td width="50%"><img src="docs/screens/lobby.webp" alt="Lobby with crew, bots, round presets and card toggles"><br><sub><b>Lobby.</b> Invite by link or QR code, add bots, switch on any card or rule, pick a hand-size preset.</sub></td>
    <td width="50%"><img src="docs/screens/round-summary.webp" alt="Round summary with bids, tricks won, round scores and totals"><br><sub><b>Round summary.</b> Bid, tricks won, round score and total for every seat, with any bonus or wager.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screens/pirate-skill.webp" alt="Bendt the Bandit's screen: two new cards above the rest of the hand"><br><sub><b>Pirate abilities.</b> Each pirate has a screen of its own. Here Bendt has drawn two cards and wants two back.</sub></td>
    <td width="50%" align="center"><img src="docs/screens/phone.webp" alt="The table on a phone: players across the top, the trick below, the hand at the bottom" width="50%"><br><sub><b>On a phone.</b> Players across the top, the trick below, and a hand you can swipe through.</sub></td>
  </tr>
</table>

### What you get

|                          |                                                                                                          |
| ------------------------ | -------------------------------------------------------------------------------------------------------- |
| 🃏 **The full deck**     | Base game plus the Tigress, Loot, the Kraken and the White Whale. Each optional card is a toggle.        |
| 🌊 **Cursed Seas**       | An optional expansion of [13 more cards](#-cursed-seas), each with its own switch.                       |
| 🏴‍☠️ **Pirate abilities**  | Rosie, Bendt, Rascal, Juanita and Harry, each with a prompt, a deadline and a sensible default.          |
| 🎯 **Two scoring modes** | Classic, and Rascal scoring with the Cannonball / Grapeshot choice.                                      |
| 🔢 **Variable rounds**   | The six rulebook presets (Even Keeled, Whirlpool, Past Your Bedtime…) or the standard ten rounds.        |
| 🤖 **Bots**              | Easy, Medium, Hard and Very hard players, with optional trash talk. A bot also takes over a kicked seat. |
| 🔌 **Rock-solid tables** | Turn timers, auto-play, reconnects that keep your seat, host migration, pause when nobody is around.     |
| 🎞️ **Replays and stats** | Step through any finished game with every hand face up, and compare bids hit, tricks and bonuses.        |
| 📖 **Easy to learn**     | An interactive “How to play” lesson, a Rules tab listing the cards in play, and a log of every trick.    |
| ♿ **Easy to play**      | Fits a phone, plays from the keyboard, marks suits by shape as well as colour, sound with a mute.        |
| 💾 **Survives restarts** | Every action goes to Postgres; unfinished games come back on startup.                                    |
| 🛡️ **Honest server**     | One actor per room, redacted views per seat, rate limits, origin checks, per-player mute.                |

<p align="right"><a href="#readme-top">back to top ↑</a></p>

<p align="center"><img src="docs/banners/cards.webp" alt="The deck" width="100%"></p>

## 🃏 The deck

<p align="center">
  <img src="apps/web/public/cards/1.webp" alt="Skull King" width="92">
  <img src="apps/web/public/cards/6.webp" alt="Rosie D'Laney" width="92">
  <img src="apps/web/public/cards/7.webp" alt="Tigress" width="92">
  <img src="apps/web/public/cards/8.webp" alt="Mermaid" width="92">
  <img src="apps/web/public/cards/73.webp" alt="Kraken" width="92">
  <img src="apps/web/public/cards/74.webp" alt="White Whale" width="92">
  <img src="apps/web/public/cards/71.webp" alt="Loot" width="92">
</p>

74 cards: four suits of 1–14 (Parrot, Chest, Map and the trump **Jolly Roger**), five Escapes, five Pirates, the Tigress, the Skull King, two Mermaids, two Loot, the Kraken and the White Whale.

The Tigress, Loot, the Kraken, the White Whale and the pirate abilities are off in a new room: switch them on in the lobby. Without those cards the deck has 69, one too few for seven players to play the standard ten rounds.

**Who beats whom.** Pirate beats Mermaid, Skull King beats Pirate, and Mermaid beats Skull King. With all three in one trick, the first Mermaid wins. Everything else is numbers: follow the led suit if you can, Jolly Roger trumps.

<table>
  <tr>
    <td align="center" width="14%"><img src="apps/web/public/cards/7.webp" width="96"><br><b>Tigress</b><br><sub>Declare her a pirate or an escape when you play her.</sub></td>
    <td align="center" width="14%"><img src="apps/web/public/cards/71.webp" width="96"><br><b>Loot</b><br><sub>Ally with whoever takes the trick. Both bid right? +20 each.</sub></td>
    <td align="center" width="14%"><img src="apps/web/public/cards/73.webp" width="96"><br><b>Kraken</b><br><sub>Nobody wins the trick. The player left of the Kraken leads next.</sub></td>
    <td align="center" width="14%"><img src="apps/web/public/cards/74.webp" width="96"><br><b>White Whale</b><br><sub>Specials flee. Highest number wins, whatever the suit.</sub></td>
  </tr>
</table>

### The five pirates

Win a trick _with_ the pirate (not just capture it) and its ability triggers immediately, never on the final trick of a round. Abilities are one switch in the lobby.

<table>
  <tr>
    <td align="center"><img src="apps/web/public/cards/6.webp" width="96"><br><b>Rosie D'Laney</b><br><sub>Choose who leads the next trick, yourself included.</sub></td>
    <td align="center"><img src="apps/web/public/cards/2.webp" width="96"><br><b>Bendt the Bandit</b><br><sub>Draw two cards from the undealt pile, then discard two.</sub></td>
    <td align="center"><img src="apps/web/public/cards/5.webp" width="96"><br><b>Rascal of Roatán</b><br><sub>Wager 0, 10 or 20 points on your own bid.</sub></td>
    <td align="center"><img src="apps/web/public/cards/4.webp" width="96"><br><b>Juanita Jade</b><br><sub>Privately look through the cards nobody was dealt.</sub></td>
    <td align="center"><img src="apps/web/public/cards/3.webp" width="96"><br><b>Harry the Giant</b><br><sub>Move your bid by one, up or down, or leave it.</sub></td>
  </tr>
</table>

<p align="right"><a href="#readme-top">back to top ↑</a></p>

## 🌊 Cursed Seas

An optional expansion of 13 more cards, one copy of each, that bend the trick, the hands and even the bids. All are off by default: the lobby has a switch for each card and one for the whole set. The Rules tab lists the ones in play.

**When you play it**

<table>
  <tr>
    <td align="center" valign="top" width="20%"><img src="apps/web/public/cards/75.webp" alt="" width="96"><br><b>The Lookout</b><br><sub>Secretly see one random card in another player's hand.</sub></td>
    <td align="center" valign="top" width="20%"><img src="apps/web/public/cards/76.webp" alt="" width="96"><br><b>The Navigator</b><br><sub>If it leads, name the suit everyone must follow.</sub></td>
    <td align="center" valign="top" width="20%"><img src="apps/web/public/cards/77.webp" alt="" width="96"><br><b>Fog Bank</b><br><sub>Everyone after you plays any card face down, whatever suit was led.</sub></td>
    <td align="center" valign="top" width="20%"><img src="apps/web/public/cards/78.webp" alt="" width="96"><br><b>The Siren's Song</b><br><sub>Choose a player who hasn't played yet: they play a random legal card.</sub></td>
    <td align="center" valign="top" width="20%"><img src="apps/web/public/cards/79.webp" alt="" width="96"><br><b>Under the Table</b><br><sub>Choose a player. You each secretly pick a card, then swap.</sub></td>
  </tr>
</table>

**When the trick is decided**

<table>
  <tr>
    <td align="center" valign="top" width="20%"><img src="apps/web/public/cards/80.webp" alt="" width="96"><br><b>Powder Keg</b><br><sub>Destroys the highest number in the trick. The next best card wins.</sub></td>
    <td align="center" valign="top" width="20%"><img src="apps/web/public/cards/81.webp" alt="" width="96"><br><b>The Nethersea</b><br><sub>Turns the trick upside down: the weak beat the strong.</sub></td>
    <td align="center" valign="top" width="20%"><img src="apps/web/public/cards/82.webp" alt="" width="96"><br><b>The Ship's Rat</b><br><sub>Loses to everything but the Skull King (+40). If a Mermaid is there too, she wins.</sub></td>
  </tr>
</table>

**After the trick, or when the round is scored**

<table>
  <tr>
    <td align="center" valign="top" width="20%"><img src="apps/web/public/cards/83.webp" alt="" width="96"><br><b>The Hydra</b><br><sub>The trick counts as two.</sub></td>
    <td align="center" valign="top" width="20%"><img src="apps/web/public/cards/84.webp" alt="" width="96"><br><b>Ghost Ship</b><br><sub>The previous trick goes to this trick's winner. Bonuses stay put.</sub></td>
    <td align="center" valign="top" width="20%"><img src="apps/web/public/cards/85.webp" alt="" width="96"><br><b>The Maelstrom</b><br><sub>Every hand passes to the left. Bids stay put.</sub></td>
    <td align="center" valign="top" width="20%"><img src="apps/web/public/cards/86.webp" alt="" width="96"><br><b>Davy Jones' Ledger</b><br><sub>Every bid passes to the right.</sub></td>
    <td align="center" valign="top" width="20%"><img src="apps/web/public/cards/87.webp" alt="" width="96"><br><b>Message in a Bottle</b><br><sub>Miss your bid by exactly one this round and you lose no points for it.</sub></td>
  </tr>
</table>

Good to know:

- **Most of them are Escapes.** Apart from the Nethersea, which can never win, and the Ship's Rat, each counts as an Escape on top of its effect.
- **The Nethersea reverses the order.** Low beats high, other suits beat the led suit, any suit beats Jolly Roger, Escapes beat numbers, and numbers beat characters.
- **Bots play them too.** Very hard plays as Hard while any of these cards is in the deck, because its network never learned them.

Every ruling is in [docs/cursed-seas-plan.md](docs/cursed-seas-plan.md).

<p align="right"><a href="#readme-top">back to top ↑</a></p>

<p align="center"><img src="docs/banners/rules.webp" alt="How a round goes" width="100%"></p>

## 📜 How a round goes

1. **Deal.** Round _r_ deals _r_ cards (hands are capped at 8 for eight players). The whole deck is reshuffled every round.
2. **Bid.** Everyone secretly bids how many tricks they will win. Bids are revealed together.
3. **Play.** Take turns playing a card; the winner of each trick leads the next.
4. **Score.** Hit your bid exactly and you are paid for it; miss and you are charged.

| Result                       | Points                |
| ---------------------------- | --------------------- |
| Bid _n_ ≥ 1, won exactly _n_ | **+20 × n**           |
| Bid _n_ ≥ 1, missed          | **−10 × how far off** |
| Bid 0, won none              | **+10 × cards dealt** |
| Bid 0, won any               | **−10 × cards dealt** |

**Bonuses** count only if you made your bid: +10 per 14 in a suit you captured (+20 for the Roger 14), +20 per Mermaid your Pirate captures, +30 per Pirate your Skull King captures, +40 for a Mermaid (or the Ship's Rat) capturing the Skull King, and +20 each for a Loot alliance where both players bid right.

**Rascal scoring** puts 10 × cards dealt at stake for everyone, whatever they bid: all of it for a direct hit, half for a glancing blow (off by one) and nothing past that. Bonuses scale the same way. With **Cannonball / Grapeshot** on, each player picks a shot every round: Grapeshot scores as above, a Cannonball pays 15 × cards dealt for a direct hit and nothing otherwise.

<p align="right"><a href="#readme-top">back to top ↑</a></p>

<p align="center"><img src="docs/banners/play.webp" alt="Set sail" width="100%"></p>

## ⛵ Set sail

**You need** [Node.js](https://nodejs.org) 26 or newer (see `.nvmrc`) and [pnpm](https://pnpm.io). Docker is optional and only needed for persistence.

```sh
git clone https://github.com/0x2DF/Skull-King.git
cd Skull-King
pnpm install
```

Then, in two terminals:

```sh
# 1. the game server (plain-http dev mode; cookies are `Secure` otherwise)
INSECURE_COOKIES=1 pnpm --filter @skull-king/server start

# 2. the web client
pnpm --filter @skull-king/web dev
```

Open <http://localhost:5173>, pick a name, **Create room**, and use **Add bot** to fill the table. Anyone else can join with the room code or the invite link.

> On Windows PowerShell set the variable first: `$env:INSECURE_COOKIES = '1'`.

### Play offline on your LAN

One PC hosts; everyone else on the same Wi-Fi plays from a phone or laptop browser. No internet needed.

```sh
pnpm lan
```

This builds the web app, then starts one server on port 3000 that serves the game over plain http and announces itself on the network (mDNS, `_skullking._tcp`) for the Android app. It opens a **join page** in your browser (<http://localhost:3000/lan>) with a QR code of the address players open and the steps to join; put it on a screen everyone can see. Set `OPEN=0` to skip opening it. In the lobby, the **QR** button next to the room code shows a code for the room's invite link.

- **Windows Firewall** must let Node accept connections on the network you're on. If phones can't connect, allow it on **Private** networks from an admin PowerShell, and make sure the Wi-Fi is set to Private:

  ```powershell
  New-NetFirewallRule -DisplayName "Node.js (Private)" -Direction Inbound -Program "C:\Program Files\nodejs\node.exe" -Action Allow -Profile Private
  ```

- **No router?** Turn on a phone's hotspot (mobile data can stay off) and connect the PC and every player to it.
- **Some networks block devices from reaching each other** (hotels, offices, guest Wi-Fi). Use a hotspot there too.
- Games live in memory, so stopping the server ends them. Set `DATABASE_URL` as below to keep them.

**Android app (optional).** The app opens on three choices: **Single player**, where the whole game runs on the phone against bots with no PC or network, **LAN game**, and **How to play**. For a LAN game, players can join from the app in [`Skull-King-apk`](Skull-King-apk): it lists PCs running `pnpm lan` on the network, or scans the join QR code, then plays full screen. Build it with the Android SDK (run `pnpm install` first, since the build bundles the single-player page with Vite; point `sdk.dir` in `Skull-King-apk/local.properties` or `ANDROID_HOME` at it) and JDK 17+:

```sh
cd Skull-King-apk
./gradlew assemble   # debug and release, under app/build/outputs/apk/
```

This builds `debug/app-debug.apk`, ready to install, and `release/app-release-unsigned.apk`, which Android refuses to install until you sign it. Install the debug APK with `adb install`, or copy it to the phone and open it (allow installs from that source). It's for private sideloading only.

The dev setup works over the LAN too: players open `http://<pc-ip>:5173`. Set `ADVERTISE=1 ADVERTISE_PORT=5173` on the server to announce it.

### Keep your games across restarts

```sh
docker compose up -d
DATABASE_URL=postgres://skullking:skullking@localhost:5432/skullking \
INSECURE_COOKIES=1 pnpm --filter @skull-king/server start
```

With a database the server stores every action, a snapshot per round, the results and the sessions, and restores unfinished games on startup. Without one everything stays in memory.

### Server settings

| Variable           | Purpose                                              | Default                             |
| ------------------ | ---------------------------------------------------- | ----------------------------------- |
| `PORT`, `HOST`     | Where the server listens                             | `3000`, `0.0.0.0`                   |
| `DATABASE_URL`     | Postgres connection string; enables persistence      | unset (in-memory)                   |
| `INSECURE_COOKIES` | `1` for plain-http local development                 | unset (`Secure` cookies)            |
| `ALLOWED_ORIGINS`  | Comma-separated origins allowed to open a WebSocket  | same origin                         |
| `METRICS_TOKEN`    | Bearer token required for `/metrics`                 | unset                               |
| `WEB_ROOT`         | Serve the built web app from this directory          | unset (`pnpm lan`: `apps/web/dist`) |
| `ADVERTISE`        | `1` to announce the server on the LAN over mDNS      | unset (`pnpm lan`: `1`)             |
| `ADVERTISE_PORT`   | Port to announce, if players load the page elsewhere | the server's port                   |
| `OPEN`             | `0` stops `pnpm lan` opening the join page           | opens it                            |
| `LOG_LEVEL`        | `pino` log level                                     | `info`                              |

`/healthz` and `/metrics` are there for monitoring. On `SIGTERM` the server stops accepting new rooms and exits once running games finish. `Ctrl+C` or closing the terminal stops it at once; without a database, games in progress are lost.

<p align="right"><a href="#readme-top">back to top ↑</a></p>

<p align="center"><img src="docs/banners/engine.webp" alt="Below decks" width="100%"></p>

## 🧭 Below decks

```mermaid
flowchart LR
    subgraph Browser
      UI[React client] --> Store[Zustand store]
    end
    subgraph Server["Fastify + ws"]
      WS[Socket] --> Mailbox((Room mailbox))
      Timer[Deadline timers] --> Mailbox
      Bots[Bot driver] --> Mailbox
      Mailbox --> Engine[[engine.reduce]]
      Engine --> Log[(Postgres action log)]
      Engine --> Fan[Per-seat views and events]
    end
    Store <-->|zod-validated messages| WS
    Fan --> Store
    Engine -. same code .-> Store
```

| Path                                     | What lives there                                                                                                                    |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| [`packages/engine`](packages/engine)     | The rules: a pure, deterministic reducer with a seeded RNG, scoring, `legalPlays`, redacted `viewFor`. No dependencies.             |
| [`packages/protocol`](packages/protocol) | zod schemas for every client ⇄ server message.                                                                                      |
| [`packages/bots`](packages/bots)         | Easy, Medium, Hard, Very hard and random players that only ever see their own view.                                                 |
| [`apps/server`](apps/server)             | Fastify + `ws`. One serialized actor per room, timers, sessions, Postgres, recovery.                                                |
| [`apps/web`](apps/web)                   | The React client; uses the engine's `legalPlays` to dim illegal cards.                                                              |
| [`tools/sim`](tools/sim)                 | Plays thousands of bot games and fails on any broken invariant.                                                                     |
| [`tools/assets`](tools/assets)           | Turns the card scans and paintings into the cards, faces, backdrops and banners, and compresses the music.                          |
| [`Skull-King-apk`](Skull-King-apk)       | Android app: single player against bots, or a full-screen WebView on a PC running `pnpm lan`. A Gradle project, not a pnpm package. |

**Design choices worth knowing**

- **Pure engine.** No clock, no `Math.random`: time arrives on the action and randomness comes from the seeded state, so a game replays exactly from its seed and action log.
- **One actor per room.** Sockets, timers and bot moves all queue through one mailbox, so there are no races to reason about.
- **Seats belong to sessions, not sockets.** Drop your connection and you keep your chair; the server plays it until you are back.
- **Nothing secret leaves the server.** Views are redacted per seat. The seed and RNG state never reach any client during a game (a replay includes the seed, once the game is over), and private events (Bendt's draw, Juanita's look, the card the Lookout sees, a card played face down) go to one seat only.

### Testing

```sh
pnpm test                  # unit, property-based and integration tests
pnpm test:coverage         # the engine must stay at 95% line coverage
pnpm sim -- --games 1000   # random games, half with every special card and rule; checks invariants
pnpm sim -- --games 1000 --cursed   # the same with the Cursed Seas cards in every game
pnpm sim -- --bots         # Hard, Medium, Easy and random bots against each other; prints mean scores
pnpm sim -- --duel hard,medium --deals 100   # two bots on duplicate deals; paired score and win-rate gaps
pnpm typecheck && pnpm lint
```

Property tests (fast-check) play random games with every card enabled and assert that each card is in exactly one place, scores match the formula, replays are identical, `legalPlays` is never empty on your turn, and no view ever leaks the seed or another hand.

### The Very hard bot

Very hard is a neural network that learned by playing itself; the trainer lives on the `bot-training` branch. Its weights are [`packages/bots/weights/very-hard.bot`](packages/bots/weights), the trainer’s `latest.bot` unchanged. After more training, give the game the new one and check it:

```sh
pnpm very-hard:update <path to latest.bot>   # copies it, and has the trainer record games with it
pnpm vitest run very-hard                    # the game’s bot must make the same moves
```

The update needs the trainer built in the `bot-training` worktree (or `--trainer <executable>`). Commit the weights and `test/very-hard-games.jsonl` together. If the test fails, or the file is the wrong size, the network or its inputs changed in the trainer: port that change to `packages/bots/src/very-hard`. A Very hard bot plays as Hard in games with Cursed Seas cards, which the network never learned, and in games with more than 10 rounds or 10 cards, which it has no room for.

### Card art

`pnpm --filter @skull-king/assets build` regenerates `apps/web/public/cards` (small WebP) from the reference project's scans, and `pnpm --filter @skull-king/assets cursed` adds the Cursed Seas cards from paintings in `docs/raw-assets`, which is not in the repository. `pnpm --filter @skull-king/assets banners` rebuilds the README banners, the home logo and the tab icon from those scans and the box cover in `docs/art`; `avatars` and `board`, run the same way, make the players’ faces and the table backdrops.

### Music

The repository ships no music. With your own FLACs in `audio/` and ffmpeg on the PATH, `pnpm --filter @skull-king/assets audio` compresses them into `apps/web/public/audio`, which the web and Android builds then include. The intro loops in the menus and the other tracks are shuffled into a queue during a game. The sound button mutes both music and effects.

<p align="right"><a href="#readme-top">back to top ↑</a></p>

## 📄 License and credits

- The [earlier version](https://github.com/0x2DF/Skull-King/tree/6ea6eed89dfd53149e2689072b20a07bc34f55c3) is MIT-licensed. A license for this rewrite has not been chosen yet.
- **Skull King** is a game by Grandpa Beck's Games. The rules implemented here follow its 2021 rulebook, and the card art in `apps/web/public/cards` comes from scans of that edition, except for the Cursed Seas cards, which are not part of it. The box cover, and the banners and icons made from this art, are theirs too. The art belongs to its owners, is used here for private, non-commercial play, and is not covered by any license on this code.
- Built on [Fastify](https://fastify.dev), [ws](https://github.com/websockets/ws), [React](https://react.dev), [Vite](https://vite.dev), [Zustand](https://zustand.docs.pmnd.rs), [Framer Motion](https://motion.dev), [zod](https://zod.dev), [Drizzle](https://orm.drizzle.team), [Vitest](https://vitest.dev) and [fast-check](https://fast-check.dev).

<p align="center"><sub>Fair winds, and may your bids always be exact. 🏴‍☠️</sub></p>

<p align="right"><a href="#readme-top">back to top ↑</a></p>
