import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlatformError } from '../../app/src/platform/contracts';
import {
  describeError,
  inputLabel,
  isTizenUserAgent,
  normalizeFrequency,
  parseChromiumVersion,
  parseSourceId,
  withTimeout,
} from '../../app/src/platform/normalize';
import { DESKTOP_USER_AGENT, TV_USER_AGENT } from '../fixtures/fake-tv';

const TIZEN_65_UA =
  'Mozilla/5.0 (SMART-TV; LINUX; Tizen 6.5) AppleWebKit/537.36 (KHTML, like Gecko) 85.0.4183.93/6.5 TV Safari/537.36';
const FIREFOX_UA = 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0';

describe('withTimeout', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('passes the value through and leaves no timer behind', async () => {
    await expect(withTimeout(Promise.resolve(7), 8000, 'op')).resolves.toBe(7);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('rejects with a PlatformError timeout at exactly the limit', async () => {
    let settled: unknown = 'pending';
    void withTimeout(new Promise<never>(() => undefined), 8000, 'tvwindow.setSource').then(
      () => {
        settled = 'resolved';
      },
      (error: unknown) => {
        settled = error;
      },
    );
    await vi.advanceTimersByTimeAsync(7999);
    expect(settled).toBe('pending');
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toBeInstanceOf(PlatformError);
    expect(settled).toMatchObject({ code: 'timeout', operation: 'tvwindow.setSource', message: 'Sin respuesta tras 8 s' });
  });

  it('a result that arrives after the timeout is dropped without an unhandled rejection', async () => {
    let finish: (value: string) => void = () => undefined;
    const late = new Promise<string>((resolve) => {
      finish = resolve;
    });
    const guarded = withTimeout(late, 1000, 'op');
    const caught = guarded.catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(1000);
    finish('late');
    await vi.advanceTimersByTimeAsync(0);
    expect(await caught).toMatchObject({ code: 'timeout' });
  });

  it('keeps the original rejection, wrapping non-Error values', async () => {
    const original = new PlatformError('permission-denied', 'op', 'x');
    await expect(withTimeout(Promise.reject(original), 1000, 'op')).rejects.toBe(original);
    // A platform that rejects with a bare value: it must still become an Error.
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- the case under test
    await expect(withTimeout(Promise.reject('bare'), 1000, 'op')).rejects.toThrow('bare');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('passes the outcome of a call that settles after the timeout to onLate, and only then', async () => {
    const outcomes: unknown[] = [];
    const onLate = (outcome: unknown): void => {
      outcomes.push(outcome);
    };
    let succeed: () => void = () => undefined;
    const slow = withTimeout(new Promise<void>((resolve) => { succeed = resolve; }), 1000, 'op', onLate);
    const timedOut = slow.catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await timedOut).toMatchObject({ code: 'timeout' });
    expect(outcomes).toEqual([]);
    succeed();
    await vi.advanceTimersByTimeAsync(0);
    expect(outcomes).toEqual([{ ok: true }]);

    let fail: (error: Error) => void = () => undefined;
    const failing = withTimeout(new Promise<void>((_resolve, rejectPromise) => { fail = rejectPromise; }), 1000, 'op', onLate);
    void failing.catch(() => undefined);
    await vi.advanceTimersByTimeAsync(1000);
    const late = new Error('late');
    fail(late);
    await vi.advanceTimersByTimeAsync(0);
    expect(outcomes).toEqual([{ ok: true }, { ok: false, error: late }]);

    // In time: onLate is never called.
    await expect(withTimeout(Promise.resolve(1), 1000, 'op', onLate)).resolves.toBe(1);
    expect(outcomes).toHaveLength(2);
  });
});

describe('parseSourceId', () => {
  it.each([
    ['HDMI:1', 'HDMI:1'],
    ['HDMI:4', 'HDMI:4'],
    ['HDMI:999', 'HDMI:999'],
    ['HDMI:0', null],
    ['HDMI:01', null],
    ['HDMI:1000', null],
    ['HDMI:-1', null],
    ['HDMI:1.5', null],
    ['hdmi:1', null],
    [' HDMI:1', null],
    ['HDMI:', null],
    [1, null],
    [null, null],
    [undefined, null],
    [{}, null],
  ])('%s -> %s', (raw, expected) => {
    expect(parseSourceId(raw)).toBe(expected);
  });
});

describe('normalizeFrequency', () => {
  it('leaves plausible Hz alone and divides values above 1000 (hundredths of Hz)', () => {
    expect(normalizeFrequency(60)).toBe(60);
    expect(normalizeFrequency(165)).toBe(165);
    expect(normalizeFrequency(240)).toBe(240);
    expect(normalizeFrequency(1000)).toBe(1000);
    expect(normalizeFrequency(16500)).toBe(165);
    expect(normalizeFrequency(14400)).toBe(144);
    expect(normalizeFrequency(5994)).toBeCloseTo(59.94, 10);
  });
});

describe('user agent helpers', () => {
  it('reads the Chromium version of TV and desktop user agents', () => {
    expect(parseChromiumVersion(TV_USER_AGENT)).toBe('120.0.6099.5');
    expect(parseChromiumVersion(TIZEN_65_UA)).toBe('85.0.4183.93');
    expect(parseChromiumVersion(DESKTOP_USER_AGENT)).toBe('131.0.6778.86');
    expect(parseChromiumVersion(FIREFOX_UA)).toBeNull();
    expect(parseChromiumVersion('')).toBeNull();
  });

  it('recognises TV user agents and nothing else', () => {
    expect(isTizenUserAgent(TV_USER_AGENT)).toBe(true);
    expect(isTizenUserAgent(TIZEN_65_UA)).toBe(true);
    expect(isTizenUserAgent('Mozilla/5.0 (SMART-TV; Linux; Tizen 2.4.0) AppleWebkit/538.1')).toBe(true);
    expect(isTizenUserAgent('Mozilla/5.0 (Linux; Tizen 9.0) TV')).toBe(true);
    expect(isTizenUserAgent(DESKTOP_USER_AGENT)).toBe(false);
    expect(isTizenUserAgent(FIREFOX_UA)).toBe(false);
    expect(isTizenUserAgent(navigator.userAgent)).toBe(false);
  });
});

describe('describeError and labels', () => {
  it('formats platform errors with code and native name', () => {
    expect(describeError(new PlatformError('timeout', 'listInputs', 'Sin respuesta tras 8 s'))).toBe('listInputs: Sin respuesta tras 8 s [timeout]');
    expect(describeError(new PlatformError('permission-denied', 'tvwindow.show', 'x', 'SecurityError'))).toBe(
      'tvwindow.show: x [permission-denied, SecurityError]',
    );
    expect(describeError(new TypeError('t'))).toBe('TypeError: t');
    expect(describeError('plain')).toBe('plain');
  });

  it('labels inputs for the OSD', () => {
    expect(inputLabel('HDMI:3')).toBe('HDMI 3');
  });
});
