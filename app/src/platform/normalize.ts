/**
 * Pure helpers shared by both adapters and the core. No platform globals here.
 * User-visible text authored by the app is in Spanish, the UI language; native platform
 * messages are passed through verbatim.
 */
import { PlatformError, type SourceId, type VideoInfo } from './contracts';

/** How a call that already timed out finally ended. */
export type LateOutcome = { ok: true } | { ok: false; error: unknown };

/**
 * Rejects with PlatformError `timeout` when `promise` has not settled after `ms`. The platform
 * call itself cannot be cancelled: when it settles after the timeout, its outcome is passed to
 * `onLate` (if given) instead of being lost, so the caller can react to a late screen change.
 */
export function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  operation: string,
  onLate?: (outcome: LateOutcome) => void,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      reject(
        new PlatformError('timeout', operation, `Sin respuesta tras ${String(ms / 1000)} s`, null),
      );
    }, ms);
    promise.then(
      (value) => {
        if (timedOut) {
          onLate?.({ ok: true });
          return;
        }
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        if (timedOut) {
          onLate?.({ ok: false, error });
          return;
        }
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

/** One-line description of any error, for logs. */
export function describeError(error: unknown): string {
  if (error instanceof PlatformError) {
    const native = error.nativeName !== null ? `, ${error.nativeName}` : '';
    return `${error.operation}: ${error.message} [${error.code}${native}]`;
  }
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  return String(error);
}

export function sourceIdFor(port: number): SourceId {
  return `HDMI:${port}`;
}

/** Parses a stored or reported id; null unless it is exactly `HDMI:<positive integer>`. */
export function parseSourceId(value: unknown): SourceId | null {
  if (typeof value !== 'string') return null;
  const match = /^HDMI:([1-9]\d{0,2})$/.exec(value);
  return match ? sourceIdFor(Number(match[1])) : null;
}

export function portOf(id: SourceId): number {
  return Number(id.slice('HDMI:'.length));
}

/** Display name, e.g. `HDMI 2`. Aliases such as "Mac" or "PC" are P1. */
export function inputLabel(id: SourceId): string {
  return `HDMI ${String(portOf(id))}`;
}

/**
 * Some Samsung TVs report `frequency` in hundredths of Hz although the API documents Hz
 * (ADR 0002). Values above 1000 cannot be a real refresh rate in Hz, so they are divided.
 */
export function normalizeFrequency(raw: number): number {
  return raw > 1000 ? raw / 100 : raw;
}

export function toVideoInfo(width: number, height: number, rawFrequency: number): VideoInfo {
  return { width, height, reportedHz: normalizeFrequency(rawFrequency), rawFrequency };
}

/**
 * Chromium version from a user agent string. Desktop Chromium writes `Chrome/<version>`;
 * Samsung TVs write the bare version before the platform, e.g.
 * `... (KHTML, like Gecko) 120.0.6099.5/9.0 TV Safari/537.36`. Hypothesis for the QN90F until
 * its real user agent is read (docs/api-research.md, question 6).
 */
export function parseChromiumVersion(userAgent: string): string | null {
  const chrome = /Chrome\/(\d+(?:\.\d+){1,3})/.exec(userAgent);
  if (chrome?.[1] !== undefined) return chrome[1];
  const tv = /\b(\d{2,3}\.\d+\.\d+\.\d+)\/\d+(?:\.\d+)*\s+TV\b/.exec(userAgent);
  return tv?.[1] ?? null;
}

/**
 * True when the user agent says Tizen. Used to refuse the browser mock on a TV whose `tizen`
 * global is missing: there the app must show the failure instead (AGENTS.md).
 */
export function isTizenUserAgent(userAgent: string): boolean {
  return /\bTizen\b/i.test(userAgent) || /\bSMART-TV\b/i.test(userAgent);
}
