/**
 * Debounce for a lost signal. A mode change on the computer (HDR on/off, 60 -> 165 Hz) drops
 * the HDMI signal for a moment and the TV fires a resolution event, so a single `absent` read is
 * common and not worth telling the user about.
 *
 * `absent` is published only after it has been read at least twice and has lasted `delayMs` since
 * the first of those reads. `present` and `unknown` are published at once and cancel a pending
 * `absent`. Pure logic: time comes in with each read.
 */
import type { SignalState } from '../platform/contracts';

export interface SignalReading {
  /** Signal to show. */
  readonly signal: SignalState;
  /** True while an `absent` read waits for confirmation (`signal` still holds the old value). */
  readonly confirming: boolean;
}

/** An `absent` read must repeat at least this many times before it is published. */
const ABSENT_READS = 2;

export class SignalDebounce {
  private readonly delayMs: number;
  private published: SignalState = 'unknown';
  private absentSince: number | null = null;
  private absentReads = 0;

  constructor(delayMs: number) {
    this.delayMs = delayMs;
  }

  /** Forgets everything, e.g. after a change of input. */
  reset(): void {
    this.published = 'unknown';
    this.clearPending();
  }

  read(raw: SignalState, now: number): SignalReading {
    if (raw !== 'absent' || this.published === 'absent') {
      this.clearPending();
      this.published = raw;
      return { signal: raw, confirming: false };
    }
    this.absentSince ??= now;
    this.absentReads += 1;
    if (this.absentReads >= ABSENT_READS && now - this.absentSince >= this.delayMs) {
      this.clearPending();
      this.published = 'absent';
      return { signal: 'absent', confirming: false };
    }
    return { signal: this.published, confirming: true };
  }

  private clearPending(): void {
    this.absentSince = null;
    this.absentReads = 0;
  }
}
