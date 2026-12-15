/**
 * SourceController + the real tizen-adapter.ts + OsdModel/OsdView, on the fake TV globals.
 * This is the closest the suite gets to the TV without hardware; the fake's behaviour after a
 * timeout (the late setSource still switching the TV) is a hypothesis.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_TIMING } from '../../app/src/core/source-controller';
import { createTizenPlatform } from '../../app/src/platform/tizen-adapter';
import { OsdView, statusText } from '../../app/src/ui/osd';
import { OsdModel } from '../../app/src/ui/osd-model';
import { FakeTv, HANG, hdmi, TV_USER_AGENT } from '../fixtures/fake-tv';
import { advance, createHarness, settle, type Harness } from '../fixtures/harness';
import type { MonitorPlatform } from '../../app/src/platform/contracts';

const { callTimeoutMs, signalGraceMs, pollIntervalMs } = DEFAULT_TIMING;

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = '<div id="app"></div>';
});

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

interface Rig {
  tv: FakeTv;
  h: Harness<MonitorPlatform>;
  model: OsdModel;
  selected: string[];
}

function rig(configure?: (tv: FakeTv) => void): Rig {
  const tv = new FakeTv();
  configure?.(tv);
  const platform = createTizenPlatform({
    env: { tizen: tv.tizen, webapis: tv.webapis, userAgent: TV_USER_AGENT },
  });
  if (platform === null) throw new Error('expected a platform');
  const h = createHarness(platform);
  const selected: string[] = [];
  const model = new OsdModel({
    selectInput: (id) => {
      selected.push(id);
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
  return { tv, h, model, selected };
}

function title(r: Rig): string {
  return statusText(r.h.state(), r.model.snapshot()).title;
}

describe('boot on the fake TV', () => {
  it('uses the original source object, MAIN/BEHIND, and reports a null signal as unknown', async () => {
    const r = rig((tv) => {
      tv.signal = null;
      tv.resolution = { width: 3840, height: 2160, frequency: 16500 };
    });
    void r.h.controller.start();
    await settle();
    expect(r.tv.callsTo('setSource')[0]?.args[0]).toBe(r.tv.connected[0]);
    expect(r.tv.callsTo('show')[0]?.args).toEqual([['0px', '0px', '1920px', '1080px'], 'MAIN', 'BEHIND']);
    expect(r.h.state()).toMatchObject({ phase: 'active', current: 'HDMI:1', callOrder: 'source-then-show' });
    expect(r.h.state().rect).toEqual({
      requested: ['0px', '0px', '1920px', '1080px'],
      effective: ['0px', '0px', '1920px', '1080px'],
    });

    await advance(signalGraceMs + 100);
    expect(r.h.state().signal).toBe('unknown');
    expect(r.h.state().video).toEqual({ width: 3840, height: 2160, reportedHz: 165, rawFrequency: 16500 });
    expect(title(r)).toBe('HDMI 1 · señal desconocida');
    expect(r.h.notices.some((notice) => notice.kind === 'signal')).toBe(false);
  });

  it('the resolution listener is registered once and removed on dispose', async () => {
    const r = rig();
    void r.h.controller.start();
    await settle();
    expect(r.tv.resolutionListeners.size).toBe(1);
    r.h.controller.suspend();
    expect(r.tv.resolutionListeners.size).toBe(0);
    r.h.controller.resume();
    await settle();
    expect(r.tv.resolutionListeners.size).toBe(1);
    r.h.controller.dispose();
    r.model.dispose();
    expect(r.tv.resolutionListeners.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a TV without tvwindow ends in a readable error, not a crash', async () => {
    const tv = new FakeTv({ omit: ['tvwindow'] });
    const platform = createTizenPlatform({ env: { tizen: tv.tizen, webapis: tv.webapis, userAgent: TV_USER_AGENT } });
    if (platform === null) throw new Error('expected a platform');
    const h = createHarness(platform);
    void h.controller.start();
    await settle();
    expect(h.state().phase).toBe('error');
    expect(h.state().error).toMatchObject({ code: 'not-supported' });
    expect(h.messages('error').some((message) => message.includes('addVideoResolutionChangeListener'))).toBe(true);
  });

  it('opening the native viewer selects the current input first, then launches the viewer', async () => {
    const r = rig();
    void r.h.controller.start();
    await settle();
    void r.h.controller.selectInput('HDMI:2');
    await settle();
    void r.h.controller.openNativeViewer();
    await settle();
    const sequence = r.tv.calls.filter((call) => call.api === 'setSource' || call.api === 'launch');
    const [select, launch] = sequence.slice(-2);
    expect([select?.api, launch?.api]).toEqual(['setSource', 'launch']);
    expect(select?.args[0]).toBe(r.tv.connected[1]);
    expect(r.tv.launched).toEqual(['org.tizen.tv-viewer']);
  });
});

describe('timed-out setSource that completes later, through the real adapter', () => {
  /**
   * Startup on HDMI 1 hangs and fails at 8 s; the user picks HDMI 2 from the selector; later the
   * TV completes HDMI 1. (Was: two hangs and an error at 16 s; a timeout no longer tries the
   * reverse order, so one hang.)
   */
  async function scenario(): Promise<Rig> {
    const r = rig((tv) => {
      tv.reply('setSource', HANG);
    });
    void r.h.controller.start();
    await advance(callTimeoutMs + 1000);
    expect(r.h.state().phase).toBe('error');
    expect(r.tv.callsTo('setSource')).toHaveLength(1);
    // switch-failed opened the selector on the failed input.
    expect(r.model.snapshot().view).toBe('selector');
    r.model.handle('down');
    r.model.handle('ok');
    expect(r.selected).toEqual(['HDMI:2']);
    await advance(signalGraceMs + 100);
    expect(r.h.state()).toMatchObject({ phase: 'active', current: 'HDMI:2' });
    expect(r.tv.active?.number).toBe(2);

    await advance(1000);
    r.tv.pendingOf('setSource')[0]?.succeed();
    await advance(2 * pollIntervalMs);
    return r;
  }

  it('HDMI 2 is applied once more: the TV, the OSD and the pinned diagnostics agree', async () => {
    // Replaces "what happens today: the TV ends on HDMI 1 while the OSD says HDMI 2".
    const r = await scenario();
    expect(r.tv.active?.number).toBe(2);
    expect(title(r)).toBe('HDMI 2 · señal presente');
    expect(r.h.state().platformInput).toBe('HDMI:2');
    expect(r.tv.callsTo('setSource').map((call) => (call.args[0] as { number: number }).number)).toEqual([1, 2, 2]);
    // Only the user's change overlapped the timed-out call; the re-application waited for nothing.
    expect(r.tv.maxSetSourceInFlight).toBe(2);

    const root = document.getElementById('app');
    if (root === null) throw new Error('no root');
    const view = new OsdView(root, { version: 't', builtAt: 't', platform: 'tizen', userAgent: TV_USER_AGENT });
    r.model.handle('ok');
    for (let step = 0; step < 6; step += 1) r.model.handle('down'); // clamped on the last item
    const focused = r.model.snapshot().items[r.model.snapshot().focus];
    expect(focused?.kind).toBe('diagnostics');
    r.model.handle('ok'); // "Diagnóstico: mostrar fijo"
    view.render(r.h.state(), r.model.snapshot(), r.h.log, Date.now());
    const diagnostics = root.querySelector('.diag');
    expect(diagnostics?.hasAttribute('hidden')).toBe(false);
    const rows = [...(diagnostics?.querySelectorAll('dt') ?? [])].map((dt) => `${dt.textContent}=${dt.nextElementSibling?.textContent ?? ''}`);
    expect(rows).toContain('Entrada=HDMI 2');
    expect(rows).toContain('TV informa=HDMI 2');
  });

  it('the TV ends on the input the OSD shows', async () => {
    const r = await scenario();
    expect(`HDMI:${String(r.tv.active?.number)}`).toBe(r.h.state().current);
  });

  it('the OSD status line never claims HDMI 2 while the TV reports HDMI 1', async () => {
    // Was tied to the scenario above, where the TV now ends on HDMI 2. Here the TV moves to
    // HDMI 1 behind the app's back (nothing to re-apply), which is what the rule is about.
    const r = rig();
    void r.h.controller.start();
    await settle();
    void r.h.controller.selectInput('HDMI:2');
    await advance(signalGraceMs + 100);
    expect(title(r)).toBe('HDMI 2 · señal presente');
    r.model.handle('back');
    expect(r.model.snapshot().view).toBe('hidden');

    r.tv.active = r.tv.connected[0] ?? null;
    await advance(pollIntervalMs);
    // One read: no pop-up yet, but the status line already stops claiming HDMI 2.
    expect(r.model.snapshot().view).toBe('hidden');
    expect(title(r)).not.toContain('HDMI 2');
    await advance(pollIntervalMs);
    // Two reads: a visible warning, and the input is not changed.
    expect(r.model.snapshot().view).toBe('status');
    expect(title(r)).toBe('La TV informa HDMI 1, no la entrada elegida');
    expect(statusText(r.h.state(), r.model.snapshot()).tone).toBe('warn');
    expect(r.tv.callsTo('setSource')).toHaveLength(2);
    expect(r.tv.active?.number).toBe(1);
  });
});

describe('native viewer through the real adapter', () => {
  it('opened during a change, its setSource waits for the change\'s one: never two live at once', async () => {
    const r = rig();
    void r.h.controller.start();
    await settle();
    r.tv.reply('setSource', { kind: 'success', afterMs: 2000 });
    void r.h.controller.selectInput('HDMI:2');
    await advance(500);
    void r.h.controller.openNativeViewer();
    await advance(5000);
    expect(r.tv.maxSetSourceInFlight).toBe(1);
    expect(r.tv.launched).toEqual(['org.tizen.tv-viewer']);
    const [select, viewerSelect] = r.tv.callsTo('setSource').slice(-2);
    expect(viewerSelect?.args[0]).toBe(r.tv.connected[1]);
    expect(viewerSelect?.at).toBeGreaterThanOrEqual((select?.at ?? 0) + 2000);
  });
});

describe('the same input listed again by VIDEOSOURCE', () => {
  it('a port the TV moves from disconnected to connected is selectable on the next refresh', async () => {
    const r = rig((tv) => {
      tv.connected = [];
      tv.disconnected = [hdmi(1), hdmi(2)];
    });
    void r.h.controller.start();
    await settle();
    expect(r.h.state().phase).toBe('idle');
    expect(r.model.snapshot().view).toBe('selector');

    r.tv.connected = [hdmi(2)];
    r.tv.disconnected = [hdmi(1)];
    await advance(pollIntervalMs + 100);
    const items = r.model.snapshot().items;
    expect(items.map((item) => (item.kind === 'input' ? item.id : item.kind))).toEqual(['HDMI:1', 'HDMI:2', 'diagnostics']);
    expect(r.h.state().inputs.find((item) => item.id === 'HDMI:2')?.connected).toBe(true);
  });
});
