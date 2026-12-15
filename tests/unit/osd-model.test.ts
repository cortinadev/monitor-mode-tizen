import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INITIAL_STATE, type ControllerState } from '../../app/src/core/source-controller';
import { PlatformError, type SourceId } from '../../app/src/platform/contracts';
import { OsdModel, type OsdHost } from '../../app/src/ui/osd-model';
import { input } from '../fixtures/scripted-platform';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const AUTO_HIDE_MS = 5000;

function state(patch: Partial<ControllerState> = {}): ControllerState {
  return { ...INITIAL_STATE, inputs: [input(1), input(2), input(3, false)], ...patch };
}

const ACTIVE = state({ phase: 'active', current: 'HDMI:1' });

function setup(initial: ControllerState = ACTIVE): {
  model: OsdModel;
  calls: string[];
  changes: () => number;
} {
  const calls: string[] = [];
  const host: OsdHost = {
    selectInput: (id: SourceId) => calls.push(`select:${id}`),
    refreshInputs: () => calls.push('refresh'),
    openNativeViewer: () => calls.push('native'),
    exit: () => calls.push('exit'),
  };
  const model = new OsdModel(host);
  let count = 0;
  model.subscribe(() => {
    count += 1;
  });
  model.setControllerState(initial);
  return { model, calls, changes: () => count };
}

function focusedId(model: OsdModel): string {
  const snapshot = model.snapshot();
  const item = snapshot.items[snapshot.focus];
  if (item === undefined) return 'none';
  return item.kind === 'input' ? item.id : 'diagnostics';
}

function hideNow(model: OsdModel): void {
  vi.advanceTimersByTime(AUTO_HIDE_MS);
  expect(model.snapshot().view).toBe('hidden');
}

describe('initial state and auto-hide', () => {
  it('starts showing the status line, with no dialog and nothing pinned', () => {
    const model = new OsdModel({ selectInput: vi.fn(), refreshInputs: vi.fn(), openNativeViewer: vi.fn(), exit: vi.fn() });
    expect(model.snapshot()).toMatchObject({ view: 'status', dialogOpen: false, diagnosticsPinned: false, errorNotice: null });
    expect(model.isSticky()).toBe(true);
  });

  it('hides itself 5 s after the controller becomes active, leaving nothing on screen', () => {
    const { model } = setup(state({ phase: 'switching', target: 'HDMI:1' }));
    vi.advanceTimersByTime(60_000);
    expect(model.snapshot().view).toBe('status');
    model.setControllerState(ACTIVE);
    vi.advanceTimersByTime(AUTO_HIDE_MS - 1);
    expect(model.snapshot().view).toBe('status');
    vi.advanceTimersByTime(1);
    expect(model.snapshot()).toMatchObject({ view: 'hidden', dialogOpen: false, diagnosticsPinned: false });
  });

  it('periodic state updates (signal polls) do not postpone hiding', () => {
    const { model } = setup(state({ phase: 'switching', target: 'HDMI:1' }));
    model.setControllerState(ACTIVE);
    for (let second = 0; second < 4; second += 1) {
      vi.advanceTimersByTime(1000);
      model.setControllerState({ ...ACTIVE, signalCheckedAt: Date.now() });
    }
    vi.advanceTimersByTime(1000);
    expect(model.snapshot().view).toBe('hidden');
  });

  it.each(['starting', 'switching', 'idle', 'error'] as const)('does not hide while the phase is %s', (phase) => {
    const { model } = setup(state({ phase }));
    model.handle('ok');
    vi.advanceTimersByTime(60_000);
    expect(model.snapshot().view).toBe('selector');
  });

  it('does not hide while an error notice is shown', () => {
    const { model } = setup();
    model.notify({ kind: 'error', error: new PlatformError('unknown', 'application.launch', 'x') });
    vi.advanceTimersByTime(60_000);
    expect(model.snapshot().view).toBe('status');
    expect(model.snapshot().errorNotice).not.toBeNull();
  });

  it('does not hide or close the dialog on its own', () => {
    const { model } = setup();
    hideNow(model);
    model.handle('back');
    vi.advanceTimersByTime(60_000);
    expect(model.snapshot().dialogOpen).toBe(true);
  });

  it('each key press restarts the countdown', () => {
    const { model } = setup();
    model.handle('ok');
    vi.advanceTimersByTime(4000);
    model.handle('down');
    vi.advanceTimersByTime(4000);
    expect(model.snapshot().view).toBe('selector');
    vi.advanceTimersByTime(1000);
    expect(model.snapshot().view).toBe('hidden');
  });
});

describe('exit dialog', () => {
  it('Back with the OSD hidden opens it with the focus on Seguir', () => {
    const { model } = setup();
    hideNow(model);
    model.handle('back');
    expect(model.snapshot()).toMatchObject({ dialogOpen: true, dialogFocus: 'continue' });
  });

  it('moves with clamping and reopens on Seguir', () => {
    const { model } = setup();
    hideNow(model);
    model.handle('back');
    model.handle('up');
    expect(model.snapshot().dialogFocus).toBe('continue');
    model.handle('down');
    model.handle('down');
    model.handle('down');
    expect(model.snapshot().dialogFocus).toBe('exit');
    model.handle('back');
    expect(model.snapshot().dialogOpen).toBe(false);
    model.handle('back');
    expect(model.snapshot()).toMatchObject({ dialogOpen: true, dialogFocus: 'continue' });
  });

  it('Seguir closes it without doing anything; Back too', () => {
    const { model, calls } = setup();
    hideNow(model);
    model.handle('back');
    model.handle('ok');
    expect(model.snapshot().dialogOpen).toBe(false);
    model.handle('back');
    model.handle('back');
    expect(model.snapshot().dialogOpen).toBe(false);
    expect(calls).toEqual([]);
  });

  it('Abrir TV nativa and Salir call the host once', () => {
    const { model, calls } = setup();
    hideNow(model);
    model.handle('back');
    model.handle('down');
    model.handle('ok');
    expect(calls).toEqual(['native']);
    expect(model.snapshot()).toMatchObject({ dialogOpen: false, view: 'hidden' });

    model.handle('back');
    model.handle('down');
    model.handle('down');
    model.handle('ok');
    expect(calls).toEqual(['native', 'exit']);
  });

  it('without a platform it offers only Seguir: nothing that would do nothing', () => {
    const calls: string[] = [];
    const model = new OsdModel(
      {
        selectInput: () => calls.push('select'),
        refreshInputs: () => calls.push('refresh'),
        openNativeViewer: () => calls.push('native'),
        exit: () => calls.push('exit'),
      },
      { canLeave: false },
    );
    model.setControllerState(ACTIVE);
    hideNow(model);
    model.handle('back');
    expect(model.snapshot()).toMatchObject({ dialogOpen: true, dialogFocus: 'continue', canLeave: false });
    expect(model.snapshot().dialogOptions).toEqual(['continue']);
    model.handle('down');
    model.handle('down');
    expect(model.snapshot().dialogFocus).toBe('continue');
    model.handle('ok');
    expect(model.snapshot().dialogOpen).toBe(false);
    expect(calls).toEqual([]);
  });

  it('with a platform it offers all three options', () => {
    const { model } = setup();
    expect(model.snapshot()).toMatchObject({ canLeave: true, dialogOptions: ['continue', 'native', 'exit'] });
  });

  it('Back with the OSD visible closes the OSD instead of opening the dialog', () => {
    const { model } = setup();
    model.handle('back');
    expect(model.snapshot()).toMatchObject({ view: 'hidden', dialogOpen: false });
    model.handle('ok');
    model.handle('back');
    expect(model.snapshot()).toMatchObject({ view: 'hidden', dialogOpen: false });
  });
});

describe('selector and focus', () => {
  it('OK opens the selector on the current input and refreshes the list once', () => {
    const { model, calls } = setup(state({ phase: 'active', current: 'HDMI:2' }));
    hideNow(model);
    model.handle('ok');
    expect(model.snapshot().view).toBe('selector');
    expect(focusedId(model)).toBe('HDMI:2');
    expect(calls).toEqual(['refresh']);
  });

  it('focus goes to the input being changed to, then the current one, then the first connected', () => {
    const switching = setup(state({ phase: 'switching', current: 'HDMI:1', target: 'HDMI:3' }));
    switching.model.handle('ok');
    expect(focusedId(switching.model)).toBe('HDMI:3');

    const none = setup(state({ phase: 'idle', inputs: [input(1, false), input(2), input(3)] }));
    none.model.handle('ok');
    expect(focusedId(none.model)).toBe('HDMI:2');

    const empty = setup(state({ phase: 'idle', inputs: [] }));
    empty.model.handle('ok');
    expect(focusedId(empty.model)).toBe('diagnostics');
  });

  it('arrows move and clamp; the diagnostics entry is last', () => {
    const { model } = setup();
    model.handle('ok');
    model.handle('up');
    model.handle('up');
    expect(focusedId(model)).toBe('HDMI:1');
    for (let step = 0; step < 10; step += 1) model.handle('down');
    expect(focusedId(model)).toBe('diagnostics');
  });

  it('OK on an input asks for it and shows the status line', () => {
    const { model, calls } = setup();
    model.handle('ok');
    model.handle('down');
    model.handle('ok');
    expect(calls).toEqual(['refresh', 'select:HDMI:2']);
    expect(model.snapshot().view).toBe('status');
  });

  it('OK on diagnostics pins it without leaving the selector; the pin survives hiding', () => {
    const { model, calls } = setup();
    model.handle('ok');
    for (let step = 0; step < 10; step += 1) model.handle('down');
    model.handle('ok');
    expect(model.snapshot()).toMatchObject({ view: 'selector', diagnosticsPinned: true });
    model.handle('back');
    expect(model.snapshot()).toMatchObject({ view: 'hidden', diagnosticsPinned: true });
    expect(calls).toEqual(['refresh']);
  });

  it('the focus follows the same input when the list changes under it', () => {
    const { model } = setup(state({ phase: 'active', current: 'HDMI:2', inputs: [input(2), input(3)] }));
    model.handle('ok');
    expect(focusedId(model)).toBe('HDMI:2');
    model.setControllerState(state({ phase: 'active', current: 'HDMI:2', inputs: [input(1), input(2), input(3)] }));
    expect(focusedId(model)).toBe('HDMI:2');
    expect(model.snapshot().focus).toBe(1);
  });

  it('arrows with the selector closed do nothing', () => {
    const { model, calls } = setup();
    model.handle('down');
    model.handle('up');
    expect(model.snapshot().view).toBe('status');
    hideNow(model);
    model.handle('down');
    expect(model.snapshot().view).toBe('hidden');
    expect(calls).toEqual([]);
  });
});

describe('controller notices', () => {
  it('a failed change opens the selector on the failed input and stays until the user acts', () => {
    const { model } = setup();
    hideNow(model);
    const error = new PlatformError('timeout', 'tvwindow.setSource', 'x');
    model.setControllerState(state({ phase: 'error', current: 'HDMI:1', target: 'HDMI:2', error }));
    model.notify({ kind: 'switch-failed', target: 'HDMI:2', error });
    expect(model.snapshot().view).toBe('selector');
    expect(focusedId(model)).toBe('HDMI:2');
    vi.advanceTimersByTime(60_000);
    expect(model.snapshot().view).toBe('selector');
  });

  it('no input connected opens the selector', () => {
    const { model } = setup(state({ phase: 'idle', inputs: [input(1, false)] }));
    model.notify({ kind: 'no-input' });
    expect(model.snapshot().view).toBe('selector');
  });

  it('losing the signal shows the status line; unknown never does', () => {
    const { model } = setup();
    hideNow(model);
    model.notify({ kind: 'signal', signal: 'unknown', previous: 'present' });
    expect(model.snapshot().view).toBe('hidden');
    model.notify({ kind: 'signal', signal: 'present', previous: 'unknown' });
    expect(model.snapshot().view).toBe('hidden');
    model.notify({ kind: 'signal', signal: 'absent', previous: 'present' });
    expect(model.snapshot().view).toBe('status');
    hideNow(model);
    model.notify({ kind: 'signal', signal: 'present', previous: 'absent' });
    expect(model.snapshot().view).toBe('status');
  });

  it('an error notice is shown until Back or a successful change clears it', () => {
    const { model } = setup();
    hideNow(model);
    model.notify({ kind: 'error', error: new PlatformError('unknown', 'exit', 'x') });
    expect(model.snapshot().view).toBe('status');
    model.handle('back');
    expect(model.snapshot()).toMatchObject({ view: 'hidden', errorNotice: null });

    model.notify({ kind: 'error', error: new PlatformError('unknown', 'exit', 'x') });
    model.notify({ kind: 'switched', input: 'HDMI:1', order: 'source-then-show' });
    expect(model.snapshot().errorNotice).toBeNull();
    vi.advanceTimersByTime(AUTO_HIDE_MS);
    expect(model.snapshot().view).toBe('hidden');
  });

  it('a stable input mismatch shows the status line, which then hides itself', () => {
    const { model } = setup();
    hideNow(model);
    model.setControllerState(state({ phase: 'active', current: 'HDMI:1', platformInput: 'HDMI:2', inputMismatch: 'HDMI:2' }));
    expect(model.snapshot().view).toBe('hidden');
    model.notify({ kind: 'input-mismatch', reported: 'HDMI:2', expected: 'HDMI:1' });
    expect(model.snapshot().view).toBe('status');
    vi.advanceTimersByTime(AUTO_HIDE_MS);
    expect(model.snapshot().view).toBe('hidden');
  });

  it('a change started while hidden shows the status line', () => {
    const { model } = setup();
    hideNow(model);
    model.notify({ kind: 'switch-started', target: 'HDMI:1', reason: 'resume' });
    expect(model.snapshot().view).toBe('status');
  });
});

describe('suspend, resume and dispose', () => {
  it('suspend hides everything (dialog included) and stops the timer; resume does not pop the OSD', () => {
    const { model } = setup();
    hideNow(model);
    model.handle('back');
    model.suspend();
    expect(model.snapshot()).toMatchObject({ view: 'hidden', dialogOpen: false });
    expect(vi.getTimerCount()).toBe(0);
    model.resume();
    expect(model.snapshot().view).toBe('hidden');
  });

  it('suspend in the middle of the selector leaves no pending timer that could reopen it', () => {
    const { model } = setup();
    model.handle('ok');
    model.suspend();
    vi.advanceTimersByTime(60_000);
    expect(model.snapshot().view).toBe('hidden');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('dispose clears the timer and the listeners', () => {
    const { model, changes } = setup();
    model.handle('ok');
    model.dispose();
    expect(vi.getTimerCount()).toBe(0);
    const before = changes();
    model.handle('down');
    expect(changes()).toBe(before);
  });
});
