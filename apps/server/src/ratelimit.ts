/** Token bucket: `capacity` messages in a burst, refilled at `perSecond`. */
export class TokenBucket {
  private tokens: number;
  private last: number;
  private capacity: number;
  private perSecond: number;
  private now: () => number;

  constructor(capacity: number, perSecond: number, now: () => number = Date.now) {
    this.capacity = capacity;
    this.perSecond = perSecond;
    this.now = now;
    this.tokens = capacity;
    this.last = now();
  }

  /** Try to spend `cost` tokens; false means the caller is over the limit. */
  take(cost = 1): boolean {
    const t = this.now();
    this.tokens = Math.min(this.capacity, this.tokens + ((t - this.last) / 1000) * this.perSecond);
    this.last = t;
    if (this.tokens < cost) return false;
    this.tokens -= cost;
    return true;
  }
}
