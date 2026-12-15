/**
 * main.ts on a TV user agent whose `tizen` global is missing: the app must show the failure and
 * must never fall back to the browser mock, even if the URL asks for a mock scenario (AGENTS.md).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { TV_USER_AGENT } from '../fixtures/fake-tv';
import { appRoot, bootApp, focusedRow, osdTitle, panel, press, setUserAgent, visiblePanels } from '../fixtures/dom';

// The tests share one booted app and run as a scenario: never shuffled.
describe('main.ts on a TV without the tizen global (tests run in order)', { shuffle: false }, () => {
  beforeAll(async () => {
    vi.useFakeTimers();
    setUserAgent(TV_USER_AGENT);
    await bootApp('?mock=no-signal');
    await vi.advanceTimersByTimeAsync(100);
  });

  afterAll(() => {
    vi.useRealTimers();
  });

  it('never creates the mock video plane', async () => {
    await vi.advanceTimersByTimeAsync(60_000);
    expect(document.querySelector('.mock-plane')).toBeNull();
    expect(document.body.textContent).not.toContain('SIMULACIÓN');
  });

  it('shows why it cannot work, and keeps showing it', () => {
    expect(visiblePanels()).toEqual(['.osd']);
    expect(osdTitle()).toBe('La app no puede usar las APIs de la TV');
    expect(panel('.osd').querySelector('.osd-detail')?.textContent).toContain('El objeto global tizen no existe');
    expect(appRoot().querySelector('.osd')?.getAttribute('data-tone')).toBe('error');
  });

  it('the remote still works: Back hides the error and a second Back opens a dialog that says to use Home', async () => {
    press({ keyCode: 10009, key: 'XF86Back' });
    await vi.advanceTimersByTimeAsync(10);
    expect(visiblePanels()).toEqual([]);
    press({ keyCode: 10009, key: 'XF86Back' });
    await vi.advanceTimersByTimeAsync(10);
    expect(visiblePanels()).toEqual(['.dialog']);
    expect(focusedRow('.dialog')).toBe('Seguir');
    // Without a platform "Abrir TV nativa" and "Salir" would do nothing: they are not offered.
    const rows = [...panel('.dialog').querySelectorAll('.osd-name')].map((row) => row.textContent);
    expect(rows).toEqual(['Seguir']);
    expect(panel('.dialog').textContent).toContain('pulsa el botón Home');
    press({ keyCode: 40, key: 'ArrowDown' });
    await vi.advanceTimersByTimeAsync(10);
    expect(focusedRow('.dialog')).toBe('Seguir');
  });

  it('the diagnostics panel says there is no platform', async () => {
    press({ keyCode: 27, key: 'Escape' }); // close the dialog
    press({ keyCode: 13, key: 'Enter' }); // open the selector: only "Diagnóstico"
    press({ keyCode: 13, key: 'Enter' }); // pin it
    await vi.advanceTimersByTimeAsync(10);
    expect(visiblePanels()).toContain('.diag');
    expect(panel('.diag').textContent).toContain('Plataformano disponible');
  });
});
