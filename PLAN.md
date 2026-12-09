# Skull King — Implementation Plan

A clean-room implementation that takes the **rules and server patterns** from `skullking/` (Go) and the **feature scope and UI flow** from `Skull-King/` (Node/Angular), without inheriting either codebase's defects.

---

## 1. Goals and non-goals

**Goals**
- Rules-correct Skull King for 3–8 players: base game plus every special card (pirate abilities, Tigress, Loot, Kraken, White Whale), each toggleable.
- Server-authoritative multiplayer with no stalled games: turn timers, auto-play, reconnects that keep your seat, survival across server restarts.
- One rules engine shared by server, client and bots.
- Enough tests that rule changes are safe.

**Non-goals for v1**
- Accounts with passwords (guest sessions only; OAuth later).
- Ranked matchmaking and ELO.
- Native mobile apps (a responsive web app is enough).
- Running more than one server instance (design for it, don't build it yet).
- The 2-player Graybeard's-ghost variant (3 hands dealt, Graybeard plays blind, never bids or scores). Add later if wanted.
- Public release or commercialization. This is a private project.

---

## 2. Key decisions

| Area | Choice | Why |
|---|---|---|
| Language | TypeScript (strict) everywhere | One rules engine for server, client and bots |
| Repo | pnpm workspaces monorepo | Shared packages, a single CI |
| Engine | Pure reducer, no I/O, seeded RNG | Deterministic, replayable, easy to test |
| Server | Node 26 + Fastify + `ws` | Matches the installed runtime (v26.12.1); even-numbered release, so it should be on LTS by now. Pin it in `.nvmrc`, `engines`, the Dockerfile and CI. Simple and fast; easy to move to Durable Objects later |
| Concurrency | One serialized actor (mailbox) per game | Removes the race bugs found in the Go project |
| Validation | zod schemas shared by client and server | Messages validated at the boundary |
| Persistence | Postgres via Drizzle (docker-compose in dev, same in prod) | Append-only action log plus snapshots |
| Client | React + Vite + Zustand, CSS/Framer Motion animations | Plain DOM handles a card game fine; no canvas needed |
| Tests | Vitest, fast-check, Playwright | Unit, property-based and end-to-end tests |
| Deploy | Docker, one instance on Fly.io or Render | Cheap; WebSockets supported |

**Decisions**
1. **Rules source:** the 2021 Grandpa Beck's rulebook, whose scans are in `Skull-King/client/src/assets/img/rules/` (Scan10010–10021). Where this plan and the rulebook disagree, the rulebook wins unless the owner decides otherwise. Rules tagged *(verify)* are checked against those scans.
2. **Card art:** reuse the card images from `Skull-King/client/src/assets/img/deck/` (`0.png` to `74.png`, named by the Node project's card id, with `66.png` used for Tigress-as-escape). Copy them into `apps/web` and map their ids to our `CardId`s in one place.3. **Rulebook wins over earlier plan drafts** on: 10 rounds for 8 players with hands capped at 8; no pirate ability on the final trick; Harry's change is immediate; the Kraken's next leader; zero-bid scoring by cards dealt; Rascal scoring with Cannonball/Grapeshot. The 2-player Graybeard variant is out of v1 (3–8 players).

---

## 3. Repository layout

```
skull-king/
├─ packages/
│  ├─ engine/        # rules: types, reducer, scoring, legality, views. Zero dependencies.
│  ├─ protocol/      # zod schemas for client⇄server messages, versioned
│  └─ bots/          # heuristic bot players that call the engine
├─ apps/
│  ├─ server/        # Fastify + ws, room actors, persistence, sessions
│  └─ web/           # React client
├─ tools/
│  └─ sim/           # CLI: run N bot games, report anomalies and stats
└─ .github/workflows/ci.yml
```

---

## 4. Rules engine (`packages/engine`)

### 4.1 Core types (sketch)

```ts
type Suit = 'parrot' | 'chest' | 'map' | 'roger';          // roger = trump
type CardValue = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;
type CardKind =
  | { kind: 'number'; suit: Suit; value: CardValue }
  | { kind: 'escape' } | { kind: 'loot' }
  | { kind: 'pirate'; name: PirateName } | { kind: 'tigress' }
  | { kind: 'skullKing' } | { kind: 'mermaid'; name: string }
  | { kind: 'kraken' } | { kind: 'whale' };
type CardId = number;                                       // stable IDs, 1..74

// The full Phase and Action unions are designed in M1 for every card, even though
// the logic for the special cards lands in M5. Server, protocol, timers and UI are
// built against the complete shape, so later milestones add logic, not new phases.
type Phase =
  | { t: 'lobby' }
  | { t: 'bidding'; deadline: number }
  | { t: 'cannon'; deadline: number }                          // Rascal scoring + Cannonball/Grapeshot option: after bidding
  | { t: 'playing'; turn: PlayerId; deadline: number }
  | { t: 'ability'; ability: 'rosie' | 'bendt' | 'juanita'; actor: PlayerId; deadline: number }
  | { t: 'wager'; actor: PlayerId; deadline: number }          // Rascal pirate won a trick (not the final one)
  | { t: 'bidAdjust'; actor: PlayerId; deadline: number }      // Harry won a trick (not the final one); applied immediately
  | { t: 'roundEnd' } | { t: 'gameOver' };

interface GameState {
  config: GameConfig; seed: string; rngState: number;          // never leave the server (see viewFor)
  seats: Seat[];                     // stable order once the game starts
  round: number; dealer: SeatIdx;     // hand size per round comes from config.handSizes[round]
  loads: Record<SeatIdx, 'cannonball' | 'grapeshot'>;          // Rascal scoring option; default grapeshot
  hands: Record<SeatIdx, CardId[]>; undealt: CardId[];
  bids: Record<SeatIdx, number | null>; wagers: Record<SeatIdx, 0|10|20>;
  tricks: Trick[];                   // tricks of the current round
  history: RoundResult[];            // per-round bids, tricks won, base score, bonus
  phase: Phase; turnId: number;      // turnId increments on every phase/turn change
}

type Action =
  | { t: 'start'; now: number } | { t: 'bid'; seat; n; now: number }
  | { t: 'cannon'; seat; load: 'cannonball' | 'grapeshot'; now: number }
  | { t: 'wager'; seat; amount; now: number }
  | { t: 'play'; seat; card: CardId; as?: 'pirate' | 'escape'; now: number }  // `as` is for Tigress
  | { t: 'ability'; seat; payload; now: number }                // Rosie picks a leader, Bendt discards, Harry adjusts
  | { t: 'timeout'; turnId; now: number };                      // stale turnId → ignored

reduce(state, action): { state; events: GameEvent[] } | { error: RuleError }
```

### 4.2 Engine rules
- **Pure and deterministic:** no `Date.now()` or `Math.random()` inside. Time comes in as the `now` field on actions and randomness comes from the seeded RNG in the state (e.g. mulberry32 or xoshiro). Given the same state and action, `reduce` always returns the same result.
- **Proper Fisher–Yates shuffle** using the seeded RNG.
- **Seats are stable.** Once a game has started, a disconnected player keeps the seat; it gets flagged `away` and auto-plays. This fixes the Node project's practice of removing players from the array. (In the lobby, before start, leaving does remove the seat.)
- **`legalPlays(state, seat)`** is the single source of truth. The client uses it to highlight playable cards; the server uses it to validate moves; bots use it to choose. It is revisited in M5 when Tigress, Loot, Kraken and Whale are added, so it is written to be extended per card kind rather than as one growing conditional.
- **`viewFor(state, seat | 'spectator')`** returns a redacted projection: your own hand only, other players' bids hidden until all bids are in, undealt cards hidden (except to Juanita). **`seed` and `rngState` are never included in any view**, since they would reveal the undealt cards and future shuffles. The seed may be revealed once the game is over, for replays.
- Each card gets one strength function, not scattered `if`s like the Go `winner()` or the Node rank system.

### 4.3 Rules checklist (each item becomes at least one test)

**Deck and dealing**
- [ ] 74 cards: 4 suits × 14, 5 pirates, Tigress, Skull King, 2 mermaids, 5 escapes, 2 loot, Kraken, Whale. Each optional card is a config flag.
- [ ] 10 rounds; round *r* deals *r* cards. With 8 players the hand size is capped at 8, so rounds 8, 9 and 10 each deal 8 (64 dealt, 10 undealt).
- [ ] `config.handSizes` is a per-round schedule, defaulting to the above. The rulebook's variable-count modes (p.27) are presets: Even Keeled, Skip to the Brawl, Swift-n-Salty Skirmish, Broadside Barrage, Whirlpool, Past Your Bedtime. A schedule is rejected if hand size × players exceeds the deck.
- [ ] All 74 cards are reshuffled at the start of every round (including the previous round's played cards).
- [ ] The dealer role passes to the player on the previous dealer's left each round. The player to the dealer's left leads the first trick; the winner of each trick leads the next (except after a Kraken, a discarded Whale trick, or Rosie).

**Following suit**
- [ ] A numbered lead sets the suit. You must follow it if you can. Special cards may **always** be played.
- [ ] Escape (or Tigress-as-escape) lead: the next player's card sets the suit; if that is another Escape, setting the suit passes on to the next player, and so on. Loot is treated like an Escape here (the rulebook is silent). If a character card is played before any numbered card, there's no suit for that trick (an inference; the rulebook is silent).
- [ ] Character lead (Pirate, Tigress-as-pirate, Skull King, Mermaid) or beast lead (Kraken, Whale): no suit for that trick.

**Trick winner**
- [ ] Highest card of the led suit wins, unless a Jolly Roger (trump) is played; then the highest Roger wins.
- [ ] Mermaid beats all numbered cards; Pirate beats Mermaid; Skull King beats Pirate; Mermaid beats Skull King.
- [ ] Pirate, Skull King and Mermaid all in one trick → the **first Mermaid** wins, regardless of order. (The Node project gets the order Mermaid → Pirate → SK wrong.)
- [ ] Several cards of the same special type → the first one played wins.
- [ ] Every card is an Escape or Loot → the first one played wins.
- [ ] Kraken: nobody wins the trick and its cards are set aside (no bonuses). The player to the **left of whoever played the Kraken** leads the next trick.
- [ ] White Whale: special cards become escapes; the highest numbered card (trump included) wins regardless of suit, and a tie goes to the first played. With no numbered cards, the trick is discarded like the Kraken's and the player who played the Whale leads next.
- [ ] Kraken and Whale in the same trick → the second one played wins and turns the first into an Escape.
- [ ] Tigress: the player declares pirate or escape at play time, and that choice is stored on the trick, never by mutating the card.

**Scoring**
- [ ] Bid *n* ≥ 1 and hit it exactly: +20 × *n*. Miss it: −10 × |difference|.
- [ ] Bid 0 and win nothing: +10 × **cards dealt that round**. Bid 0 and win a trick: −10 × cards dealt that round. (Cards dealt differ from the round number in 8-player rounds 9–10 and in variable-count modes.)
- [ ] Bonus points, **awarded only if you made your bid**:
  - +10 for each standard-suit 14 in tricks you won; +20 for the Roger 14.
  - +20 for each Mermaid captured by your Pirate (a Tigress played as a pirate counts as a pirate).
  - +30 for each Pirate captured by your Skull King (including a Tigress played as a pirate).
  - +40 for capturing the Skull King with a Mermaid.
- [ ] Loot: the Loot player and the winner of that trick form an alliance. If both make their bids, each gets +20. Edge cases, each with its own test:
  - The Loot player wins their own trick (e.g. every following card is an Escape): no alliance, no bonus (rulebook p.25).
  - Two Loot cards in one trick (each Loot player allies with the winner).
  - A Loot trick won by a Pirate, Skull King or Mermaid: the alliance still applies.
  - A Loot trick cancelled by the Kraken: no winner, so no alliance.
  - A Loot trick under the White Whale (no numbered cards → discarded): no alliance.
  - The Loot player or the winner misses their bid: nobody in that alliance scores the +20.
  - Loot played to the last trick of the round.
- [ ] **Scoring mode** is a config choice: `classic` (above) or `rascal`. Rascal scoring is unrelated to the Rascal of Roatán pirate.
  - Everyone's potential is 10 × cards dealt. Direct hit (exact) = all of it, off by 1 (glancing blow) = half, off by 2 or more = none. Bonus points follow the same rule: all on a direct hit, half on a glancing blow, none on a miss.
  - Optional **Cannonball/Grapeshot** (`cannon` phase right after bidding, chosen simultaneously, default Grapeshot on timeout): Grapeshot = standard Rascal scoring. Cannonball = 15 × cards dealt if exact, 0 otherwise, and bonus points only if exact.
  - Test with the rulebook's examples (pp.18–20).
- [ ] **Final ranking:** highest total score wins, negative or not. Players with equal totals share the same rank (two players tied on top are both first). Ties are not broken.

**Pirate abilities**
- [ ] An ability takes effect **only if that pirate wins the trick** (merely capturing a pirate gives nothing). If its player doesn't win the trick, the ability is nulled and no phase is opened. A Tigress played as a pirate has no ability *(the rulebook gives her none)*.
- [ ] Abilities are used **immediately** after the trick, never carry over to the next round, and **cannot be used on the final trick of a round**: a pirate winning the final trick opens no phase.
- [ ] Rosie: choose any player, including yourself, to lead the next trick.
- [ ] Bendt: add 2 cards from the undealt pile to your hand, then discard 2. Draw exactly once (the Node project lets you draw repeatedly).
- [ ] Rascal of Roatán: a `wager` phase opens; bet 0, 10 or 20 points. Gain them if your bid is exact, lose them if not.
- [ ] Juanita: privately look through the undealt cards.
- [ ] Harry: a `bidAdjust` phase opens immediately; change your bid by +1 or −1 or keep it. The bid stays between 0 and the cards dealt.
- [ ] Every ability, wager and bid adjustment has a deadline. If it expires, apply the default action (Bendt discards the 2 drawn cards; Rosie leaves the normal leader; Rascal wagers 0; Harry keeps the bid; Juanita simply closes).

### 4.4 Engine tests
- **Go test review before porting.** Go through every table test in `skullking/models/*_test.go` (trick, hand, round, card), check each against the checklist above, and fix or drop any that encode a Go-project defect. Only reviewed tests are ported.
- One test per checklist item above, written from the rulebook's examples.
- Property tests (fast-check) over random games played with random legal moves:
  - Every card is in exactly one place: a hand, the undealt pile, a trick, or discarded.
  - Each trick has exactly one winner, or none after a Kraken or an empty Whale trick.
  - The score change for a round equals the scoring formula applied to the recorded bids and tricks.
  - Replaying the same seed and actions always produces an identical state.
  - `legalPlays` is never empty while it's a player's turn.
  - No `viewFor` output, for any seat or spectator, contains `seed`, `rngState` or another seat's hand.
- Aim for ≥ 95% line coverage on `engine`.

---

## 5. Protocol (`packages/protocol`)

- Message envelope: `{ v: 1, type, seq?, payload }`. Every incoming message is parsed with zod; anything invalid is rejected and counted against the client's rate limit.
- **Client → server:** `hello{sessionToken}`, `createRoom{config}`, `joinRoom{code, name}`, `ready`, `start`, `bid`, `wager`, `play{card, as?}`, `ability{payload}`, `chat{text ≤ 200}`, `mute{playerId, muted}`, `ping`.
- **Server → client:**
  - `snapshot{view, seq}` on every join or rejoin.
  - `event{seq, e}`, in order, after that.
  - `error{code, message}`, `pong{serverTime}`.
- Each room has its own sequence numbers. If a client sees a gap, it asks for a fresh snapshot.
- Deadlines are sent as absolute server times. The client corrects for clock skew using `pong`.
- Error codes: carry over the Node project's list in `Design/Errors.md`.

---

## 6. Server (`apps/server`)

### 6.1 Room actor
```
socket msg ─┐
timer fire ─┼─► room.mailbox (FIFO) ─► engine.reduce ─► persist(action) ─► fan out viewFor(seat) / events
bot move ───┘
```
- **One actor per room, processing one message at a time.** Nothing touches room state outside the mailbox.
- **Timers** are enqueued as `timeout{turnId}`; the engine ignores stale ones. A room has at most one active timer.
- **Bots** compute their move off-thread if needed, then enqueue it as a normal `play` or `bid`. The engine rejects anything that's no longer legal, which fixes the Go project's late bot bids.
- **Slow clients don't block anyone.** Each socket has a bounded outbound queue; on overflow, drop the socket and let it resync with a snapshot when it reconnects. (The Go hub blocks every game when one client is slow.)

### 6.2 Sessions and identity
- On first visit, the server issues an opaque, random session token. It is delivered as an **`HttpOnly`, `Secure`, `SameSite=Lax` cookie**, so page scripts (and any XSS) can't read it. It is never stored in `localStorage` or put in a URL.
- The server stores only a **hash** of the token, with an expiry (e.g. 30 days idle). The token is rotated on each fresh connection, and the old one stops working after a short grace period.
- A seat belongs to the session, never to the socket.
- Rejoining with the same session takes the seat back and sends a snapshot. A second tab replaces the first connection.
- Room codes: 5 characters from an alphabet without confusable characters. Rooms are private by default; spectating is optional.

### 6.3 Away handling, timeouts and lifecycle
- Configurable timeouts: bid, play and ability deadlines (defaults of 30 s, 20 s and 20 s).
- On timeout, a **bot strategy auto-plays** (better than the Go project's "first legal card"). After N timeouts in a row, the seat is marked `away` and plays instantly until the player returns.
- The host can kick a seat or replace it with a bot.
- **Host leaves or disconnects:** the host role moves to the next connected human, in seat order. Nothing else about the room changes.
- **Leaving before the game starts:** the seat is removed and others keep their places. Once started, seats are never removed.
- **Every human is away or disconnected:** timers are suspended and the game is paused instead of being played out by bots. It resumes when a human returns. A paused game is abandoned and cleaned up after a configurable period (default 1 hour).
- **Spectators:** a spectator who reconnects gets a fresh spectator snapshot. Spectators never see any hand or the undealt pile. If a seat is replaced by a bot, spectators see no difference.
- **Last human leaves a lobby:** the lobby closes immediately.

### 6.4 Persistence
- Tables: `rooms`, `games(id, config, seed, status, created_at)`, `actions(game_id, seq, action_json, at)`, `snapshots(game_id, seq, state_json)`, `results(game_id, seat, name, score, rank)`.
- Write each action (append-only) **before** broadcasting it. Take a snapshot every round.
- **If a database write fails, the game continues in memory.** The action is applied and broadcast anyway; the failed writes are queued and retried in order with backoff. Failures are logged and counted in metrics. A crash while writes are queued loses those actions, which is accepted.
- **On startup**, reload every unfinished game from its latest snapshot, replay the actions after it, and re-arm the timer. Restarts no longer lose live games.
- **Deployments only happen when no games are active.** The server drains first (no new rooms, wait for current games to finish), so the engine is never replaced under a live game and no engine version needs to be stored.

### 6.5 Hardening
- Origin check on the WebSocket upgrade; per-socket token-bucket rate limit; message size cap; chat length cap and text-only rendering.
- **Mute:** each session has a mute list (stored on the server, for the room). When player A mutes player B, the server drops B's chat messages from A's outbound stream only. Everyone else still receives B's messages, and B is not told that A muted them.
- Structured logs (pino) tagged with roomId and seq; metrics for active rooms, sockets, actions per second and queued DB writes; `/healthz`.
- Remove idle lobbies after 30 minutes and finished games from memory after 10 minutes. They stay in the database.

### 6.6 Scaling later (not in v1)
- Route by room code (sticky sessions); a room's actor lives on one node. Alternatively, move each room actor into a Cloudflare Durable Object. Because the engine is pure, nothing else has to change.

---

## 7. Bots (`packages/bots`)
- `Bot.bid(view)` and `Bot.play(view, legal)` receive only the redacted view, so bots can't cheat.
- **Lobby difficulties:**
  - **Easy:** Medium's judgement with a careless streak: about 30% of bids are off by one, about 20% of plays are a random legal card, and it never risks a pirate ability (no wager, keeps its bid, the lead and Bendt's draw).
  - **Medium** (was "heuristic"): counts the cards played, notes which suits each player is out of, and remembers Juanita's look and its own Bendt discards. It estimates by sampling plausible opponent hands from the unseen cards, with simulated opponents playing to their bids: the bid is the expected number of tricks, and each play weighs the chance of taking this trick against what the card is worth later. About 1 ms per move (11 ms worst case at 8 players).
  - **Hard:** samples up to 128 deals of the unseen cards per decision (respecting cards played, voids, Juanita's look and Bendt's discards), weighs each deal by how well the sampled hands explain the bids, then plays the rest of the round out under every option and takes the option with the best weighted mean round score, scored by the engine's own `scoreRound`. Bids, Cannonball/Grapeshot, Rascal's wager, Harry's adjustment, Rosie's lead and Bendt's discard (among the four weakest and four strongest cards) are all chosen this way. Every option is played out on the same deals with the same random stream. Rollouts use the greedy bid-seeking policy for everyone and skip pirate abilities. In the last round of the game it plays to win: a played-out round that wins the game counts `WIN_VALUE` (500) points more, half that for a shared win. Thinking stops after 200 ms (at least 8 deals); in practice a move takes a few milliseconds, at most about 130 ms. Skull King is a game of hidden information for 3–8 players, so "perfect play" cannot be computed; this is the strongest practical approach.
- **Random** picks a uniformly random legal move. It is not offered in the lobby; it stress-tests the engine in tests and `tools/sim`.
- `tools/sim` runs 10k bot games per CI run on `main`. It fails the build on any engine exception, stalled game or broken invariant.

---

## 8. Web client (`apps/web`)

**Screens:** Home (create or join) → Lobby (seats, settings, add bot, chat) → Table → Round summary → Final scoreboard (with a per-round chart and a replay link).

**Table layout**
- Seats around the table showing name, bid, tricks won and a turn timer ring.
- The current trick in the center, with the currently winning card highlighted. (Go issue #13 shows players wanted this.)
- Your hand, with illegal cards dimmed using `legalPlays` from the shared engine.
- Bid picker (0..round); Tigress choice popup; ability modals (Rosie, Bendt, Harry, Rascal, Juanita).
- A side panel with the round log, chat (with a mute control per player) and a rules reference.

**State**
- A Zustand store holds `view` and `seq`, and applies server events through a small client-side reducer.
- An **animation queue** consumes events at its own pace. The server never waits for animations.
- Optional optimistic play: grey out the card immediately and roll back if the server returns an error.

**Quality**
- Works on phone widths, with readable cards at 360 px.
- Keyboard play (number keys to bid, arrow keys and Enter to play), ARIA labels for cards, a colour-blind-safe suit palette with icons.
- Toasts for errors, a reconnect banner, sound with a mute toggle.

---

## 9. Milestones

| # | Milestone | Scope |
|---|---|---|
| **M0** | Foundations | Monorepo, TS strict, ESLint/Prettier, Vitest, CI, docker-compose dev setup (Postgres) |
| **M1** | Base-game engine | Complete `Phase` and `Action` design for all cards; deck, seeded shuffle, deal, bidding, follow-suit, winner (numbers, Roger, Escape, Pirate, SK, Mermaid), scoring and bonuses, ties, `legalPlays`, `viewFor`; reviewed Go tests ported; `sim` runs 10k random games |
| **M2** | Server MVP | Room actor, protocol, sessions, create/join/start, broadcasting snapshots and events, in-memory only |
| **M3** | Playable client | Lobby, table, bidding, play, round and final scores, basic animations |
| **M4** | Resilience | Timers and auto-play, reconnects, away status, lifecycle cases (host migration, paused games), Postgres action log, recovery on restart, rate limits, mute |
| **M5** | Full card set | Tigress, Loot alliances (with edge cases), Kraken, Whale, all 5 pirate abilities with deadlines (none on the final trick), wager and bid-adjust phases, Rascal scoring with the Cannonball/Grapeshot `cannon` phase, variable hand-size presets, `legalPlays` revisited for all cards, config toggles in the lobby |
| **M6** | Bots | Random and heuristic bots, add bot to lobby, bot replaces a kicked seat |
| **M7** | Polish | Stats and replays from the action log, mobile layout, accessibility, sound, art |
| **M8** | Deploy | Deploy, monitoring, backups |
| **M9** | Bot difficulties | Easy / Medium / Hard in the lobby. (1) levels and plumbing; (2) a shared knowledge module (unseen cards, voids, Juanita/Bendt memory) and a smarter Medium; (3) the Hard bot: sampled deals weighted by how well they explain each bid, rollouts scored with `scoreRound`, a fixed seeded budget with a wall-clock cap; (4) tuning with a round-robin ladder in `tools/sim`: Hard > Medium > Easy > Random by clear margins |

**M5 rulings** (where the rulebook is silent): Bendt draws two random undealt cards, and the ability is skipped when fewer than two are undealt (likewise Juanita when none are). A Loot alliance needs both players to hit their bid exactly, in Rascal scoring too, and its +20 then scales like any bonus. A Rascal-pirate wager is won or lost on an exact bid under either scoring mode. Cannonball/Grapeshot choices stay hidden from everyone, their owner included, until all have chosen. Hand-size presets are `HAND_SIZE_PRESETS` in the engine (Whirlpool is read as two rounds each of 9, 7, 5, 3, 1).

**M6 notes:** a bot is a room member with no socket; its seat id is `bot:<level>:<hex>`, which is how a restarted server recognises bot seats. Bots count toward the 3-player minimum, never make a game "present" (a table of bots and no human still pauses), and move after a short pause (`botMoveMs`). Kicking a human mid-game hands the seat to a Medium bot, and any missed deadline is now played by the Medium bot instead of "first legal card". `pnpm sim --bots` plays the bot levels against each other and reports mean scores.

**M9 notes:** over 80 simulated games against Medium (3–6 players, mixed rules), Hard averaged 427 points a seat against 271 and won 40% of its seats against 2%. In the four-level ladder (`pnpm sim -- --bots --games 120`, 3–8 players): Hard 226 points a seat and 66% of seats won, Medium 113 and 22%, Easy 78 and 17%, Random −116 and 6%. The server yields between bot moves so a thinking Hard bot doesn't hold up other rooms. Bots are per seat (`createBot(level)`), because they remember private information for the rest of the round; a restarted server starts them with an empty memory. Seen cards stop counting as undealt once another player's Bendt draws from the pile. Over 600 simulated games the knowledge-based Medium averaged 110 points per seat against 82 for the previous Medium, and won 33% of seats against 29%. Bot seats saved before difficulties existed (`bot:heuristic:…`, `bot:random:…`) are restored as Medium and Easy. The protocol version is unchanged: a stale client asking for a `heuristic` or `random` bot gets a validation error for that one message only.

**M9 tuning** (step 4): `pnpm sim -- --duel a,b` plays two bots on duplicate deals (each deal twice, seats swapped) and reports the paired gaps in score and win rate with standard errors, so small effects can be told from luck. Each idea was measured against the bot without it, and kept only if it helped:
- Rollout players who want tricks lead their strongest card instead of their weakest: **rejected**, −17.6 ± 5.9 points a seat (150 deals).
- Harry moves bids inside rollouts: **rejected**, no measurable effect (−1.6 ± 3.4 points, 200 deals).
- Hard plays the last round to win the game (`playToWin`): **kept**, +2.9 ± 0.9 points of win rate over 600 deals, for −2.4 ± 1.3 points of score a seat.

With that, over 120 duplicate deals at full strength, Hard beat Medium by 135 ± 9 points a seat and won 39% of its seats against 9% (+34 ± 2 points of win rate). Medium beat Easy by 33 ± 3.5 points a seat, 30% of seats won against 21%, over 300 deals; Easy is left as it is until people have played it.

**M7 notes:** a replay is `{config, seats, seed, actions}` from `GET /api/replays/:id`, re-run in the browser by the shared engine and linked as `#replay=<gameId>` from the final scoreboard. It is served only for finished games (the seed reveals every hand), to anyone with the link, with session ids replaced by seat numbers. Without a database the server keeps the last 100 finished games in memory. No engine version is stored, so a rules change can make an old replay unplayable, which the viewer reports. Stats are per game, computed from the round history; there are no cross-game player stats. Sounds are synthesised in the browser. Number cards carry a suit badge with its own shape and colour.

---

## 10. What we reuse from the reference projects

- **From `skullking` (Go):**
  - Its test cases, after review against the rules checklist (§4.4).
  - The server-side bid hiding, auto-play on timeout, and ticket-style reconnect patterns.
  - The per-round persistence schema (extended into a full action log).
  - The command list (`INIT`, `DEAL`, `START_BIDDING`, …), which maps directly onto our events.
- **From `Skull-King` (Node):**
  - The pirate ability list and its UI modals (Harry, Rosie, Bendt, Juanita, Rascal).
  - The game-settings ideas (modes, card-count variants, custom cards) and the error-code list.
  - Lobby and chat flow, and the rules and help pages (rewritten in our own words).
- **From neither:** code that changes state from several places at once, mutating shared card definitions, using socket IDs as identity, or timing the server around animations.
