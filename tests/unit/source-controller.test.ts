/**
 * SourceController against a scripted platform, with the production timings (8 s per call,
 * 1.5 s grace, 3 s polling) and fake timers.
 *
 * Tests marked `it.fails` demonstrate a defect: they assert the behaviour the brief asks for and
 * currently fail. When the defect is fixed they start passing, Vitest reports them as failing,
 * and they must be turned into plain `it`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chooseStartupInput, DEFAULT_TIMING } from '../../app/src/core/source-controller';
import { PlatformError } from '../../app/src/platform/contracts';
import {
  advance,
  advanceTo,
  createHarness,
  MemoryStore,
  noticeKinds,
  settle,
  SETTLE_MS,
  type Harness,
} from '../fixtures/harness';
import {
  HANG,
  input,
  nativeError,
  ok,
  reject,
  ScriptedPlatform,
  type CallRecord,
} from '../fixtures/scripted-platform';

const { callTimeoutMs, signalGraceMs, pollIntervalMs } = DEFAULT_TIMING;
/** A setSource that answers after 3 s: within the timeout, but late for a newer request. */
const OK_LATE = ok(3000);
const OK_FAST = ok(0);

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

function last<T>(items: readonly T[]): T {
  const item = items[items.length - 1];
  if (item === undefined) throw new Error('empty list');
  return item;
}

function only<T>(items: readonly T[]): T {
  if (items.length !== 1) throw new Error(`expected exactly one item, got ${String(items.length)}`);
  return last(items);
}

async function started(platform = new ScriptedPlatform(), store?: MemoryStore): Promise<Harness<ScriptedPlatform>> {
  const h = createHarness(platform, store === undefined ? {} : { store });
  void h.controller.start();
  await settle();
  return h;
}

function selects(h: Harness<ScriptedPlatform>): string[] {
  return h.platform.sequence(['selectInput', 'showVideo']);
}

describe('chooseStartupInput', () => {
  it('prefers the saved input only while it is connected', () => {
    const inputs = [input(3), input(1, false), input(2)];
    expect(chooseStartupInput(inputs, 'HDMI:3')).toBe('HDMI:3');
    expect(chooseStartupInput(inputs, 'HDMI:1')).toBe('HDMI:2');
    expect(chooseStartupInput(inputs, 'HDMI:9')).toBe('HDMI:2');
    expect(chooseStartupInput(inputs, null)).toBe('HDMI:2');
  });

  it('returns null when nothing is connected or the list is empty', () => {
    expect(chooseStartupInput([input(1, false), input(2, false)], 'HDMI:1')).toBeNull();
    expect(chooseStartupInput([], null)).toBeNull();
  });
});

describe('startup', () => {
  it('shows the saved input when it is still connected', async () => {
    const h = await started(new ScriptedPlatform(), MemoryStore.withLastInput('HDMI:2'));
    expect(h.state()).toMatchObject({ phase: 'active', current: 'HDMI:2', target: null, error: null });
    expect(h.platform.tvInput).toBe('HDMI:2');
    expect(selects(h)).toEqual(['selectInput(HDMI:2)', 'showVideo']);
    expect(noticeKinds(h.notices)).toEqual(['switch-started:HDMI:2:startup', 'switched:HDMI:2:source-then-show']);
  });

  it('falls back to the first connected input when the saved one is disconnected, and saves it', async () => {
    const h = await started(new ScriptedPlatform(), MemoryStore.withLastInput('HDMI:3'));
    expect(h.state().current).toBe('HDMI:1');
    expect(h.store.lastInput()).toBe('HDMI:1');
  });

  it('uses the lowest connected port even if the platform lists ports out of order', async () => {
    const platform = new ScriptedPlatform();
    platform.inputs = [input(4), input(1, false), input(2)];
    const h = await started(platform);
    expect(h.state().current).toBe('HDMI:2');
  });

  it('re-reads the inputs before the change (twice in total at boot) and only then calls setSource', async () => {
    const h = await started();
    expect(h.platform.sequence(['listInputs', 'selectInput', 'showVideo'])).toEqual([
      'listInputs',
      'listInputs',
      'selectInput(HDMI:1)',
      'showVideo',
    ]);
  });

  it('start() twice does not discover twice', async () => {
    const h = await started();
    void h.controller.start();
    await settle();
    expect(h.platform.callsTo('listInputs')).toHaveLength(2);
    expect(h.platform.callsTo('selectInput')).toHaveLength(1);
  });

  it('with no input connected: idle, a no-input notice, no setSource, and the list keeps refreshing', async () => {
    const platform = new ScriptedPlatform();
    platform.inputs = [input(1, false), input(2, false)];
    const h = await started(platform);
    expect(h.state()).toMatchObject({ phase: 'idle', current: null, target: null });
    expect(noticeKinds(h.notices)).toEqual(['no-input']);
    expect(platform.callsTo('selectInput')).toHaveLength(0);

    // A cable is plugged in: the selector must be able to offer it on the next poll.
    platform.inputs = [input(1, false), input(2, true)];
    await advance(pollIntervalMs + SETTLE_MS);
    expect(h.state().inputs.find((item) => item.id === 'HDMI:2')?.connected).toBe(true);
    // The app never changes input on its own: the user picks it.
    expect(platform.callsTo('selectInput')).toHaveLength(0);
  });

  it('a discovery failure is an error with the platform detail, and the app keeps going', async () => {
    const platform = new ScriptedPlatform();
    platform.script('listInputs', reject(nativeError('systeminfo.getPropertyValue(VIDEOSOURCE)', 'SecurityError', 'permission-denied')));
    const h = await started(platform);
    expect(h.state().phase).toBe('error');
    expect(h.state().error?.code).toBe('permission-denied');
    expect(h.state().target).toBeNull();
    expect(noticeKinds(h.notices)).toEqual(['error:systeminfo.getPropertyValue(VIDEOSOURCE)']);
    expect(platform.callsTo('selectInput')).toHaveLength(0);
  });

  it('a discovery that never answers fails with timeout after 8 s, not before', async () => {
    const platform = new ScriptedPlatform();
    platform.script('listInputs', HANG);
    const h = createHarness(platform);
    void h.controller.start();
    await advance(callTimeoutMs - 1);
    expect(h.state().phase).toBe('starting');
    await advance(1 + SETTLE_MS);
    expect(h.state().phase).toBe('error');
    expect(h.state().error?.code).toBe('timeout');
  });

  it('a user choice made during discovery wins over the startup pick', async () => {
    const platform = new ScriptedPlatform();
    platform.script('listInputs', ok(3000));
    const h = createHarness(platform, { store: MemoryStore.withLastInput('HDMI:1') });
    void h.controller.start();
    await advance(1000);
    void h.controller.selectInput('HDMI:2');
    await advance(5000);
    expect(h.state().current).toBe('HDMI:2');
    expect(platform.sequence(['selectInput'])).toEqual(['selectInput(HDMI:2)']);
    expect(h.notices.filter((notice) => notice.kind === 'switch-started')).toHaveLength(1);
  });

  it('a failing store does not stop the change', async () => {
    const store = new MemoryStore();
    store.getThrows = new DOMException('denied', 'SecurityError');
    store.setThrows = new DOMException('full', 'QuotaExceededError');
    const h = await started(new ScriptedPlatform(), store);
    expect(h.state()).toMatchObject({ phase: 'active', current: 'HDMI:1' });
    expect(h.messages('warn').some((message) => message.includes('No se pudo guardar'))).toBe(true);
  });

  it('a resolution listener that cannot be added is logged and does not stop the boot', async () => {
    const platform = new ScriptedPlatform();
    platform.subscribeThrows = new PlatformError('not-supported', 'tvwindow.addVideoResolutionChangeListener', 'nope');
    const h = await started(platform);
    expect(h.state().phase).toBe('active');
    expect(h.messages('error').some((message) => message.includes('cambios de resolución'))).toBe(true);
  });
});

describe('call order fallback', () => {
  it('when setSource → show fails it tries show → setSource once, and remembers the order that worked', async () => {
    const platform = new ScriptedPlatform();
    platform.script('selectInput', reject(nativeError('tvwindow.setSource')));
    const h = await started(platform);
    expect(h.state()).toMatchObject({ phase: 'active', current: 'HDMI:1', callOrder: 'show-then-source' });
    expect(selects(h)).toEqual(['selectInput(HDMI:1)', 'showVideo', 'selectInput(HDMI:1)']);

    void h.controller.selectInput('HDMI:2');
    await settle();
    expect(selects(h).slice(3)).toEqual(['showVideo', 'selectInput(HDMI:2)']);
    expect(last(h.notices)).toMatchObject({ kind: 'switched', input: 'HDMI:2', order: 'show-then-source' });
  });

  it('a show() failure in the first order also triggers the reverse order', async () => {
    const platform = new ScriptedPlatform();
    platform.script('showVideo', reject(nativeError('tvwindow.show', 'NotSupportedError', 'not-supported')));
    const h = await started(platform);
    expect(h.state().callOrder).toBe('show-then-source');
    expect(selects(h)).toEqual(['selectInput(HDMI:1)', 'showVideo', 'showVideo', 'selectInput(HDMI:1)']);
  });

  it('when both orders fail: error with the last cause, one switch-failed notice, both causes in the log', async () => {
    const platform = new ScriptedPlatform();
    platform.script(
      'selectInput',
      reject(nativeError('tvwindow.setSource', 'UnknownError')),
      reject(nativeError('tvwindow.setSource', 'SecurityError', 'permission-denied')),
    );
    const h = await started(platform);
    expect(h.state()).toMatchObject({ phase: 'error', current: null, target: 'HDMI:1' });
    expect(h.state().error?.code).toBe('permission-denied');
    expect(h.state().error?.nativeName).toBe('SecurityError');
    expect(noticeKinds(h.notices)).toEqual(['switch-started:HDMI:1:startup', 'switch-failed:HDMI:1:permission-denied']);
    const warnings = h.messages('warn').filter((message) => message.startsWith('Falló el orden'));
    expect(warnings).toHaveLength(2);
    expect(warnings[0]).toContain('UnknownError');
    expect(warnings[1]).toContain('SecurityError');
    // Nothing was saved for an input that never showed.
    expect(h.store.lastInput()).toBeUndefined();
  });

  it('a retry after a failure succeeds and clears the error', async () => {
    const platform = new ScriptedPlatform();
    platform.script('selectInput', reject(nativeError('tvwindow.setSource')), reject(nativeError('tvwindow.setSource')));
    const h = await started(platform);
    expect(h.state().phase).toBe('error');

    void h.controller.selectInput('HDMI:1');
    await settle();
    expect(h.state()).toMatchObject({ phase: 'active', current: 'HDMI:1', target: null, error: null });
    // The failed attempt did not change the preferred order.
    expect(h.state().callOrder).toBe('source-then-show');
    expect(last(h.notices)).toMatchObject({ kind: 'switched', input: 'HDMI:1' });
  });

  it('a synchronous throw from the platform is handled like a rejection', async () => {
    const platform = new ScriptedPlatform();
    platform.script('selectInput', { kind: 'throw', error: new TypeError('setSource is not a function') });
    const h = await started(platform);
    expect(h.state()).toMatchObject({ phase: 'active', callOrder: 'show-then-source' });
    expect(h.messages('warn').some((message) => message.includes('setSource is not a function'))).toBe(true);
  });

  it('an input missing from the fresh list fails as invalid-source without calling setSource', async () => {
    const h = await started();
    h.platform.inputs = [input(1)];
    void h.controller.selectInput('HDMI:2');
    await settle();
    expect(h.state()).toMatchObject({ phase: 'error', target: 'HDMI:2', current: 'HDMI:1' });
    expect(h.state().error?.code).toBe('invalid-source');
    expect(h.platform.sequence(['selectInput'])).toEqual(['selectInput(HDMI:1)']);
  });

  it('a disconnected input is still attempted, with a warning', async () => {
    const h = await started();
    void h.controller.selectInput('HDMI:3');
    await settle();
    expect(h.state().current).toBe('HDMI:3');
    expect(h.messages('warn').some((message) => message.includes('HDMI 3 figura como desconectada'))).toBe(true);
  });
});

describe('timeout', () => {
  it('setSource without an answer: error with code timeout at 8 s, without trying the reverse order', async () => {
    // Was "reverse order at 8 s, error at 16 s". Decision B1/B5: a timeout is not a failure of
    // the order (the TV may still complete the call), so the reverse order is tried only when
    // the TV rejects or throws.
    const platform = new ScriptedPlatform();
    platform.setDefault('selectInput', HANG);
    const h = createHarness(platform);
    void h.controller.start();
    await settle();
    const first = only(platform.callsTo('selectInput'));

    await advanceTo(first.at + callTimeoutMs - 1);
    expect(h.state().phase).toBe('switching');
    await advanceTo(first.at + callTimeoutMs + SETTLE_MS);
    expect(h.state()).toMatchObject({ phase: 'error', current: null, target: 'HDMI:1' });
    expect(h.state().error).toMatchObject({ code: 'timeout', operation: 'selectInput' });
    expect(selects(h)).toEqual(['selectInput(HDMI:1)']);
    expect(noticeKinds(h.notices)).toEqual(['switch-started:HDMI:1:startup', 'switch-failed:HDMI:1:timeout']);
    expect(h.messages('error').some((message) => message.includes('sigue vigilada'))).toBe(true);
    expect(h.messages('warn').some((message) => message.startsWith('Falló el orden'))).toBe(false);
  });

  it('a show() without an answer also fails at 8 s with no reverse order', async () => {
    const platform = new ScriptedPlatform();
    platform.script('showVideo', HANG);
    const h = createHarness(platform);
    void h.controller.start();
    await advance(callTimeoutMs + SETTLE_MS);
    expect(h.state()).toMatchObject({ phase: 'error', target: 'HDMI:1' });
    expect(h.state().error).toMatchObject({ code: 'timeout', operation: 'showVideo' });
    expect(selects(h)).toEqual(['selectInput(HDMI:1)', 'showVideo']);
  });

  it('a timeout does not change the preferred order: the next change still starts with setSource', async () => {
    const platform = new ScriptedPlatform();
    platform.script('selectInput', HANG);
    const h = createHarness(platform);
    void h.controller.start();
    await advance(callTimeoutMs + SETTLE_MS);
    void h.controller.selectInput('HDMI:2');
    await settle();
    expect(selects(h)).toEqual(['selectInput(HDMI:1)', 'selectInput(HDMI:2)', 'showVideo']);
    expect(h.state()).toMatchObject({ phase: 'active', current: 'HDMI:2', callOrder: 'source-then-show' });
  });

  it('a new request after a timeout does not wait for the timed-out call', async () => {
    const platform = new ScriptedPlatform();
    platform.script('selectInput', HANG);
    const h = createHarness(platform);
    void h.controller.start();
    await advance(callTimeoutMs + SETTLE_MS);
    const requestedAt = Date.now();
    void h.controller.selectInput('HDMI:2');
    await settle();
    expect(h.state().current).toBe('HDMI:2');
    expect(last(platform.callsTo('selectInput')).at - requestedAt).toBeLessThan(SETTLE_MS);
    // The timed-out call is still pending on the platform: nothing cancelled it.
    expect(platform.callsTo('selectInput')[0]?.settled).toBe(false);
  });

  it('a late failure of the timed-out call changes nothing and is only logged', async () => {
    // Replaces "a late success does not change the state": a late success now completes the
    // change (decision a), see below), so only a late failure must leave everything as it was.
    const platform = new ScriptedPlatform();
    platform.setDefault('selectInput', HANG);
    const h = createHarness(platform);
    void h.controller.start();
    await advance(callTimeoutMs + 1000);
    expect(h.state().phase).toBe('error');
    const noticesBefore = h.notices.length;
    const screenCallsBefore = selects(h).length;

    only(platform.callsTo('selectInput')).finish({ error: nativeError('tvwindow.setSource') });
    await advance(signalGraceMs + pollIntervalMs);
    expect(h.state()).toMatchObject({ phase: 'error', current: null, target: 'HDMI:1' });
    expect(h.notices).toHaveLength(noticesBefore);
    expect(selects(h)).toHaveLength(screenCallsBefore);
    expect(h.messages('warn').some((message) => message.includes('fuera de plazo, con error'))).toBe(true);
  });
});

describe('serialisation', () => {
  it('the last request wins; intermediate requests never reach the platform', async () => {
    const platform = new ScriptedPlatform();
    platform.setDefault('selectInput', ok(1000));
    const h = await started(platform);
    await advance(1000);
    expect(h.state().current).toBe('HDMI:1');

    void h.controller.selectInput('HDMI:2');
    await advance(100);
    void h.controller.selectInput('HDMI:3');
    await advance(100);
    void h.controller.selectInput('HDMI:1');
    await advance(100);
    expect(h.state()).toMatchObject({ phase: 'switching', target: 'HDMI:1' });

    await advance(3000);
    expect(platform.sequence(['selectInput'])).toEqual(['selectInput(HDMI:1)', 'selectInput(HDMI:2)', 'selectInput(HDMI:1)']);
    expect(h.state()).toMatchObject({ phase: 'active', current: 'HDMI:1' });
    expect(platform.tvInput).toBe('HDMI:1');
    // The superseded change to HDMI 2 completed on the platform but was never reported.
    expect(h.notices.some((notice) => notice.kind === 'switched' && notice.input === 'HDMI:2')).toBe(false);
    expect(h.states.some((state) => state.current === 'HDMI:2')).toBe(false);
  });

  it('physical changes do not overlap while every call answers within the timeout', async () => {
    const platform = new ScriptedPlatform();
    platform.setDefault('selectInput', ok(2000));
    const h = await started(platform);
    for (const id of ['HDMI:2', 'HDMI:1', 'HDMI:2'] as const) {
      void h.controller.selectInput(id);
      await advance(500);
    }
    await advance(10_000);
    expect(platform.maxSelectInFlight).toBe(1);
    expect(h.state().current).toBe('HDMI:2');
    expect(platform.tvInput).toBe('HDMI:2');
  });

  it('a late callback of a superseded change is ignored', async () => {
    const platform = new ScriptedPlatform();
    platform.script('selectInput', OK_LATE);
    const h = await started(platform);
    // Startup change is still waiting for setSource (3 s).
    void h.controller.selectInput('HDMI:2');
    await advance(5000);
    expect(h.state().current).toBe('HDMI:2');
    expect(noticeKinds(h.notices).filter((kind) => kind.startsWith('switched'))).toEqual(['switched:HDMI:2:source-then-show']);
  });

  it('a late show() of a superseded change (its last step) is ignored: no state, notice or saved input', async () => {
    const platform = new ScriptedPlatform();
    const h = await started(platform);
    const writesBefore = h.store.writes;
    platform.script('showVideo', ok(3000));
    void h.controller.selectInput('HDMI:2');
    await advance(1000);
    void h.controller.selectInput('HDMI:1');
    await advance(5000);
    expect(h.states.some((state) => state.current === 'HDMI:2')).toBe(false);
    expect(h.notices.some((notice) => notice.kind === 'switched' && notice.input === 'HDMI:2')).toBe(false);
    expect(h.store.writes).toBe(writesBefore + 1);
    expect(h.store.lastInput()).toBe('HDMI:1');
    expect(h.state().current).toBe('HDMI:1');
  });

  it('a superseded change that hangs delays the newest request by the whole timeout', async () => {
    // Not a defect in itself (changes are serialised by design), but it is what the user sees:
    // the OSD says "Cambiando a HDMI 2…" for 8 s after the first setSource stops answering.
    const platform = new ScriptedPlatform();
    platform.script('selectInput', HANG);
    const h = createHarness(platform);
    void h.controller.start();
    await settle();
    const hung = only(platform.callsTo('selectInput'));
    void h.controller.selectInput('HDMI:2');
    await advanceTo(hung.at + callTimeoutMs - 1);
    expect(platform.sequence(['selectInput'])).toEqual(['selectInput(HDMI:1)']);
    expect(h.state()).toMatchObject({ phase: 'switching', target: 'HDMI:2' });
    await advanceTo(hung.at + callTimeoutMs + SETTLE_MS);
    expect(platform.sequence(['selectInput'])).toEqual(['selectInput(HDMI:1)', 'selectInput(HDMI:2)']);
    expect(h.state().current).toBe('HDMI:2');
  });
});

/**
 * setSource calls that overlap one that has not timed out yet. A new request after a timeout is
 * allowed to overlap the timed-out call (it must not wait for it indefinitely); nothing else is.
 */
function overlapsWithLiveSetSource(platform: ScriptedPlatform): string[] {
  const calls = platform.callsTo('selectInput');
  const overlaps: string[] = [];
  calls.forEach((call, index) => {
    for (const earlier of calls.slice(0, index)) {
      const pending = earlier.settledAt === null || earlier.settledAt > call.at;
      const timedOut = call.at - earlier.at >= callTimeoutMs;
      if (pending && !timedOut) {
        overlaps.push(`${String(call.args[0])}@${String(call.at)} overlaps ${String(earlier.args[0])}@${String(earlier.at)}`);
      }
    }
  });
  return overlaps;
}

describe('timed-out setSource that completes later: a) the change is still the latest', () => {
  it('setSource answers at 9 s: error at 8 s, then show, confirmation with getSource, active, time logged', async () => {
    // Replaces the B5 characterisation ("a slow but successful setSource is recorded as a failure
    // of setSource → show"): the slow call is no longer an order failure.
    const platform = new ScriptedPlatform();
    platform.script('selectInput', ok(callTimeoutMs + 1000));
    const h = createHarness(platform);
    void h.controller.start();
    await advance(callTimeoutMs + SETTLE_MS);
    expect(h.state()).toMatchObject({ phase: 'error', target: 'HDMI:1' });
    expect(platform.callsTo('showVideo')).toHaveLength(0);

    await advance(1000);
    expect(h.state()).toMatchObject({ phase: 'active', current: 'HDMI:1', target: null, error: null, callOrder: 'source-then-show' });
    expect(platform.sequence(['selectInput', 'showVideo', 'getActiveInput'])).toEqual([
      'selectInput(HDMI:1)',
      'showVideo',
      'getActiveInput',
    ]);
    expect(noticeKinds(h.notices)).toEqual([
      'switch-started:HDMI:1:startup',
      'switch-failed:HDMI:1:timeout',
      'switched:HDMI:1:source-then-show',
    ]);
    expect(h.messages('warn')).toContain('setSource de HDMI 1 (cambio #1) terminó bien tras 9 s, fuera de plazo');
    expect(h.messages('info').some((message) => /HDMI 1 mostrada con setSource → show, confirmada con getSource; el cambio tardó 9(,\d)? s/.test(message))).toBe(true);
    expect(h.messages('warn').some((message) => message.startsWith('Funcionó') || message.startsWith('Falló el orden'))).toBe(false);
    expect(platform.maxSelectInFlight).toBe(1);
    expect(h.store.lastInput()).toBe('HDMI:1');

    // The preferred order did not change either.
    void h.controller.selectInput('HDMI:2');
    await settle();
    expect(selects(h).slice(-2)).toEqual(['selectInput(HDMI:2)', 'showVideo']);
  });

  it('show() answers late: nothing else to call, confirmation and active', async () => {
    const platform = new ScriptedPlatform();
    platform.script('showVideo', ok(callTimeoutMs + 500));
    const h = createHarness(platform);
    void h.controller.start();
    await advance(callTimeoutMs + SETTLE_MS);
    expect(h.state().phase).toBe('error');
    await advance(1000);
    expect(h.state()).toMatchObject({ phase: 'active', current: 'HDMI:1' });
    expect(selects(h)).toEqual(['selectInput(HDMI:1)', 'showVideo']);
  });

  it('show → setSource order: a late setSource has nothing left to call before confirming', async () => {
    const platform = new ScriptedPlatform();
    platform.script('selectInput', reject(nativeError('tvwindow.setSource')));
    const h = await started(platform);
    expect(h.state().callOrder).toBe('show-then-source');
    platform.script('selectInput', ok(callTimeoutMs + 500));
    void h.controller.selectInput('HDMI:2');
    await advance(callTimeoutMs + SETTLE_MS);
    expect(h.state()).toMatchObject({ phase: 'error', target: 'HDMI:2' });
    await advance(1000);
    expect(h.state()).toMatchObject({ phase: 'active', current: 'HDMI:2', callOrder: 'show-then-source' });
    expect(selects(h).slice(3)).toEqual(['showVideo', 'selectInput(HDMI:2)']);
  });

  it('when getSource does not confirm the input, the change stays failed', async () => {
    const platform = new ScriptedPlatform();
    platform.script('selectInput', HANG);
    const h = createHarness(platform);
    void h.controller.start();
    await advance(callTimeoutMs + SETTLE_MS);
    only(platform.callsTo('selectInput')).finish();
    // Something else moves the TV before the confirmation reads it.
    platform.tvInput = 'HDMI:2';
    await settle();
    expect(h.state()).toMatchObject({ phase: 'error', current: null, target: 'HDMI:1' });
    expect(h.messages('warn')).toContain('El cambio a HDMI 1 no se confirma: la TV informa HDMI 2');
    expect(h.notices.some((notice) => notice.kind === 'switched')).toBe(false);
  });

  it('a late success while the app is hidden does nothing; resume applies the input', async () => {
    const platform = new ScriptedPlatform();
    platform.script('selectInput', HANG);
    const h = createHarness(platform);
    void h.controller.start();
    await advance(callTimeoutMs + SETTLE_MS);
    h.controller.suspend();
    only(platform.callsTo('selectInput')).finish();
    await settle();
    expect(platform.callsTo('showVideo')).toHaveLength(0);
    h.controller.resume();
    await settle();
    expect(h.state()).toMatchObject({ phase: 'active', current: 'HDMI:1' });
    expect(selects(h)).toEqual(['selectInput(HDMI:1)', 'selectInput(HDMI:1)', 'showVideo']);
  });
});

describe('timed-out setSource that completes later: b) a newer request exists', () => {
  /**
   * Startup to HDMI 1: setSource never answers, so the change fails at 8 s. The user then picks
   * HDMI 2, which works. Afterwards the TV completes the first setSource.
   * (Was: HANG, HANG and an error at 16 s; with no reverse order after a timeout, one HANG.)
   */
  async function lateCompletionAfterUserChange(): Promise<{
    h: Harness<ScriptedPlatform>;
    hung: CallRecord[];
    noticesBeforeLate: number;
  }> {
    const platform = new ScriptedPlatform();
    platform.script('selectInput', HANG);
    const h = createHarness(platform);
    void h.controller.start();
    await advance(callTimeoutMs + 1000);
    expect(h.state().phase).toBe('error');

    void h.controller.selectInput('HDMI:2');
    await settle();
    expect(h.state()).toMatchObject({ phase: 'active', current: 'HDMI:2' });
    expect(platform.tvInput).toBe('HDMI:2');

    const hung = platform.callsTo('selectInput').filter((call) => !call.settled);
    expect(hung).toHaveLength(1);
    await advance(2000);
    const noticesBeforeLate = h.notices.length;
    // HDMI 1's setSource finally completes on the TV.
    hung[0]?.finish();
    await advance(signalGraceMs + 2 * pollIntervalMs);
    return { h, hung, noticesBeforeLate };
  }

  it('applied: the newer input is applied once more and the OSD says so', async () => {
    // Replaces "what happens today: the TV shows HDMI 1, the app says HDMI 2".
    const { h, noticesBeforeLate } = await lateCompletionAfterUserChange();
    expect(h.platform.tvInput).toBe('HDMI:2');
    expect(h.state()).toMatchObject({ phase: 'active', current: 'HDMI:2', platformInput: 'HDMI:2', inputMismatch: null });
    expect(h.platform.sequence(['selectInput'])).toEqual(['selectInput(HDMI:1)', 'selectInput(HDMI:2)', 'selectInput(HDMI:2)']);
    expect(noticeKinds(h.notices.slice(noticesBeforeLate))).toEqual([
      'switch-started:HDMI:2:reconcile',
      'switched:HDMI:2:source-then-show',
    ]);
    expect(h.messages('warn')).toContain('El setSource tardío de HDMI 1 pudo cambiar la imagen: se reaplica HDMI 2 una vez');
  });

  it('the screen ends on the input the controller reports as current', async () => {
    const { h } = await lateCompletionAfterUserChange();
    expect(h.platform.tvInput).toBe(h.state().current);
  });

  it('a mismatch between the TV and the chosen input is surfaced (notice or phase) or resolved', async () => {
    const { h, noticesBeforeLate } = await lateCompletionAfterUserChange();
    const reported = h.state().platformInput;
    const later = h.notices.slice(noticesBeforeLate);
    const surfaced =
      h.state().phase !== 'active' ||
      later.some((notice) => notice.kind === 'error' || notice.kind === 'switch-failed') ||
      h.state().current === reported;
    expect(surfaced).toBe(true);
  });

  it('setSource calls overlap only with one that already timed out', async () => {
    // Was "setSource calls should never overlap" (maxSelectInFlight 1). Decision B1: a request
    // after a timeout must not wait indefinitely for the timed-out call, so that overlap is
    // allowed; any other one is not, and the re-application waits for nothing live.
    const { h } = await lateCompletionAfterUserChange();
    expect(overlapsWithLiveSetSource(h.platform)).toEqual([]);
    expect(h.platform.maxSelectInFlight).toBe(2);
  });

  it('same when the hung change is superseded by a newer request before its timeout', async () => {
    const platform = new ScriptedPlatform();
    platform.script('selectInput', HANG);
    const h = createHarness(platform);
    void h.controller.start();
    await settle();
    const hung = only(platform.callsTo('selectInput'));
    await advance(1000);
    void h.controller.selectInput('HDMI:2');
    await advanceTo(hung.at + callTimeoutMs + SETTLE_MS);
    expect(h.state().current).toBe('HDMI:2');
    await advance(1000);
    hung.finish();
    await advance(signalGraceMs + 2 * pollIntervalMs);
    expect(platform.tvInput).toBe(h.state().current);
    expect(platform.sequence(['selectInput'])).toEqual(['selectInput(HDMI:1)', 'selectInput(HDMI:2)', 'selectInput(HDMI:2)']);
    expect(overlapsWithLiveSetSource(platform)).toEqual([]);
  });

  it('in progress: the late call lands during the newer setSource; it is re-applied once, after it', async () => {
    const platform = new ScriptedPlatform();
    platform.script('selectInput', HANG, ok(3000));
    const h = createHarness(platform);
    void h.controller.start();
    await advance(callTimeoutMs + SETTLE_MS);
    void h.controller.selectInput('HDMI:2');
    await advance(1000);
    const newer = last(platform.callsTo('selectInput'));
    expect(newer.settled).toBe(false);
    only(platform.callsTo('selectInput').filter((call) => call.args[0] === 'HDMI:1')).finish();
    await advance(5000);
    expect(platform.sequence(['selectInput'])).toEqual(['selectInput(HDMI:1)', 'selectInput(HDMI:2)', 'selectInput(HDMI:2)']);
    const reapply = last(platform.callsTo('selectInput'));
    expect(reapply.at).toBeGreaterThanOrEqual(newer.settledAt ?? Number.POSITIVE_INFINITY);
    expect(overlapsWithLiveSetSource(platform)).toEqual([]);
    expect(h.state()).toMatchObject({ phase: 'active', current: 'HDMI:2' });
    expect(platform.tvInput).toBe('HDMI:2');
  });

  it('a late call that lands before the newer setSource starts needs no re-application', async () => {
    // HDMI 1 hangs; the newer change waits in listInputs; HDMI 1 lands; only then HDMI 2's
    // setSource runs, so it is the newest call and nothing is applied again.
    const platform = new ScriptedPlatform();
    platform.script('selectInput', HANG);
    const h = createHarness(platform);
    void h.controller.start();
    await advance(callTimeoutMs + SETTLE_MS);
    platform.script('listInputs', ok(2000));
    void h.controller.selectInput('HDMI:2');
    await advance(500);
    only(platform.callsTo('selectInput')).finish();
    await advance(5000);
    expect(platform.sequence(['selectInput'])).toEqual(['selectInput(HDMI:1)', 'selectInput(HDMI:2)']);
    expect(h.state()).toMatchObject({ phase: 'active', current: 'HDMI:2' });
    expect(platform.tvInput).toBe('HDMI:2');
  });

  it('when the newer change failed, nothing is re-applied', async () => {
    const platform = new ScriptedPlatform();
    platform.script('selectInput', HANG);
    const h = createHarness(platform);
    void h.controller.start();
    await advance(callTimeoutMs + SETTLE_MS);
    platform.script('selectInput', reject(nativeError('tvwindow.setSource')), reject(nativeError('tvwindow.setSource')));
    void h.controller.selectInput('HDMI:2');
    await settle();
    expect(h.state()).toMatchObject({ phase: 'error', target: 'HDMI:2' });
    platform.callsTo('selectInput')[0]?.finish();
    await advance(signalGraceMs + pollIntervalMs);
    expect(platform.callsTo('selectInput')).toHaveLength(3);
    expect(h.state()).toMatchObject({ phase: 'error', target: 'HDMI:2' });
    expect(h.messages('warn').some((message) => message.startsWith('No se reaplica ninguna entrada'))).toBe(true);
  });

  it('a late show() of an older change re-applies nothing: show() does not choose the input', async () => {
    const platform = new ScriptedPlatform();
    platform.script('showVideo', HANG);
    const h = createHarness(platform);
    void h.controller.start();
    await advance(callTimeoutMs + SETTLE_MS);
    void h.controller.selectInput('HDMI:2');
    await settle();
    platform.callsTo('showVideo')[0]?.finish();
    await advance(signalGraceMs + pollIntervalMs);
    expect(platform.sequence(['selectInput'])).toEqual(['selectInput(HDMI:1)', 'selectInput(HDMI:2)']);
    expect(h.state()).toMatchObject({ phase: 'active', current: 'HDMI:2' });
  });

  it('no loops: a re-application that also times out and lands late is not re-applied again; the mismatch is shown', async () => {
    const platform = new ScriptedPlatform();
    // HDMI 1 (startup) hangs, HDMI 2 (user) works, the re-application of HDMI 2 hangs, HDMI 3 works.
    platform.script('selectInput', HANG, OK_FAST, HANG);
    const h = createHarness(platform);
    void h.controller.start();
    await advance(callTimeoutMs + SETTLE_MS);
    void h.controller.selectInput('HDMI:2');
    await settle();
    platform.callsTo('selectInput')[0]?.finish();
    await settle();
    expect(h.state()).toMatchObject({ phase: 'switching', target: 'HDMI:2', switchReason: 'reconcile' });
    await advance(callTimeoutMs + SETTLE_MS);
    expect(h.state()).toMatchObject({ phase: 'error', target: 'HDMI:2' });

    void h.controller.selectInput('HDMI:3');
    await settle();
    expect(h.state()).toMatchObject({ phase: 'active', current: 'HDMI:3' });
    // The re-application's setSource lands late, over HDMI 3.
    platform.callsTo('selectInput')[2]?.finish();
    await advance(signalGraceMs + 3 * pollIntervalMs);
    expect(platform.sequence(['selectInput'])).toEqual([
      'selectInput(HDMI:1)',
      'selectInput(HDMI:2)',
      'selectInput(HDMI:2)',
      'selectInput(HDMI:3)',
    ]);
    expect(platform.tvInput).toBe('HDMI:2');
    expect(h.state()).toMatchObject({ phase: 'active', current: 'HDMI:3', inputMismatch: 'HDMI:2' });
    expect(noticeKinds(h.notices).filter((kind) => kind.startsWith('input-mismatch'))).toEqual(['input-mismatch:HDMI:2!=HDMI:3']);
    expect(h.messages('warn').some((message) => message.startsWith('No se reaplica otra vez'))).toBe(true);
  });
});

describe('polling with nothing shown (B3)', () => {
  it('after a failed change, polling reads the TV source and signal for the diagnostics', async () => {
    const platform = new ScriptedPlatform();
    platform.script('selectInput', reject(nativeError('tvwindow.setSource')), reject(nativeError('tvwindow.setSource')));
    const h = await started(platform);
    expect(h.state()).toMatchObject({ phase: 'error', current: null, target: 'HDMI:1' });
    // Replaces "what happens today: getSource is never read": the TV shows HDMI 1 after all.
    platform.tvInput = 'HDMI:1';
    await advance(signalGraceMs + SETTLE_MS);
    expect(h.state()).toMatchObject({ platformInput: 'HDMI:1', signal: 'present', phase: 'error' });
    expect(h.state().signalCheckedAt).not.toBeNull();
    expect(h.messages('info')).toContain('Sin entrada mostrada, la TV informa como fuente: HDMI 1');
    // Reading never changes the input.
    await advance(3 * pollIntervalMs);
    expect(platform.callsTo('selectInput')).toHaveLength(2);
    expect(platform.callsTo('getActiveInput').length).toBeGreaterThanOrEqual(4);
  });

  it('a failed discovery resumes the normal startup when polling reads the list again', async () => {
    const platform = new ScriptedPlatform();
    platform.script('listInputs', reject(nativeError('systeminfo.getPropertyValue(VIDEOSOURCE)')));
    const h = await started(platform, MemoryStore.withLastInput('HDMI:2'));
    expect(h.state()).toMatchObject({ phase: 'error', target: null });
    await advance(pollIntervalMs + SETTLE_MS);
    expect(h.state()).toMatchObject({ phase: 'active', current: 'HDMI:2', error: null });
    expect(noticeKinds(h.notices)).toEqual([
      'error:systeminfo.getPropertyValue(VIDEOSOURCE)',
      'switch-started:HDMI:2:startup',
      'switched:HDMI:2:source-then-show',
    ]);
    expect(h.messages('info')).toContain('La lista de entradas responde de nuevo: se retoma el arranque');
  });

  it('a recovered discovery with nothing connected goes to idle and clears the old error', async () => {
    const platform = new ScriptedPlatform();
    platform.script('listInputs', reject(nativeError('systeminfo.getPropertyValue(VIDEOSOURCE)')));
    platform.inputs = [input(1, false)];
    const h = await started(platform);
    await advance(pollIntervalMs + SETTLE_MS);
    expect(h.state()).toMatchObject({ phase: 'idle', error: null });
    expect(last(noticeKinds(h.notices))).toBe('no-input');
  });

  it('no automatic startup once the user has chosen, even if that change failed', async () => {
    const platform = new ScriptedPlatform();
    platform.script('listInputs', reject(nativeError('systeminfo.getPropertyValue(VIDEOSOURCE)')));
    platform.script('selectInput', reject(nativeError('tvwindow.setSource')), reject(nativeError('tvwindow.setSource')));
    const h = await started(platform);
    void h.controller.selectInput('HDMI:2');
    await settle();
    expect(h.state()).toMatchObject({ phase: 'error', current: null, target: 'HDMI:2' });
    await advance(signalGraceMs + 3 * pollIntervalMs);
    expect(platform.sequence(['selectInput'])).toEqual(['selectInput(HDMI:2)', 'selectInput(HDMI:2)']);
    expect(h.state().phase).toBe('error');
  });
});

describe('signal', () => {
  it('is not read during the 1.5 s grace after a change, then every 3 s', async () => {
    const h = await started();
    const switchedAt = only(h.platform.callsTo('showVideo')).at;
    expect(h.state()).toMatchObject({ signal: 'unknown', signalSettling: true });

    await advanceTo(switchedAt + signalGraceMs - 10);
    expect(h.platform.callsTo('getSignal')).toHaveLength(0);
    await advanceTo(switchedAt + signalGraceMs + SETTLE_MS);
    expect(h.platform.callsTo('getSignal')).toHaveLength(1);
    expect(h.state()).toMatchObject({ signal: 'present', signalSettling: false });

    await advanceTo(switchedAt + signalGraceMs + pollIntervalMs - 10);
    expect(h.platform.callsTo('getSignal')).toHaveLength(1);
    await advanceTo(switchedAt + signalGraceMs + pollIntervalMs + SETTLE_MS);
    expect(h.platform.callsTo('getSignal')).toHaveLength(2);
  });

  it('a resolution event during the grace does not read early; after the grace it reads at once', async () => {
    const h = await started();
    const switchedAt = only(h.platform.callsTo('showVideo')).at;
    await advance(500);
    h.platform.emitVideoChange();
    await settle();
    expect(h.platform.callsTo('getSignal')).toHaveLength(0);

    await advanceTo(switchedAt + signalGraceMs + 500);
    expect(h.platform.callsTo('getSignal')).toHaveLength(1);
    h.platform.emitVideoChange();
    await settle();
    expect(h.platform.callsTo('getSignal')).toHaveLength(2);
  });

  it('unknown (null on the TV) is never treated as absent', async () => {
    const platform = new ScriptedPlatform();
    platform.signal = 'unknown';
    const h = await started(platform);
    await advance(signalGraceMs + 3 * pollIntervalMs);
    expect(h.state().signal).toBe('unknown');
    expect(h.notices.some((notice) => notice.kind === 'signal')).toBe(false);
  });

  it('a getSignal failure counts as unknown, never as absent', async () => {
    const platform = new ScriptedPlatform();
    platform.setDefault('getSignal', reject(nativeError('tvwindow.getSource')));
    const h = await started(platform);
    await advance(signalGraceMs + 3 * pollIntervalMs);
    expect(h.state().signal).toBe('unknown');
    expect(h.notices.some((notice) => notice.kind === 'signal' && notice.signal === 'absent')).toBe(false);
    // Logged once, not on every poll.
    expect(h.messages('error').filter((message) => message.includes('UnknownError'))).toHaveLength(1);
  });

  it('a getSignal that never answers is unknown after the call timeout, and polling continues', async () => {
    const platform = new ScriptedPlatform();
    platform.script('getSignal', HANG);
    const h = await started(platform);
    await advance(signalGraceMs + callTimeoutMs + SETTLE_MS);
    expect(h.state().signal).toBe('unknown');
    expect(h.state().signalSettling).toBe(false);
    await advance(pollIntervalMs + SETTLE_MS);
    expect(h.platform.callsTo('getSignal')).toHaveLength(2);
    expect(h.state().signal).toBe('present');
  });

  it('losing the signal notifies once and never changes the input', async () => {
    const h = await started();
    await advance(signalGraceMs + SETTLE_MS);
    expect(h.state().signal).toBe('present');

    h.platform.signal = 'absent';
    h.platform.video = null;
    await advance(5 * pollIntervalMs);
    expect(h.state()).toMatchObject({ signal: 'absent', current: 'HDMI:1', phase: 'active' });
    expect(noticeKinds(h.notices).filter((kind) => kind.startsWith('signal'))).toEqual(['signal:present->absent']);
    expect(h.platform.callsTo('selectInput')).toHaveLength(1);
    expect(h.platform.callsTo('listInputs')).toHaveLength(2);

    h.platform.signal = 'present';
    await advance(pollIntervalMs + SETTLE_MS);
    expect(noticeKinds(h.notices).filter((kind) => kind.startsWith('signal'))).toEqual([
      'signal:present->absent',
      'signal:absent->present',
    ]);
    expect(h.platform.callsTo('selectInput')).toHaveLength(1);
  });

  it('a one-read signal drop on a mode change is not notified (debounce, B4)', async () => {
    // The PC changes mode (e.g. HDR on/off, 60 -> 165 Hz): the TV fires a resolution event and
    // the signal drops for a moment. The event makes the controller read at once; a single
    // `absent` read must not pop the OSD.
    const h = await started();
    await advance(signalGraceMs + SETTLE_MS);
    h.platform.signal = 'absent';
    h.platform.emitVideoChange();
    await settle();
    h.platform.signal = 'present';
    await advance(2 * pollIntervalMs);
    expect(h.notices.filter((notice) => notice.kind === 'signal')).toEqual([]);
  });

  it('no signal on the first reads after a change is notified once the debounce confirms it', async () => {
    // Was: notified on the first read. Decision B4 applies the debounce to every `absent`,
    // the first read after a change included; meanwhile the OSD keeps "comprobando señal…".
    const platform = new ScriptedPlatform();
    platform.signal = 'absent';
    const h = await started(platform);
    await advance(signalGraceMs + SETTLE_MS);
    expect(h.state()).toMatchObject({ signal: 'unknown', signalSettling: true, signalConfirming: true });
    expect(h.notices.some((notice) => notice.kind === 'signal')).toBe(false);
    await advance(pollIntervalMs);
    expect(h.state()).toMatchObject({ signal: 'absent', signalSettling: false, signalConfirming: false });
    expect(last(h.notices)).toMatchObject({ kind: 'signal', signal: 'absent' });
    expect(h.messages('info')).toContain('Señal de HDMI 1 tras el cambio: ausente');
  });

  it('a lost signal is shown after ~2 s and two reads; the raw read is logged at once', async () => {
    const h = await started();
    await advance(signalGraceMs + SETTLE_MS);
    h.platform.signal = 'absent';
    await advance(pollIntervalMs);
    expect(h.state()).toMatchObject({ signal: 'present', signalConfirming: true });
    expect(h.messages('info').some((message) => message.startsWith('Señal de HDMI 1: lectura «ausente»'))).toBe(true);
    expect(h.notices.some((notice) => notice.kind === 'signal')).toBe(false);
    await advance(pollIntervalMs);
    expect(h.state()).toMatchObject({ signal: 'absent', signalConfirming: false });
    expect(noticeKinds(h.notices).filter((kind) => kind.startsWith('signal'))).toEqual(['signal:present->absent']);
  });

  it('two absent reads closer than the debounce time wait for a third one', async () => {
    const h = await started();
    await advance(signalGraceMs + SETTLE_MS);
    h.platform.signal = 'absent';
    h.platform.emitVideoChange();
    await settle();
    h.platform.emitVideoChange();
    await settle();
    expect(h.platform.callsTo('getSignal')).toHaveLength(3);
    expect(h.state()).toMatchObject({ signal: 'present', signalConfirming: true });
    await advance(pollIntervalMs);
    expect(h.state().signal).toBe('absent');
  });

  it('the debounce time is configurable in ControllerTiming', async () => {
    const platform = new ScriptedPlatform();
    const h = createHarness(platform, { timing: { ...DEFAULT_TIMING, signalAbsentDebounceMs: 7000 } });
    void h.controller.start();
    await advance(signalGraceMs + SETTLE_MS);
    platform.signal = 'absent';
    await advance(3 * pollIntervalMs);
    // Reads at 0, 3 and 6 s since the first absent one: not 7 s yet.
    expect(h.state()).toMatchObject({ signal: 'present', signalConfirming: true });
    await advance(pollIntervalMs);
    expect(h.state().signal).toBe('absent');
  });

  it('unknown applies at once and cancels a pending absent', async () => {
    const h = await started();
    await advance(signalGraceMs + SETTLE_MS);
    h.platform.signal = 'absent';
    await advance(pollIntervalMs);
    expect(h.state().signalConfirming).toBe(true);
    h.platform.signal = 'unknown';
    await advance(pollIntervalMs);
    expect(h.state()).toMatchObject({ signal: 'unknown', signalConfirming: false });
    h.platform.signal = 'absent';
    await advance(pollIntervalMs);
    // A new absent run starts from scratch.
    expect(h.state()).toMatchObject({ signal: 'unknown', signalConfirming: true });
    expect(h.messages('info')).toContain('Señal de HDMI 1: lectura «desconocida»; la ausencia no se confirma');
  });

  it('the TV reporting another active input is recorded and warned once', async () => {
    const h = await started();
    h.platform.tvInput = 'HDMI:2';
    await advance(signalGraceMs + 3 * pollIntervalMs);
    expect(h.state().platformInput).toBe('HDMI:2');
    expect(h.messages('warn').filter((message) => message.startsWith('La TV informa'))).toHaveLength(1);
    expect(h.state().current).toBe('HDMI:1');
  });
});

describe('input mismatch', () => {
  it('another HDMI reported in two consecutive polls is notified once and never changes the input', async () => {
    const h = await started();
    await advance(signalGraceMs + SETTLE_MS);
    h.platform.tvInput = 'HDMI:2';
    await advance(pollIntervalMs);
    expect(h.state()).toMatchObject({ platformInput: 'HDMI:2', inputMismatch: null });
    expect(h.notices.some((notice) => notice.kind === 'input-mismatch')).toBe(false);
    await advance(pollIntervalMs);
    expect(h.state()).toMatchObject({ platformInput: 'HDMI:2', inputMismatch: 'HDMI:2', current: 'HDMI:1', phase: 'active' });
    expect(last(h.notices)).toEqual({ kind: 'input-mismatch', reported: 'HDMI:2', expected: 'HDMI:1' });
    await advance(5 * pollIntervalMs);
    expect(h.notices.filter((notice) => notice.kind === 'input-mismatch')).toHaveLength(1);
    expect(h.platform.callsTo('selectInput')).toHaveLength(1);

    h.platform.tvInput = 'HDMI:1';
    await advance(pollIntervalMs);
    expect(h.state()).toMatchObject({ platformInput: 'HDMI:1', inputMismatch: null });
  });

  it('a null report is not a mismatch and breaks the streak', async () => {
    const h = await started();
    await advance(signalGraceMs + SETTLE_MS);
    h.platform.tvInput = 'HDMI:2';
    await advance(pollIntervalMs);
    h.platform.tvInput = null;
    await advance(pollIntervalMs);
    h.platform.tvInput = 'HDMI:2';
    await advance(pollIntervalMs);
    expect(h.state().inputMismatch).toBeNull();
    h.platform.tvInput = null;
    for (let read = 0; read < 3; read += 1) await advance(pollIntervalMs);
    expect(h.state()).toMatchObject({ platformInput: null, inputMismatch: null });
    expect(h.notices.some((notice) => notice.kind === 'input-mismatch')).toBe(false);
  });

  it('a failed read neither confirms nor clears it', async () => {
    const h = await started();
    await advance(signalGraceMs + SETTLE_MS);
    h.platform.tvInput = 'HDMI:2';
    await advance(2 * pollIntervalMs);
    expect(h.state().inputMismatch).toBe('HDMI:2');
    h.platform.script('getActiveInput', reject(nativeError('tvwindow.getSource')));
    await advance(pollIntervalMs);
    expect(h.state().inputMismatch).toBe('HDMI:2');
    expect(h.notices.filter((notice) => notice.kind === 'input-mismatch')).toHaveLength(1);
  });

  it('a new change clears it', async () => {
    const h = await started();
    await advance(signalGraceMs + SETTLE_MS);
    h.platform.tvInput = 'HDMI:2';
    await advance(2 * pollIntervalMs);
    expect(h.state().inputMismatch).toBe('HDMI:2');
    void h.controller.selectInput('HDMI:2');
    await settle();
    expect(h.state()).toMatchObject({ current: 'HDMI:2', inputMismatch: null, platformInput: null });
  });
});

describe('suspend and resume', () => {
  it('nothing runs while hidden: no polling, no listener', async () => {
    const h = await started();
    await advance(signalGraceMs + SETTLE_MS);
    h.controller.suspend();
    const callsBefore = h.platform.calls.length;
    expect(h.platform.listeners.size).toBe(0);
    await advance(60_000);
    expect(h.platform.calls.length).toBe(callsBefore);
    expect(vi.getTimerCount()).toBe(0);
    expect(h.state().suspended).toBe(true);
  });

  it('resume re-applies the current input, re-subscribes once and polls after the grace', async () => {
    const h = await started(new ScriptedPlatform(), MemoryStore.withLastInput('HDMI:2'));
    for (let round = 0; round < 3; round += 1) {
      h.controller.suspend();
      h.controller.suspend();
      await advance(1000);
      h.controller.resume();
      h.controller.resume();
      await settle();
    }
    expect(h.platform.listeners.size).toBe(1);
    expect(h.platform.subscribeCount - h.platform.unsubscribeCount).toBe(1);
    expect(h.state()).toMatchObject({ phase: 'active', current: 'HDMI:2', suspended: false });
    expect(noticeKinds(h.notices).filter((kind) => kind.endsWith(':resume'))).toHaveLength(3);
    // Resume logs what the TV reports before changing anything.
    expect(h.platform.callsTo('getActiveInput').length).toBeGreaterThanOrEqual(3);
    const polls = h.platform.callsTo('getSignal').length;
    await advance(signalGraceMs + SETTLE_MS);
    expect(h.platform.callsTo('getSignal').length).toBe(polls + 1);
  });

  it('hidden during discovery: ends on the expected input and polls only once visible', async () => {
    const platform = new ScriptedPlatform();
    platform.script('listInputs', ok(1000));
    const h = createHarness(platform, { store: MemoryStore.withLastInput('HDMI:2') });
    void h.controller.start();
    await advance(500);
    h.controller.suspend();
    await advance(10_000);
    expect(platform.callsTo('getSignal')).toHaveLength(0);
    h.controller.resume();
    await advance(signalGraceMs + SETTLE_MS);
    expect(h.state()).toMatchObject({ phase: 'active', current: 'HDMI:2' });
    expect(platform.tvInput).toBe('HDMI:2');
    expect(platform.callsTo('getSignal')).toHaveLength(1);
  });

  it('hidden and back before discovery answers: one change, to the right input', async () => {
    const platform = new ScriptedPlatform();
    platform.script('listInputs', ok(1000));
    const h = createHarness(platform, { store: MemoryStore.withLastInput('HDMI:2') });
    void h.controller.start();
    await advance(200);
    h.controller.suspend();
    await advance(200);
    h.controller.resume();
    await advance(2000);
    expect(h.state()).toMatchObject({ phase: 'active', current: 'HDMI:2' });
    expect(platform.sequence(['selectInput'])).toEqual(['selectInput(HDMI:2)']);
  });

  it('resume after a failed discovery retries discovery', async () => {
    const platform = new ScriptedPlatform();
    platform.script('listInputs', reject(nativeError('systeminfo.getPropertyValue(VIDEOSOURCE)')));
    const h = await started(platform);
    expect(h.state().phase).toBe('error');
    h.controller.suspend();
    h.controller.resume();
    await settle();
    expect(h.state()).toMatchObject({ phase: 'active', current: 'HDMI:1', error: null });
  });

  it('back to the foreground in the middle of a user change keeps the requested input (B2)', async () => {
    // On the TV the page is paused while hidden, so a change that was running when the app was
    // hidden is still pending when it comes back: the pending target wins over state.current.
    const platform = new ScriptedPlatform();
    const h = await started(platform);
    platform.setDefault('selectInput', ok(5000));
    void h.controller.selectInput('HDMI:2');
    await advance(1000);
    h.controller.suspend();
    await advance(1000);
    h.controller.resume();
    await advance(15_000);
    expect(h.state().current).toBe('HDMI:2');
    expect(platform.tvInput).toBe('HDMI:2');
  });

  it('resume after a failed user change goes back to the last input that worked', async () => {
    const platform = new ScriptedPlatform();
    const h = await started(platform);
    platform.script('selectInput', reject(nativeError('tvwindow.setSource')), reject(nativeError('tvwindow.setSource')));
    void h.controller.selectInput('HDMI:2');
    await settle();
    expect(h.state()).toMatchObject({ phase: 'error', current: 'HDMI:1', target: 'HDMI:2' });
    h.controller.suspend();
    h.controller.resume();
    await settle();
    expect(h.state()).toMatchObject({ phase: 'active', current: 'HDMI:1', error: null });
  });
});

describe('dispose', () => {
  it('stops timers, removes the listener, disposes the platform and goes silent', async () => {
    const h = await started();
    await advance(signalGraceMs + SETTLE_MS);
    h.controller.dispose();
    h.controller.dispose();
    expect(h.platform.disposeCalls).toBe(1);
    expect(h.platform.listeners.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);

    const calls = h.platform.calls.length;
    const states = h.states.length;
    const notices = h.notices.length;
    h.platform.emitVideoChange();
    h.controller.suspend();
    h.controller.resume();
    await h.controller.selectInput('HDMI:2');
    await advance(60_000);
    expect(h.platform.calls.length).toBe(calls);
    expect(h.states.length).toBe(states);
    expect(h.notices.length).toBe(notices);
  });

  it('in the middle of a change: the pending result is dropped and show() is never called', async () => {
    const platform = new ScriptedPlatform();
    platform.script('selectInput', ok(1000));
    const h = createHarness(platform);
    void h.controller.start();
    await advance(500);
    const states = h.states.length;
    h.controller.dispose();
    await advance(callTimeoutMs + 1000);
    expect(platform.callsTo('showVideo')).toHaveLength(0);
    expect(h.states.length).toBe(states);
    expect(h.notices.some((notice) => notice.kind === 'switched')).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('with a call that never answers, no timer outlives the call timeout', async () => {
    const platform = new ScriptedPlatform();
    platform.setDefault('selectInput', HANG);
    const h = createHarness(platform);
    void h.controller.start();
    await settle();
    h.controller.dispose();
    await advance(callTimeoutMs);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('listeners, native viewer and exit', () => {
  it('a throwing state listener does not break the change', async () => {
    const platform = new ScriptedPlatform();
    const h = createHarness(platform);
    h.controller.subscribe(() => {
      throw new Error('render bug');
    });
    void h.controller.start();
    await settle();
    expect(h.state()).toMatchObject({ phase: 'active', current: 'HDMI:1' });
    expect(h.messages('error').some((message) => message.includes('render bug'))).toBe(true);
  });

  it('refreshInputs never rejects, even on a synchronous throw', async () => {
    const h = await started();
    h.platform.script('listInputs', { kind: 'throw', error: new Error('boom') });
    await expect(h.controller.refreshInputs()).resolves.toBeUndefined();
    expect(h.messages('error').some((message) => message.includes('boom'))).toBe(true);
  });

  it('opens the native viewer on the current input, or without one', async () => {
    const h = await started();
    void h.controller.openNativeViewer();
    await settle();
    expect(last(h.platform.callsTo('openNativeViewer')).args).toEqual(['HDMI:1']);

    const empty = createHarness(new ScriptedPlatform());
    void empty.controller.openNativeViewer();
    await settle();
    expect(last(empty.platform.callsTo('openNativeViewer')).args).toEqual([undefined]);
    expect(empty.notices).toEqual([]);
  });

  it('a native viewer failure becomes an error notice', async () => {
    const h = await started();
    h.platform.script('openNativeViewer', reject(nativeError('application.launch(org.tizen.tv-viewer)', 'NotFoundError', 'not-supported')));
    const done = h.controller.openNativeViewer();
    await settle();
    await done;
    expect(last(h.notices)).toMatchObject({ kind: 'error' });
    expect(last(noticeKinds(h.notices))).toBe('error:application.launch(org.tizen.tv-viewer)');
  });

  it('during a change: waits for its setSource, drops the rest of it and opens on its target', async () => {
    const platform = new ScriptedPlatform();
    const h = await started(platform);
    platform.script('selectInput', ok(2000));
    void h.controller.selectInput('HDMI:2');
    await advance(500);
    void h.controller.openNativeViewer();
    await advance(3000);
    const select = last(platform.callsTo('selectInput'));
    const viewer = only(platform.callsTo('openNativeViewer'));
    // The adapter's own setSource starts with the viewer call: never while another one is live.
    expect(viewer.at).toBeGreaterThanOrEqual(select.settledAt ?? Number.POSITIVE_INFINITY);
    expect(viewer.args).toEqual(['HDMI:2']);
    expect(selects(h).slice(2)).toEqual(['selectInput(HDMI:2)']);
    expect(h.notices.some((notice) => notice.kind === 'switched' && notice.input === 'HDMI:2')).toBe(false);

    // The viewer takes the screen and the app is hidden; back in the foreground the target wins.
    h.controller.suspend();
    h.controller.resume();
    await settle();
    expect(h.state()).toMatchObject({ phase: 'active', current: 'HDMI:2' });
  });

  it('queued changes are dropped: the viewer opens on the latest one, which never reaches the TV', async () => {
    const platform = new ScriptedPlatform();
    const h = await started(platform);
    platform.script('selectInput', ok(2000));
    void h.controller.selectInput('HDMI:2');
    await advance(100);
    void h.controller.selectInput('HDMI:3');
    await advance(100);
    void h.controller.openNativeViewer();
    await advance(3000);
    expect(platform.sequence(['selectInput'])).toEqual(['selectInput(HDMI:1)', 'selectInput(HDMI:2)']);
    expect(only(platform.callsTo('openNativeViewer')).args).toEqual(['HDMI:3']);
  });

  it('after a timeout it does not wait for the timed-out setSource', async () => {
    const platform = new ScriptedPlatform();
    platform.script('selectInput', HANG);
    const h = createHarness(platform);
    void h.controller.start();
    await advance(callTimeoutMs + SETTLE_MS);
    const requestedAt = Date.now();
    void h.controller.openNativeViewer();
    await settle();
    expect(only(platform.callsTo('openNativeViewer')).at - requestedAt).toBeLessThan(SETTLE_MS);
    expect(only(platform.callsTo('openNativeViewer')).args).toEqual(['HDMI:1']);
  });

  it('a request made before the viewer starts replaces it', async () => {
    const platform = new ScriptedPlatform();
    const h = await started(platform);
    platform.script('selectInput', ok(2000));
    void h.controller.selectInput('HDMI:2');
    await advance(500);
    void h.controller.openNativeViewer();
    void h.controller.selectInput('HDMI:3');
    await advance(5000);
    expect(platform.callsTo('openNativeViewer')).toHaveLength(0);
    expect(h.state()).toMatchObject({ phase: 'active', current: 'HDMI:3' });
  });

  it('if the viewer cannot open in the middle of a change, that change is completed', async () => {
    const platform = new ScriptedPlatform();
    const h = await started(platform);
    platform.script('selectInput', ok(2000));
    platform.script('openNativeViewer', reject(nativeError('application.launch(org.tizen.tv-viewer)', 'NotFoundError', 'not-supported')));
    void h.controller.selectInput('HDMI:2');
    await advance(500);
    void h.controller.openNativeViewer();
    await advance(3000);
    expect(noticeKinds(h.notices).slice(-3)).toEqual([
      'error:application.launch(org.tizen.tv-viewer)',
      'switch-started:HDMI:2:user',
      'switched:HDMI:2:source-then-show',
    ]);
    expect(h.state()).toMatchObject({ phase: 'active', current: 'HDMI:2' });
  });

  it('an exit failure becomes an error notice instead of an exception', async () => {
    const h = await started();
    h.platform.exitThrows = new PlatformError('unknown', 'application.getCurrentApplication().exit', 'nope', 'UnknownError');
    expect(() => {
      h.controller.exit();
    }).not.toThrow();
    expect(last(noticeKinds(h.notices))).toBe('error:application.getCurrentApplication().exit');
  });
});
