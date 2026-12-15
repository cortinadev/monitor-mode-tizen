import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RemoteInput, toRemoteAction, type KeyInput, type RemoteAction } from '../../app/src/ui/remote-navigation';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const KEYS = {
  ok: { keyCode: 13, key: 'Enter' },
  up: { keyCode: 38, key: 'ArrowUp' },
  down: { keyCode: 40, key: 'ArrowDown' },
  back: { keyCode: 10009, key: 'XF86Back' },
  escape: { keyCode: 27, key: 'Escape' },
  left: { keyCode: 37, key: 'ArrowLeft' },
} satisfies Record<string, KeyInput>;

function remote(): { input: RemoteInput; actions: RemoteAction[]; reports: string[] } {
  const actions: RemoteAction[] = [];
  const reports: string[] = [];
  const input = new RemoteInput({
    onAction: (action) => actions.push(action),
    report: (message) => reports.push(message),
  });
  return { input, actions, reports };
}

function repeat(key: KeyInput): KeyInput {
  return { ...key, repeat: true };
}

describe('toRemoteAction', () => {
  it.each([
    [13, '', 'ok'],
    [38, '', 'up'],
    [40, '', 'down'],
    [10009, '', 'back'],
    [27, '', 'back'],
    [0, 'Enter', 'ok'],
    [0, 'ArrowUp', 'up'],
    [0, 'ArrowDown', 'down'],
    [0, 'Escape', 'back'],
    [0, 'XF86Back', 'back'],
    [0, 'GoBack', 'back'],
  ] as const)('keyCode %d / key "%s" is %s', (keyCode, key, action) => {
    expect(toRemoteAction({ keyCode, key })).toBe(action);
  });

  it.each([
    [37, 'ArrowLeft'],
    [39, 'ArrowRight'],
    [10182, 'XF86Exit'],
    [10072, 'XF86Source'],
    [457, 'XF86Info'],
    [0, 'a'],
  ])('keyCode %d / key "%s" is not handled (left to the system or unused in P0)', (keyCode, key) => {
    expect(toRemoteAction({ keyCode, key })).toBeNull();
  });

  it('keyCode wins over key, as Tizen identifies remote keys by code', () => {
    expect(toRemoteAction({ keyCode: 38, key: 'Enter' })).toBe('up');
  });
});

describe('RemoteInput', () => {
  it('fires on release, not on press', () => {
    const { input, actions } = remote();
    expect(input.keyDown(KEYS.ok)).toBe(true);
    expect(actions).toEqual([]);
    expect(input.keyUp(KEYS.ok)).toBe(true);
    expect(actions).toEqual(['ok']);
  });

  it('a held key with auto-repeat fires exactly once, on release', () => {
    const { input, actions } = remote();
    input.keyDown(KEYS.down);
    for (let tick = 0; tick < 60; tick += 1) {
      vi.advanceTimersByTime(50);
      input.keyDown(repeat(KEYS.down));
    }
    expect(actions).toEqual([]);
    input.keyUp(KEYS.down);
    vi.advanceTimersByTime(10_000);
    expect(actions).toEqual(['down']);
  });

  it('auto-repeat without the repeat flag (some runtimes omit it) still fires once', () => {
    const { input, actions } = remote();
    for (let tick = 0; tick < 20; tick += 1) {
      input.keyDown(KEYS.up);
      vi.advanceTimersByTime(100);
    }
    input.keyUp(KEYS.up);
    vi.advanceTimersByTime(10_000);
    expect(actions).toEqual(['up']);
  });

  it('a key-up without its key-down (the OK that launched the app) is ignored but swallowed', () => {
    const { input, actions } = remote();
    expect(input.keyUp(KEYS.ok)).toBe(true);
    expect(actions).toEqual([]);
  });

  it('a key already held when the app started (repeat only) does nothing', () => {
    const { input, actions } = remote();
    input.keyDown(repeat(KEYS.ok));
    input.keyDown(repeat(KEYS.ok));
    input.keyUp(KEYS.ok);
    vi.advanceTimersByTime(10_000);
    expect(actions).toEqual([]);
  });

  it('a lost key-up completes the press once after 1.5 s and reports it; a late key-up adds nothing', () => {
    const { input, actions, reports } = remote();
    input.keyDown(KEYS.back);
    vi.advanceTimersByTime(1499);
    expect(actions).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(actions).toEqual(['back']);
    expect(reports.some((message) => message.includes('No llegó keyup'))).toBe(true);
    input.keyUp(KEYS.back);
    vi.advanceTimersByTime(10_000);
    expect(actions).toEqual(['back']);
  });

  it('10009 and Escape are both Back', () => {
    const { input, actions } = remote();
    input.keyDown(KEYS.back);
    input.keyUp(KEYS.back);
    input.keyDown(KEYS.escape);
    input.keyUp(KEYS.escape);
    expect(actions).toEqual(['back', 'back']);
  });

  it('unhandled keys are not swallowed and are reported once per press, not per repeat', () => {
    const { input, actions, reports } = remote();
    expect(input.keyDown(KEYS.left)).toBe(false);
    expect(input.keyDown(repeat(KEYS.left))).toBe(false);
    expect(input.keyUp(KEYS.left)).toBe(false);
    expect(reports).toHaveLength(1);
    expect(actions).toEqual([]);
  });

  it('reset() forgets pressed keys: no fallback fires and the key-up is ignored', () => {
    const { input, actions } = remote();
    input.keyDown(KEYS.ok);
    input.reset();
    vi.advanceTimersByTime(10_000);
    input.keyUp(KEYS.ok);
    expect(actions).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('overlapping presses of different keys each fire on their own release', () => {
    const { input, actions } = remote();
    input.keyDown(KEYS.up);
    input.keyDown(KEYS.down);
    input.keyUp(KEYS.down);
    input.keyUp(KEYS.up);
    expect(actions).toEqual(['down', 'up']);
  });

  it('a press that the action handler turns into a new press is not lost', () => {
    // E.g. OK opens the selector and the user presses OK again quickly.
    const { input, actions } = remote();
    for (let press = 0; press < 3; press += 1) {
      input.keyDown(KEYS.ok);
      input.keyUp(KEYS.ok);
    }
    expect(actions).toEqual(['ok', 'ok', 'ok']);
  });
});
