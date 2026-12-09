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

Status: M0 (foundations), M1 (base-game engine) and M2 (protocol, sessions, room actor, in-memory server) done. Special cards, server, client and bots follow the milestones in the plan.
