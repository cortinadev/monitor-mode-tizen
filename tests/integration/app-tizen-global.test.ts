/**
 * main.ts with a fake `tizen` global and a TV user agent: the Tizen adapter is used, never the
 * mock, and the first change reaches the fake TV with the original source object.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { FakeTv, TV_USER_AGENT } from '../fixtures/fake-tv';
import { bootApp, osdTitle, panel, press, setUserAgent, visiblePanels } from '../fixtures/dom';

const tv = new FakeTv();
tv.signal = null;

// The tests share one booted app and run as a scenario: never shuffled.
describe('main.ts with the tizen global (tests run in order)', { shuffle: false }, () => {
  beforeAll(async () => {
    vi.useFakeTimers();
    setUserAgent(TV_USER_AGENT);
    Object.assign(window, { tizen: tv.tizen, webapis: tv.webapis });
    await bootApp('?mock=timeout');
    await vi.advanceTimersByTimeAsync(100);
  });

  afterAll(() => {
    vi.useRealTimers();
  });

  it('uses the Tizen adapter: no mock plane, original source object, MAIN behind the HTML', () => {
    expect(document.querySelector('.mock-plane')).toBeNull();
    expect(tv.callsTo('setSource')[0]?.args[0]).toBe(tv.connected[0]);
    expect(tv.callsTo('show')[0]?.args.slice(1)).toEqual(['MAIN', 'BEHIND']);
    expect(tv.active).toBe(tv.connected[0]);
  });

  it('a null signal reads as unknown on the OSD, then the OSD hides', async () => {
    await vi.advanceTimersByTimeAsync(1500);
    expect(osdTitle()).toBe('HDMI 1 · señal desconocida');
    await vi.advanceTimersByTimeAsync(5000);
    expect(visiblePanels()).toEqual([]);
  });

  it('the diagnostics panel shows the platform values', async () => {
    press({ keyCode: 13, key: 'Enter' });
    for (let step = 0; step < 6; step += 1) press({ keyCode: 40, key: 'ArrowDown' });
    press({ keyCode: 13, key: 'Enter' });
    await vi.advanceTimersByTimeAsync(10);
    const text = panel('.diag').textContent;
    expect(text).toContain('Plataformatizen');
    expect(text).toContain('Tizen9.0');
    expect(text).toContain('Chromium120.0.6099.5');
    expect(text).toContain('Rect. pedido0px 0px 1920px 1080px');
    expect(text).toContain('Salvapantallasdesactivado');
  });
});
