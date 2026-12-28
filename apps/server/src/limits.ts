/** Counts requests in fixed windows, in memory. One server process runs the game, so that is enough. */
export class Limits {
  private readonly windows = new Map<string, { count: number; endsAt: number }>();
  private readonly enabled: boolean;
  private readonly sweeper: NodeJS.Timeout;

  constructor(enabled: boolean) {
    this.enabled = enabled;
    this.sweeper = setInterval(() => this.sweep(), 60_000).unref();
  }

  /** Counts one more request and says whether it is still within the limit. */
  allow(key: string, limit: number, seconds: number): boolean {
    if (!this.enabled) return true;
    const now = Date.now();
    const w = this.windows.get(key);
    if (!w || w.endsAt <= now) {
      this.windows.set(key, { count: 1, endsAt: now + seconds * 1000 });
      return true;
    }
    w.count += 1;
    return w.count <= limit;
  }

  private sweep() {
    const now = Date.now();
    for (const [key, w] of this.windows) if (w.endsAt <= now) this.windows.delete(key);
  }

  stop() {
    clearInterval(this.sweeper);
  }
}
