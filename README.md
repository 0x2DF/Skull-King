# Skull King (redux)

Clean-room Skull King. See [PLAN.md](PLAN.md) for the design and milestones.

```
pnpm install
pnpm test            # unit + property tests
pnpm test:coverage   # engine must stay >= 95% lines
pnpm sim -- --games 1000   # random bot games, checks invariants
pnpm typecheck && pnpm lint
```

Status: M0 (foundations) and M1 (base-game engine) done. Special cards, server, client and bots follow the milestones in the plan.
