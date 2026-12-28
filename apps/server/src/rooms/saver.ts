import type { Log } from '../log.ts';

/**
 * Writes the newest version of something, one write at a time. Changes that arrive during a write are collected into
 * the next one, so a fast game does not flood the database and no older version can overwrite a newer one.
 */
export class Saver {
  private readonly pending = new Map<string, () => Promise<void>>();
  private readonly running = new Map<string, Promise<void>>();
  private readonly log: Log;

  constructor(log: Log) {
    this.log = log;
  }

  /** `write` is called when its turn comes and has to read the state at that moment. */
  save(key: string, write: () => Promise<void>): void {
    this.pending.set(key, write);
    if (!this.running.has(key)) this.running.set(key, this.run(key));
  }

  private async run(key: string): Promise<void> {
    // Lets everything that belongs to the same change finish first.
    await Promise.resolve();
    let failures = 0;
    for (let write = this.pending.get(key); write; write = this.pending.get(key)) {
      this.pending.delete(key);
      try {
        await write();
        failures = 0;
      } catch (err) {
        this.log.error({ err, key }, 'saving failed');
        if (++failures >= 5) break;
        if (!this.pending.has(key)) this.pending.set(key, write);
        await new Promise((done) => setTimeout(done, 250 * 2 ** failures));
      }
    }
    this.running.delete(key);
  }

  /** Resolves when everything has been written. */
  async flush(): Promise<void> {
    while (this.running.size) await Promise.all(this.running.values());
  }
}
