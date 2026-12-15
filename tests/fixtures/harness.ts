/**
 * Builds a SourceController with an in-memory store and a silent log, and records what it
 * publishes, so tests read outcomes instead of internals.
 */
import { vi } from 'vitest';
import { Settings, SETTINGS_KEY, type KeyValueStore } from '../../app/src/core/settings';
import {
  DEFAULT_TIMING,
  SourceController,
  type ControllerNotice,
  type ControllerState,
  type ControllerTiming,
} from '../../app/src/core/source-controller';
import { EventLog } from '../../app/src/diagnostics/logger';
import type { MonitorPlatform, SourceId } from '../../app/src/platform/contracts';

export class MemoryStore implements KeyValueStore {
  readonly data = new Map<string, string>();
  getThrows: Error | null = null;
  setThrows: Error | null = null;
  writes = 0;

  getItem(key: string): string | null {
    if (this.getThrows !== null) throw this.getThrows;
    return this.data.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.writes += 1;
    if (this.setThrows !== null) throw this.setThrows;
    this.data.set(key, value);
  }

  /** Stores a last input the way Settings writes it. */
  static withLastInput(id: SourceId): MemoryStore {
    const store = new MemoryStore();
    store.data.set(SETTINGS_KEY, JSON.stringify({ version: 1, lastInput: id }));
    return store;
  }

  lastInput(): unknown {
    const raw = this.data.get(SETTINGS_KEY);
    if (raw === undefined) return undefined;
    const parsed = JSON.parse(raw) as { lastInput?: unknown };
    return parsed.lastInput;
  }
}

export interface Harness<P extends MonitorPlatform> {
  platform: P;
  controller: SourceController;
  log: EventLog;
  store: MemoryStore;
  notices: ControllerNotice[];
  states: ControllerState[];
  state(): ControllerState;
  messages(level?: 'info' | 'warn' | 'error'): string[];
}

export function createHarness<P extends MonitorPlatform>(
  platform: P,
  options: { store?: MemoryStore; timing?: ControllerTiming } = {},
): Harness<P> {
  const store = options.store ?? new MemoryStore();
  const log = new EventLog({ console: null, capacity: 1000, errorCapacity: 1000 });
  const settings = new Settings(store, (message) => {
    log.warn(message);
  });
  const controller = new SourceController(platform, settings, log, options.timing ?? DEFAULT_TIMING);
  const notices: ControllerNotice[] = [];
  const states: ControllerState[] = [];
  controller.onNotice((notice) => notices.push(notice));
  controller.subscribe((next) => states.push(next));
  return {
    platform,
    controller,
    log,
    store,
    notices,
    states,
    state: () => controller.getState(),
    messages: (level) =>
      log
        .entries()
        .filter((entry) => level === undefined || entry.level === level)
        .map((entry) => entry.message),
  };
}

/** Advances fake time and flushes the promise jobs it unblocks. */
export async function advance(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
}

/** Advances fake time up to an absolute instant (Date.now() is faked too). */
export async function advanceTo(instant: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(Math.max(0, instant - Date.now()));
}

/**
 * Lets chains of zero-delay callbacks finish. Under fake timers a zero-delay timer created while
 * timers run is scheduled 1 ms later, so a chain of N steps takes N ms; 50 ms covers every chain
 * in these tests and stays far below the controller's delays (1.5 s, 3 s, 8 s).
 */
export const SETTLE_MS = 50;

export async function settle(): Promise<void> {
  await vi.advanceTimersByTimeAsync(SETTLE_MS);
}

export function noticeKinds(notices: readonly ControllerNotice[]): string[] {
  return notices.map((notice) => {
    switch (notice.kind) {
      case 'switch-started':
        return `switch-started:${notice.target}:${notice.reason}`;
      case 'switched':
        return `switched:${notice.input}:${notice.order}`;
      case 'switch-failed':
        return `switch-failed:${notice.target}:${notice.error.code}`;
      case 'no-input':
        return 'no-input';
      case 'signal':
        return `signal:${notice.previous}->${notice.signal}`;
      case 'input-mismatch':
        return `input-mismatch:${notice.reported}!=${notice.expected}`;
      case 'error':
        return `error:${notice.error.operation}`;
    }
  });
}
