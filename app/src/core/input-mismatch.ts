/**
 * Detects that the TV shows another HDMI than the one the app chose, e.g. because a setSource
 * that had timed out completed later, or the input was changed outside the app.
 *
 * A mismatch is stable after two consecutive polls report the same other HDMI. A null report
 * (no HDMI, or the TV could not tell) is not a mismatch and ends one. A failed read says nothing,
 * so it is not passed in at all. The app never changes input because of this: it only reports.
 */
import type { SourceId } from '../platform/contracts';

/** Consecutive reads of the same other input needed to call it stable. */
const STABLE_READS = 2;

export class InputMismatch {
  private candidate: SourceId | null = null;
  private reads = 0;

  reset(): void {
    this.candidate = null;
    this.reads = 0;
  }

  /** One successful read of what the TV reports. Returns the stable mismatch, or null. */
  read(reported: SourceId | null, expected: SourceId): SourceId | null {
    if (reported === null || reported === expected) {
      this.reset();
      return null;
    }
    if (reported === this.candidate) {
      this.reads += 1;
    } else {
      this.candidate = reported;
      this.reads = 1;
    }
    return this.reads >= STABLE_READS ? reported : null;
  }
}
