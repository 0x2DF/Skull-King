/** Small in-process metrics; exposed at /metrics in the Prometheus text format. */
export class Metrics {
  counters = {
    actionsApplied: 0,
    actionsRejected: 0,
    messagesRejected: 0,
    rateLimited: 0,
    dbWriteFailures: 0,
    dbWritesOk: 0,
    gamesStarted: 0,
    gamesFinished: 0,
    gamesRecovered: 0,
  };
  /** Gauges are read at scrape time. */
  gauges: Record<string, () => number> = {};
  private stamps: number[] = [];
  private now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  inc(name: keyof Metrics['counters'], by = 1): void {
    this.counters[name] += by;
    if (name === 'actionsApplied') this.stamps.push(this.now());
  }

  /** Applied actions per second over the last `windowMs`. */
  actionsPerSecond(windowMs = 10_000): number {
    const cutoff = this.now() - windowMs;
    while (this.stamps.length && (this.stamps[0] as number) < cutoff) this.stamps.shift();
    return this.stamps.length / (windowMs / 1000);
  }

  snapshot(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(this.counters)) out[`sk_${k}_total`] = v;
    for (const [k, f] of Object.entries(this.gauges)) out[`sk_${k}`] = f();
    out.sk_actions_per_second = this.actionsPerSecond();
    return out;
  }

  render(): string {
    return (
      Object.entries(this.snapshot())
        .map(([k, v]) => `${k} ${v}`)
        .join('\n') + '\n'
    );
  }
}
