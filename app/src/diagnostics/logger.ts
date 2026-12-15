/**
 * Bounded in-memory event log for the diagnostics panel. Nothing is persisted or sent anywhere
 * (offline app, docs/product.md §9). Entries are also mirrored to the console, which is visible
 * through the TV Web Inspector (`npm run tv:debug`).
 */

export type LogLevel = 'info' | 'warn' | 'error';

export interface LogEntry {
  /** Epoch milliseconds (Date.now). */
  readonly at: number;
  readonly level: LogLevel;
  readonly message: string;
}

export interface LogOptions {
  /** Entries of any level kept for the panel. */
  capacity?: number;
  /** Errors are also kept apart, so info noise cannot push them out. */
  errorCapacity?: number;
  now?: () => number;
  /** Console mirror; pass null to silence it (tests). */
  console?: Pick<Console, 'info' | 'warn' | 'error'> | null;
}

export class EventLog {
  private readonly capacity: number;
  private readonly errorCapacity: number;
  private readonly now: () => number;
  private readonly mirror: Pick<Console, 'info' | 'warn' | 'error'> | null;
  private readonly all: LogEntry[] = [];
  private readonly errorEntries: LogEntry[] = [];
  private readonly listeners = new Set<() => void>();

  constructor(options: LogOptions = {}) {
    this.capacity = options.capacity ?? 60;
    this.errorCapacity = options.errorCapacity ?? 10;
    this.now = options.now ?? (() => Date.now());
    this.mirror = options.console === undefined ? console : options.console;
  }

  info(message: string): void {
    this.add('info', message);
  }

  warn(message: string): void {
    this.add('warn', message);
  }

  error(message: string): void {
    this.add('error', message);
  }

  /** Oldest first. */
  entries(): readonly LogEntry[] {
    return this.all;
  }

  /** Oldest first. */
  errors(): readonly LogEntry[] {
    return this.errorEntries;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private add(level: LogLevel, message: string): void {
    const entry: LogEntry = { at: this.now(), level, message };
    push(this.all, entry, this.capacity);
    if (level === 'error') push(this.errorEntries, entry, this.errorCapacity);
    this.mirror?.[level](`[monitor-mode] ${message}`);
    for (const listener of this.listeners) {
      try {
        listener();
      } catch (error) {
        // Logging through this log again could loop; the console is the last resort.
        console.error('[monitor-mode] log listener failed', error);
      }
    }
  }
}

function push(list: LogEntry[], entry: LogEntry, capacity: number): void {
  list.push(entry);
  if (list.length > capacity) list.splice(0, list.length - capacity);
}
