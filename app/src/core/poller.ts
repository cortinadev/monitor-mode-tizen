/**
 * Runs an async task repeatedly with a fixed pause between runs. Runs never overlap, and a run
 * that finishes after stop() or restart() is told so through `isCurrent`, so its results can be
 * dropped. Uses the global timers, which tests can replace with fake ones.
 */
export type PollTask = (isCurrent: () => boolean) => Promise<void>;

export class Poller {
  private readonly task: PollTask;
  private readonly intervalMs: number;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private generation = 0;
  private active = false;
  private inFlight = false;
  private rerun = false;

  constructor(task: PollTask, intervalMs: number) {
    this.task = task;
    this.intervalMs = intervalMs;
  }

  get running(): boolean {
    return this.active;
  }

  /** (Re)starts: the first run happens after `firstDelayMs`, then every `intervalMs`. */
  start(firstDelayMs: number = this.intervalMs): void {
    this.stop();
    this.active = true;
    this.schedule(firstDelayMs);
  }

  stop(): void {
    this.active = false;
    this.generation += 1;
    this.inFlight = false;
    this.rerun = false;
    this.clearTimer();
  }

  /** Runs as soon as possible when started; if a run is in progress, runs again right after it. */
  runNow(): void {
    if (!this.active) return;
    if (this.inFlight) {
      this.rerun = true;
      return;
    }
    this.clearTimer();
    this.schedule(0);
  }

  private schedule(delayMs: number): void {
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.run();
    }, delayMs);
  }

  private clearTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private async run(): Promise<void> {
    const generation = this.generation;
    const isCurrent = (): boolean => generation === this.generation;
    this.inFlight = true;
    try {
      await this.task(isCurrent);
    } catch {
      // The task reports its own errors; a throw must not stop the polling.
    }
    if (!isCurrent()) return;
    this.inFlight = false;
    if (!this.active) return;
    const delay = this.rerun ? 0 : this.intervalMs;
    this.rerun = false;
    this.schedule(delay);
  }
}
