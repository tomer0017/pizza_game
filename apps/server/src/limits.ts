import { isIPv6 } from 'node:net';

/** Who a request comes from, for counting. A single home gets billions of IPv6 addresses, but only one network of them. */
export function network(ip: string | undefined): string {
  if (!ip || !isIPv6(ip)) return ip ?? '';
  const mapped = /^::ffff:([\d.]+)$/i.exec(ip);
  if (mapped) return mapped[1]!;
  const [head = [], tail = []] = ip.split('::').map((half) => half.split(':').filter(Boolean));
  const groups = [...head, ...Array<string>(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail];
  return `${groups.slice(0, 4).map((g) => Number.parseInt(g, 16).toString(16)).join(':')}::/64`;
}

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
