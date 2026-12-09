# Skull King (redux)

Clean-room Skull King. See [PLAN.md](PLAN.md) for the design and milestones.

```
pnpm install
pnpm test            # unit + property tests
pnpm test:coverage   # engine must stay >= 95% lines
pnpm sim -- --games 1000   # random bot games, checks invariants
pnpm typecheck && pnpm lint
```

Run the server: `INSECURE_COOKIES=1 pnpm --filter @skull-king/server start` (plain-http dev; cookies are `Secure` otherwise).

Play locally (two terminals), then open http://localhost:5173:

```
INSECURE_COOKIES=1 pnpm --filter @skull-king/server start
pnpm --filter @skull-king/web dev
node apps/server/scripts/fill-bots.ts ROOMCODE 2   # optional: add throwaway players to a room
```

Card art: `pnpm --filter @skull-king/assets build` regenerates `apps/web/public/cards` (small WebP) from the reference project's scans.

Status: M0 (foundations), M1 (base-game engine), M2 (protocol, sessions, room actor, in-memory server) and M3 (playable web client) done. Special cards, server, client and bots follow the milestones in the plan.
