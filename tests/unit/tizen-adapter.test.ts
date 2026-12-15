/**
 * tizen-adapter.ts against fake `tizen` / `webapis` globals (tests/fixtures/fake-tv.ts).
 * Behaviour of the real TV is a hypothesis: these tests check the adapter's own logic.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PlatformError, type MonitorPlatform } from '../../app/src/platform/contracts';
import { createTizenPlatform, toPlatformError } from '../../app/src/platform/tizen-adapter';
import {
  DESKTOP_USER_AGENT,
  FakeTv,
  FakeWebApiException,
  HANG,
  hdmi,
  TV_USER_AGENT,
  webApiError,
  type FakeTvOptions,
} from '../fixtures/fake-tv';
import { settle } from '../fixtures/harness';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

interface Setup {
  tv: FakeTv;
  platform: MonitorPlatform;
  reports: string[];
}

function setup(options: FakeTvOptions = {}, configure?: (tv: FakeTv) => void): Setup {
  const tv = new FakeTv(options);
  configure?.(tv);
  const reports: string[] = [];
  const platform = createTizenPlatform({
    env: { tizen: tv.tizen, webapis: tv.webapis, userAgent: TV_USER_AGENT },
    report: (message) => reports.push(message),
  });
  if (platform === null) throw new Error('expected a platform');
  return { tv, platform, reports };
}

type Outcome<T> =
  | { state: 'fulfilled'; value: T }
  | { state: 'rejected'; error: unknown }
  | { state: 'pending' };

/** Runs the fake timers for `ms` (a short settle by default) and says how `promise` stands. */
async function outcome<T>(promise: Promise<T>, ms?: number): Promise<Outcome<T>> {
  let result: Outcome<T> = { state: 'pending' };
  void promise.then(
    (fulfilled) => {
      result = { state: 'fulfilled', value: fulfilled };
    },
    (error: unknown) => {
      result = { state: 'rejected', error };
    },
  );
  if (ms === undefined) await settle();
  else await vi.advanceTimersByTimeAsync(ms);
  return result;
}

async function value<T>(promise: Promise<T>): Promise<T> {
  const result = await outcome(promise);
  if (result.state !== 'fulfilled') throw new Error(`expected success, got ${result.state}`);
  return result.value;
}

async function failure(promise: Promise<unknown>): Promise<PlatformError> {
  const result = await outcome(promise);
  if (result.state !== 'rejected') throw new Error(`expected a rejection, got ${result.state}`);
  expect(result.error).toBeInstanceOf(PlatformError);
  return result.error as PlatformError;
}

describe('createTizenPlatform', () => {
  it('returns null without the tizen global (desktop browser)', () => {
    expect(createTizenPlatform({ env: { tizen: undefined, webapis: undefined, userAgent: DESKTOP_USER_AGENT } })).toBeNull();
  });

  it('returns a tizen platform when the global exists', () => {
    expect(setup().platform.kind).toBe('tizen');
  });
});

describe('listInputs', () => {
  it('keeps only HDMI ports with a valid number, sorted, with their connection state', async () => {
    const { platform } = setup({}, (tv) => {
      tv.connected = [
        hdmi(3),
        { type: 'TV', number: 1, signal: null },
        { type: 'hdmi', number: 1, signal: null },
        { type: 'AV', number: 2, signal: null },
        hdmi(0),
        hdmi(-1),
        hdmi(1.5),
        hdmi(Number.NaN),
      ];
      tv.disconnected = [hdmi(4), { type: 'COMP', number: 1, signal: null }];
    });
    expect(await value(platform.listInputs())).toEqual([
      { id: 'HDMI:1', port: 1, connected: true },
      { id: 'HDMI:3', port: 3, connected: true },
      { id: 'HDMI:4', port: 4, connected: false },
    ]);
  });

  it('a port listed twice keeps the connected entry, and only one entry', async () => {
    const { platform } = setup({}, (tv) => {
      tv.connected = [hdmi(2), hdmi(2)];
      tv.disconnected = [hdmi(2), hdmi(1), hdmi(1)];
    });
    expect(await value(platform.listInputs())).toEqual([
      { id: 'HDMI:1', port: 1, connected: false },
      { id: 'HDMI:2', port: 2, connected: true },
    ]);
  });

  it('tolerates missing connected / disconnected arrays', async () => {
    const tv = new FakeTv();
    const tizen = tv.tizen;
    const platform = createTizenPlatform({
      env: {
        tizen: {
          ...tizen,
          systeminfo: {
            getPropertyValue: (_property, onSuccess) => {
              setTimeout(() => {
                onSuccess({});
              }, 0);
            },
            getCapability: () => '9.0',
          },
        },
        webapis: undefined,
        userAgent: TV_USER_AGENT,
      },
    });
    if (platform === null) throw new Error('expected a platform');
    expect(await value(platform.listInputs())).toEqual([]);
  });

  it.each([
    ['SecurityError', 'permission-denied'],
    ['NotSupportedError', 'not-supported'],
    ['TypeMismatchError', 'unknown'],
    ['UnknownError', 'unknown'],
    ['InvalidValuesError', 'unknown'],
  ] as const)('an error callback with %s becomes %s and keeps the native name', async (name, code) => {
    const { tv, platform } = setup();
    tv.reply('getPropertyValue', { kind: 'error', error: webApiError(name, 'native text') });
    const error = await failure(platform.listInputs());
    expect(error).toMatchObject({ code, nativeName: name, message: 'native text', operation: 'systeminfo.getPropertyValue(VIDEOSOURCE)' });
  });

  it('a synchronous WebAPIException becomes a rejection, not a throw', async () => {
    const { tv, platform } = setup();
    tv.reply('getPropertyValue', { kind: 'throw', error: new FakeWebApiException('SecurityError') });
    const promises: Promise<unknown>[] = [];
    expect(() => {
      promises.push(platform.listInputs());
    }).not.toThrow();
    const [promise] = promises;
    if (promise === undefined) throw new Error('no promise');
    expect(await failure(promise)).toMatchObject({ code: 'permission-denied', nativeName: 'SecurityError' });
  });

  it('a thrown plain object (WebAPIException that is not an Error) is mapped too', async () => {
    const { tv, platform } = setup();
    tv.reply('getPropertyValue', { kind: 'throw', error: { name: 'NotSupportedError', message: 'no VIDEOSOURCE' } });
    expect(await failure(platform.listInputs())).toMatchObject({ code: 'not-supported', message: 'no VIDEOSOURCE' });
  });

  it('a missing systeminfo is not-supported', async () => {
    const { platform } = setup({ omit: ['systeminfo'] });
    expect(await failure(platform.listInputs())).toMatchObject({ code: 'not-supported' });
  });

  it('one malformed VIDEOSOURCE entry is skipped and reported; the others are listed', async () => {
    // Was BUG (low): a source without `type` made isHdmi() throw a TypeError, so the promise
    // rejected with a TypeError (not a PlatformError) and no input at all was listed.
    const { platform, reports } = setup({}, (tv) => {
      tv.connected = [hdmi(1), { number: 2 } as unknown as ReturnType<typeof hdmi>];
    });
    // The original expectation left out the fake TV's disconnected ports 3 and 4, which are
    // well formed and must still be listed.
    expect(await value(platform.listInputs())).toEqual([
      { id: 'HDMI:1', port: 1, connected: true },
      { id: 'HDMI:3', port: 3, connected: false },
      { id: 'HDMI:4', port: 4, connected: false },
    ]);
    expect(reports).toEqual(['VIDEOSOURCE: se ignora una fuente mal formada: {"number":2}']);
  });

  /** A platform whose VIDEOSOURCE answer is exactly `set`, whatever its shape. */
  function withVideoSource(set: unknown): { platform: MonitorPlatform; reports: string[] } {
    const tv = new FakeTv();
    const reports: string[] = [];
    const platform = createTizenPlatform({
      env: {
        tizen: {
          ...tv.tizen,
          systeminfo: {
            getPropertyValue: (_property, onSuccess) => {
              setTimeout(() => {
                onSuccess(set as Parameters<typeof onSuccess>[0]);
              }, 0);
            },
            getCapability: () => '9.0',
          },
        },
        webapis: undefined,
        userAgent: TV_USER_AGENT,
      },
      report: (message) => reports.push(message),
    });
    if (platform === null) throw new Error('expected a platform');
    return { platform, reports };
  }

  it('entries that are not objects, or lists that are not arrays, are skipped and reported too', async () => {
    const { platform, reports } = withVideoSource({
      connected: [null, 'HDMI1', hdmi(2), { type: 'HDMI', number: '3' }],
      disconnected: { 0: hdmi(4) },
    });
    expect(await value(platform.listInputs())).toEqual([{ id: 'HDMI:2', port: 2, connected: true }]);
    expect(reports).toHaveLength(4);
    expect(reports[3]).toContain('no es un array');
  });

  it('a null VIDEOSOURCE value lists nothing instead of crashing', async () => {
    const { platform } = withVideoSource(null);
    expect(await value(platform.listInputs())).toEqual([]);
  });
});

describe('selectInput', () => {
  it('passes the original VIDEOSOURCE object to setSource, for the MAIN window', async () => {
    const { tv, platform } = setup();
    await value(platform.listInputs());
    await value(platform.selectInput('HDMI:2'));
    const call = tv.callsTo('setSource')[0];
    expect(call?.args[0]).toBe(tv.connected[1]);
    expect(call?.args[1]).toBe('MAIN');
    expect(tv.active).toBe(tv.connected[1]);
  });

  it('reads VIDEOSOURCE first when the input was never listed, and uses the newest objects', async () => {
    const { tv, platform } = setup();
    await value(platform.selectInput('HDMI:1'));
    expect(tv.callsTo('getPropertyValue')).toHaveLength(1);
    expect(tv.callsTo('setSource')[0]?.args[0]).toBe(tv.connected[0]);

    // The TV hands out new objects on the next read: the adapter must not keep stale ones.
    const fresh = hdmi(1);
    tv.connected = [fresh, hdmi(2)];
    await value(platform.listInputs());
    await value(platform.selectInput('HDMI:1'));
    expect(tv.callsTo('setSource')[1]?.args[0]).toBe(fresh);
  });

  it('a disconnected port still gets its original object', async () => {
    const { tv, platform } = setup();
    await value(platform.selectInput('HDMI:3'));
    expect(tv.callsTo('setSource')[0]?.args[0]).toBe(tv.disconnected[0]);
  });

  it('an id that VIDEOSOURCE does not list is invalid-source and setSource is never called', async () => {
    const { tv, platform } = setup();
    const error = await failure(platform.selectInput('HDMI:9'));
    expect(error).toMatchObject({ code: 'invalid-source', operation: 'tvwindow.setSource', nativeName: null });
    expect(tv.callsTo('setSource')).toHaveLength(0);
  });

  it.each([
    ['SecurityError', 'permission-denied'],
    ['InvalidValuesError', 'invalid-source'],
    ['TypeMismatchError', 'unknown'],
    ['UnknownError', 'unknown'],
  ] as const)('setSource error %s becomes %s', async (name, code) => {
    const { tv, platform } = setup();
    tv.reply('setSource', { kind: 'error', error: webApiError(name) });
    expect(await failure(platform.selectInput('HDMI:1'))).toMatchObject({ code, nativeName: name, operation: 'tvwindow.setSource' });
    expect(tv.active).toBeNull();
  });

  it('a synchronous throw from setSource is a rejection with the mapped code', async () => {
    const { tv, platform } = setup();
    tv.reply('setSource', { kind: 'throw', error: new FakeWebApiException('TypeMismatchError', 'bad source') });
    expect(await failure(platform.selectInput('HDMI:1'))).toMatchObject({ code: 'unknown', nativeName: 'TypeMismatchError', message: 'bad source' });
  });

  it('a missing tvwindow is a not-supported rejection', async () => {
    const { platform } = setup({ omit: ['tvwindow'] });
    expect(await failure(platform.selectInput('HDMI:1'))).toMatchObject({ code: 'not-supported', operation: 'tvwindow.setSource' });
  });

  it('a setSource that never answers stays pending (the controller applies the timeout)', async () => {
    const { tv, platform } = setup();
    tv.reply('setSource', HANG);
    const result = await outcome(platform.selectInput('HDMI:1'), 60_000);
    expect(result.state).toBe('pending');
  });
});

describe('showVideo', () => {
  it('shows MAIN behind the HTML with the full-screen pixel rectangle', async () => {
    const { tv, platform } = setup();
    await value(platform.showVideo());
    expect(tv.callsTo('show')[0]?.args).toEqual([['0px', '0px', '1920px', '1080px'], 'MAIN', 'BEHIND']);
  });

  it.each(['InvalidValuesError', 'NotSupportedError'])(
    'when the pixel rectangle is refused with %s it retries once with percentages and reports it',
    async (name) => {
      const { tv, platform, reports } = setup();
      tv.reply('show', { kind: 'error', error: webApiError(name) });
      await value(platform.showVideo());
      expect(tv.callsTo('show').map((call) => call.args[0])).toEqual([
        ['0px', '0px', '1920px', '1080px'],
        ['0%', '0%', '100%', '100%'],
      ]);
      expect(reports.some((message) => message.includes(name))).toBe(true);
      const rect = await value(platform.getWindowRect());
      expect(rect.requested).toEqual(['0%', '0%', '100%', '100%']);
    },
  );

  it('a synchronous InvalidValuesError also takes the percentage fallback', async () => {
    const { tv, platform } = setup();
    tv.reply('show', { kind: 'throw', error: new FakeWebApiException('InvalidValuesError') });
    await value(platform.showVideo());
    expect(tv.shownRects).toEqual([['0%', '0%', '100%', '100%']]);
  });

  it('other errors are not retried, and show() InvalidValuesError is not "invalid-source"', async () => {
    const { tv, platform } = setup();
    tv.reply('show', { kind: 'error', error: webApiError('SecurityError') });
    expect(await failure(platform.showVideo())).toMatchObject({ code: 'permission-denied' });
    expect(tv.callsTo('show')).toHaveLength(1);

    tv.reply('show', { kind: 'error', error: webApiError('InvalidValuesError') }, { kind: 'error', error: webApiError('InvalidValuesError') });
    expect(await failure(platform.showVideo())).toMatchObject({ code: 'unknown', nativeName: 'InvalidValuesError', operation: 'tvwindow.show' });
    expect(tv.callsTo('show')).toHaveLength(3);
  });
});

describe('getActiveInput and getSignal', () => {
  it('maps getSource(MAIN) to an HDMI id, or null', async () => {
    const { tv, platform } = setup();
    expect(await value(platform.getActiveInput())).toBeNull();
    tv.active = hdmi(2);
    expect(await value(platform.getActiveInput())).toBe('HDMI:2');
    tv.active = { type: 'TV', number: 1, signal: true };
    expect(await value(platform.getActiveInput())).toBeNull();
    tv.active = hdmi(0);
    expect(await value(platform.getActiveInput())).toBeNull();
  });

  it.each([
    [true, 'present'],
    [false, 'absent'],
    [null, 'unknown'],
    [undefined, 'unknown'],
  ] as const)('signal %s is %s', async (signal, expected) => {
    const { tv, platform } = setup();
    tv.active = hdmi(1);
    tv.getSourceResult = () => ({ type: 'HDMI', number: 1, ...(signal === undefined ? {} : { signal }) });
    expect(await value(platform.getSignal())).toBe(expected);
  });

  it('no source at all is unknown, never absent', async () => {
    const { platform } = setup();
    expect(await value(platform.getSignal())).toBe('unknown');
  });

  it('a throwing getSource rejects with a PlatformError instead of throwing', async () => {
    const { tv, platform } = setup();
    tv.getSourceThrows = new FakeWebApiException('SecurityError');
    expect(await failure(platform.getSignal())).toMatchObject({ code: 'permission-denied', operation: 'tvwindow.getSource' });
    expect(await failure(platform.getActiveInput())).toMatchObject({ code: 'permission-denied' });
  });

  it('getSource returning undefined gives null, like null', async () => {
    // Was BUG (low): `undefined` passed the `=== null` check and isHdmi(undefined) threw.
    const { tv, platform } = setup();
    tv.getSourceResult = () => undefined as unknown as null;
    expect(await value(platform.getActiveInput())).toBeNull();
    expect(await value(platform.getSignal())).toBe('unknown');
  });

  it('a malformed getSource value is null/unknown and reported, never a TypeError', async () => {
    const { tv, platform, reports } = setup();
    tv.getSourceResult = () => ({ number: 1, signal: true }) as unknown as ReturnType<typeof hdmi>;
    expect(await value(platform.getActiveInput())).toBeNull();
    expect(await value(platform.getSignal())).toBe('unknown');
    expect(reports[0]).toContain('getSource(MAIN) devolvió un valor mal formado');
  });
});

describe('unexpected platform data never leaks a TypeError', () => {
  it('a getRect answer that is not a list rejects with a PlatformError for tvwindow.getRect', async () => {
    const { tv, platform } = setup();
    tv.effectiveRect = null as unknown as readonly string[];
    expect(await failure(platform.getWindowRect())).toMatchObject({ operation: 'tvwindow.getRect', nativeName: 'TypeError' });
  });

  it('a resolution that is not an object, or has non-numeric fields, is null', async () => {
    const { tv, platform } = setup();
    tv.resolution = 5 as unknown as null;
    expect(await value(platform.getVideoInfo())).toBeNull();
    tv.resolution = { width: '3840', height: 2160, frequency: 60 } as unknown as null;
    expect(await value(platform.getVideoInfo())).toBeNull();
  });
});

describe('getVideoInfo', () => {
  it.each([
    [60, 60],
    [16500, 165],
    [12000, 120],
    [5994, 59.94],
    [2397, 23.97],
    [165, 165],
    [1000, 1000],
    [1001, 10.01],
    [0, 0],
  ])('raw frequency %d is reported as %d Hz and kept raw', async (raw, hz) => {
    const { tv, platform } = setup();
    tv.resolution = { width: 3840, height: 2160, frequency: raw };
    expect(await value(platform.getVideoInfo())).toEqual({ width: 3840, height: 2160, reportedHz: hz, rawFrequency: raw });
  });

  it('null or non-finite values give null; zeros are reported verbatim', async () => {
    const { tv, platform } = setup();
    tv.resolution = null;
    expect(await value(platform.getVideoInfo())).toBeNull();
    tv.resolution = { width: Number.NaN, height: 2160, frequency: 60 };
    expect(await value(platform.getVideoInfo())).toBeNull();
    tv.resolution = { width: 3840, height: 2160, frequency: Number.POSITIVE_INFINITY };
    expect(await value(platform.getVideoInfo())).toBeNull();
    tv.resolution = { width: 0, height: 0, frequency: 0 };
    expect(await value(platform.getVideoInfo())).toEqual({ width: 0, height: 0, reportedHz: 0, rawFrequency: 0 });
  });

  it('a throwing getVideoResolution rejects', async () => {
    const { tv, platform } = setup();
    tv.getVideoResolutionThrows = new FakeWebApiException('UnknownError');
    expect(await failure(platform.getVideoInfo())).toMatchObject({ operation: 'tvwindow.getVideoResolution', nativeName: 'UnknownError' });
  });
});

describe('getDeviceInfo', () => {
  it('reads versions, model and firmware', async () => {
    const { platform } = setup();
    expect(await value(platform.getDeviceInfo())).toEqual({
      tizenVersion: '9.0',
      chromiumVersion: '120.0.6099.5',
      model: 'QN43QN90F (QN43QN90FAT)',
      firmware: 'T-PTMAKUC-0000.0',
    });
  });

  it('without webapis (webapis.js not loaded): model and firmware are null and it is reported', async () => {
    const { platform, reports } = setup({ webapis: 'none' });
    const info = await value(platform.getDeviceInfo());
    expect(info).toMatchObject({ tizenVersion: '9.0', model: null, firmware: null });
    expect(reports.some((message) => message.includes('webapis.js'))).toBe(true);
  });

  it('without productinfo it is reported and fields are null', async () => {
    const { platform, reports } = setup({ webapis: 'no-productinfo' });
    expect(await value(platform.getDeviceInfo())).toMatchObject({ model: null, firmware: null });
    expect(reports.some((message) => message.includes('productinfo'))).toBe(true);
  });

  it('a throwing or non-string capability gives null and a report, never an error', async () => {
    const throwing = setup({}, (tv) => {
      tv.capabilityThrows = new FakeWebApiException('SecurityError');
    });
    expect((await value(throwing.platform.getDeviceInfo())).tizenVersion).toBeNull();
    expect(throwing.reports.some((message) => message.includes('platform.version'))).toBe(true);

    const numeric = setup({}, (tv) => {
      tv.platformVersion = 9;
    });
    expect((await value(numeric.platform.getDeviceInfo())).tizenVersion).toBeNull();
  });

  it('the same model from both getters is shown once', async () => {
    const { platform } = setup({}, (tv) => {
      tv.model = 'QN43QN90F';
    });
    expect((await value(platform.getDeviceInfo())).model).toBe('QN43QN90F');
  });
});

describe('onVideoChange and dispose', () => {
  it('each subscription has its own listener id; unsubscribing twice removes it once', () => {
    const { tv, platform } = setup();
    const calls: string[] = [];
    const offA = platform.onVideoChange(() => calls.push('a'));
    const offB = platform.onVideoChange(() => calls.push('b'));
    tv.emitResolutionChange();
    expect(calls).toEqual(['a', 'b']);

    offA();
    offA();
    expect(tv.removedListenerIds).toEqual([1]);
    tv.emitResolutionChange();
    expect(calls).toEqual(['a', 'b', 'b']);

    platform.dispose();
    expect(tv.removedListenerIds).toEqual([1, 2]);
    expect(tv.resolutionListeners.size).toBe(0);
    offB();
    expect(tv.removedListenerIds).toEqual([1, 2]);
  });

  it('a failing remove is reported, not thrown', () => {
    const { tv, platform, reports } = setup();
    const off = platform.onVideoChange(() => undefined);
    tv.removeListenerThrows = new FakeWebApiException('UnknownError');
    expect(off).not.toThrow();
    expect(reports.some((message) => message.includes('removeVideoResolutionChangeListener'))).toBe(true);
  });

  it('a failing add throws a PlatformError synchronously, as the contract says', () => {
    const { tv, platform } = setup();
    tv.addListenerThrows = new FakeWebApiException('SecurityError');
    expect(() => platform.onVideoChange(() => undefined)).toThrow(PlatformError);
  });
});

describe('openNativeViewer', () => {
  it('with an input: setSource with the original object, then launch the TV viewer', async () => {
    const { tv, platform } = setup();
    await value(platform.openNativeViewer('HDMI:2'));
    expect(tv.calls.filter((call) => call.api === 'setSource' || call.api === 'launch').map((call) => call.api)).toEqual(['setSource', 'launch']);
    expect(tv.callsTo('setSource')[0]?.args[0]).toBe(tv.connected[1]);
    expect(tv.launched).toEqual(['org.tizen.tv-viewer']);
  });

  it('without an input: only launch', async () => {
    const { tv, platform } = setup();
    await value(platform.openNativeViewer());
    expect(tv.callsTo('setSource')).toHaveLength(0);
    expect(tv.launched).toEqual(['org.tizen.tv-viewer']);
  });

  it('a failing setSource is reported and the viewer still opens', async () => {
    const { tv, platform, reports } = setup();
    tv.reply('setSource', { kind: 'error', error: webApiError('UnknownError') });
    await value(platform.openNativeViewer('HDMI:1'));
    expect(tv.launched).toEqual(['org.tizen.tv-viewer']);
    expect(reports.some((message) => message.includes('Se abre igualmente'))).toBe(true);
  });

  it('a hanging setSource delays the launch by 4 s at most', async () => {
    const { tv, platform } = setup();
    tv.reply('setSource', HANG);
    const promise = platform.openNativeViewer('HDMI:1');
    expect((await outcome(promise, 3900)).state).toBe('pending');
    expect(tv.launched).toEqual([]);
    expect((await outcome(promise, 200)).state).toBe('fulfilled');
    expect(tv.launched).toEqual(['org.tizen.tv-viewer']);
  });

  it('launch errors are mapped (NotFoundError is not-supported)', async () => {
    const { tv, platform } = setup();
    tv.reply('launch', { kind: 'error', error: webApiError('NotFoundError') });
    expect(await failure(platform.openNativeViewer())).toMatchObject({ code: 'not-supported', nativeName: 'NotFoundError' });
  });

  it('without tizen.application it fails before touching the input', async () => {
    const { tv, platform } = setup({ omit: ['application'] });
    expect(await failure(platform.openNativeViewer('HDMI:1'))).toMatchObject({ code: 'not-supported' });
    expect(tv.callsTo('setSource')).toHaveLength(0);
  });
});

describe('exit, window rect and screensaver', () => {
  it('exit calls the current application and maps a throw synchronously', () => {
    const { tv, platform } = setup();
    platform.exit();
    expect(tv.exitCalls).toBe(1);
    tv.exitThrows = new FakeWebApiException('UnknownError');
    expect(() => {
      platform.exit();
    }).toThrow(PlatformError);
  });

  it('getWindowRect reports null as requested before any show()', async () => {
    const { tv, platform } = setup();
    tv.effectiveRect = ['0px', '0px', '3840px', '2160px'];
    expect(await value(platform.getWindowRect())).toEqual({ requested: null, effective: ['0px', '0px', '3840px', '2160px'] });
  });

  it('disableScreenSaver uses SCREEN_SAVER_OFF, or 0 when the constant is missing', async () => {
    const { tv, platform } = setup({}, (fake) => {
      fake.screenSaverOffConstant = 7;
    });
    await value(platform.disableScreenSaver());
    expect(tv.callsTo('setScreenSaver')[0]?.args).toEqual([7]);

    const fallback = setup({}, (fake) => {
      fake.screenSaverOffConstant = undefined;
    });
    await value(fallback.platform.disableScreenSaver());
    expect(fallback.tv.callsTo('setScreenSaver')[0]?.args).toEqual([0]);
  });

  it('disableScreenSaver is not-supported without webapis or appcommon, and maps callback errors', async () => {
    expect(await failure(setup({ webapis: 'none' }).platform.disableScreenSaver())).toMatchObject({ code: 'not-supported' });
    expect(await failure(setup({ webapis: 'no-appcommon' }).platform.disableScreenSaver())).toMatchObject({ code: 'not-supported' });
    const { tv, platform } = setup();
    tv.reply('setScreenSaver', { kind: 'error', error: webApiError('SecurityError') });
    expect(await failure(platform.disableScreenSaver())).toMatchObject({ code: 'permission-denied' });
  });
});

describe('toPlatformError', () => {
  it('keeps a PlatformError, and copes with empty names and non-objects', () => {
    const original = new PlatformError('timeout', 'x', 'y');
    expect(toPlatformError(original, 'other')).toBe(original);
    expect(toPlatformError({ name: '', message: '' }, 'op')).toMatchObject({ code: 'unknown', nativeName: null, operation: 'op' });
    expect(toPlatformError('boom', 'op')).toMatchObject({ code: 'unknown', message: 'boom', nativeName: null });
    expect(toPlatformError(null, 'op')).toMatchObject({ code: 'unknown', message: 'null' });
    expect(toPlatformError({ name: 'NotFoundError' }, 'op')).toMatchObject({ code: 'not-supported', message: 'NotFoundError' });
  });
});
