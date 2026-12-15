/**
 * SourceController + the browser mock (each `?mock=` scenario) + OsdModel, with fake timers.
 * Checks the scenarios the owner will use in a browser behave as documented in mock-adapter.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_TIMING } from '../../app/src/core/source-controller';
import { createMockPlatform, type MockScenario } from '../../app/src/platform/mock-adapter';
import { statusText } from '../../app/src/ui/osd';
import { OsdModel } from '../../app/src/ui/osd-model';
import { DESKTOP_USER_AGENT } from '../fixtures/fake-tv';
import { advance, createHarness, MemoryStore, noticeKinds, type Harness } from '../fixtures/harness';
import type { MonitorPlatform } from '../../app/src/platform/contracts';

const { callTimeoutMs, signalGraceMs, pollIntervalMs } = DEFAULT_TIMING;

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = '';
});

afterEach(() => {
  vi.useRealTimers();
});

function boot(scenarios: MockScenario[], store?: MemoryStore): { h: Harness<MonitorPlatform>; model: OsdModel; plane: HTMLElement } {
  const plane = document.createElement('div');
  document.body.append(plane);
  const platform = createMockPlatform({ scenarios: new Set(scenarios), plane, userAgent: DESKTOP_USER_AGENT });
  const h = createHarness(platform, store === undefined ? {} : { store });
  const model = new OsdModel({
    selectInput: (id) => {
      void h.controller.selectInput(id);
    },
    refreshInputs: () => {
      void h.controller.refreshInputs();
    },
    openNativeViewer: () => {
      void h.controller.openNativeViewer();
    },
    exit: () => {
      h.controller.exit();
    },
  });
  model.setControllerState(h.controller.getState());
  h.controller.subscribe((state) => {
    model.setControllerState(state);
  });
  h.controller.onNotice((notice) => {
    model.notify(notice);
  });
  void h.controller.start();
  return { h, model, plane };
}

function title(h: Harness<MonitorPlatform>, model: OsdModel): string {
  return statusText(h.state(), model.snapshot()).title;
}

describe('browser mock scenarios', () => {
  it('default: HDMI 1, signal present, raw Hz kept next to normalised Hz', async () => {
    const { h, model, plane } = boot([], MemoryStore.withLastInput('HDMI:2'));
    await advance(1000);
    expect(h.state()).toMatchObject({ phase: 'active', current: 'HDMI:2', callOrder: 'source-then-show' });
    await advance(signalGraceMs + 500);
    expect(h.state().video).toEqual({ width: 3840, height: 2160, reportedHz: 165, rawFrequency: 16500 });
    expect(title(h, model)).toBe('HDMI 2 · señal presente');
    expect(plane.textContent).toContain('HDMI 2');
    await advance(6000);
    expect(model.snapshot().view).toBe('hidden');
  });

  it('show-first: the reverse order is used and remembered', async () => {
    const { h } = boot(['show-first']);
    await advance(2000);
    expect(h.state()).toMatchObject({ phase: 'active', callOrder: 'show-then-source' });
    void h.controller.selectInput('HDMI:2');
    await advance(2000);
    expect(noticeKinds(h.notices).slice(-1)).toEqual(['switched:HDMI:2:show-then-source']);
  });

  it('timeout: the change fails at the first timeout, with the selector on the input', async () => {
    // Was "after both orders time out" (16 s): a timeout no longer tries the reverse order.
    const { h, model } = boot(['timeout']);
    await advance(callTimeoutMs + 1000);
    expect(h.state().phase).toBe('error');
    expect(h.state().error?.code).toBe('timeout');
    expect(noticeKinds(h.notices)).toEqual(['switch-started:HDMI:1:startup', 'switch-failed:HDMI:1:timeout']);
    expect(model.snapshot().view).toBe('selector');
    expect(title(h, model)).toBe('No se pudo mostrar HDMI 1');
    await advance(60_000);
    expect(model.snapshot().view).toBe('selector');
  });

  it('setsource-fail: error with the native name, one switch-failed', async () => {
    const { h } = boot(['setsource-fail']);
    await advance(3000);
    expect(h.state().error).toMatchObject({ code: 'unknown', nativeName: 'UnknownError' });
    expect(h.notices.filter((notice) => notice.kind === 'switch-failed')).toHaveLength(1);
  });

  it('no-inputs: idle and the selector open, no setSource', async () => {
    const { h, model } = boot(['no-inputs']);
    await advance(1000);
    expect(h.state().phase).toBe('idle');
    expect(model.snapshot().view).toBe('selector');
    expect(title(h, model)).toBe('No hay ninguna entrada HDMI conectada');
  });

  it('signal-null: unknown, shown as "señal desconocida", no signal notice', async () => {
    const { h, model } = boot(['signal-null']);
    await advance(signalGraceMs + 2000);
    expect(h.state().signal).toBe('unknown');
    expect(title(h, model)).toBe('HDMI 1 · señal desconocida');
    expect(h.notices.some((notice) => notice.kind === 'signal')).toBe(false);
  });

  it('no-signal: absent is notified, the OSD shows it, and the input does not change', async () => {
    const { h, model } = boot(['no-signal']);
    await advance(signalGraceMs + 2000);
    // Debounce (B4): the first read alone is not shown yet.
    expect(title(h, model)).toBe('HDMI 1 · comprobando señal…');
    await advance(pollIntervalMs);
    expect(h.state()).toMatchObject({ signal: 'absent', current: 'HDMI:1', phase: 'active' });
    expect(title(h, model)).toBe('HDMI 1 · sin señal');
    await advance(30_000);
    expect(h.state().current).toBe('HDMI:1');
    expect(h.notices.filter((notice) => notice.kind === 'switch-started')).toHaveLength(1);
  });
});
