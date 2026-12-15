/**
 * main.ts in a desktop browser (jsdom user agent, no `tizen`): the mock is used, and the whole
 * app is driven through DOM key events and visibility changes, with fake timers.
 * Tests in this file run in order and share one booted app.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { SETTINGS_KEY } from '../../app/src/core/settings';
import {
  bootApp,
  focusedRow,
  KEY,
  keyEvent,
  osdTitle,
  panel,
  press,
  setDocumentHidden,
  visiblePanels,
} from '../fixtures/dom';

function plane(): string {
  return document.querySelector('.mock-plane')?.textContent ?? '';
}

async function wait(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
}

// The tests share one booted app and run as a scenario: never shuffled.
describe('main.ts in a desktop browser, one booted app (tests run in order)', { shuffle: false }, () => {
  beforeAll(async () => {
    vi.useFakeTimers();
    window.localStorage.clear();
    await bootApp();
  });

  afterAll(() => {
    vi.useRealTimers();
  });

  describe('boot with the browser mock', () => {
    it('starts with a status line and a stand-in video plane behind #app', async () => {
      await wait(10);
      expect(document.querySelector('.mock-plane')).not.toBeNull();
      expect(visiblePanels()).toEqual(['.osd']);
      await wait(1000);
      expect(osdTitle()).toBe('HDMI 1 · comprobando señal…');
      expect(plane()).toContain('HDMI 1');
    });

    it('after the grace period the signal is read; 5 s later nothing is painted', async () => {
      await wait(2000);
      expect(osdTitle()).toBe('HDMI 1 · señal presente');
      await wait(5000);
      expect(visiblePanels()).toEqual([]);
    });

    it('stays clean at rest: polling does not bring the OSD back', async () => {
      await wait(60_000);
      expect(visiblePanels()).toEqual([]);
    });
  });

  describe('remote', () => {
    it('ignores a key-up whose key-down it never saw (the OK that launched the app)', async () => {
      expect(keyEvent('keyup', KEY.ok)).toBe(true);
      await wait(10);
      expect(visiblePanels()).toEqual([]);
    });

    it('acts on release: OK opens the selector focused on the current input', async () => {
      expect(keyEvent('keydown', KEY.ok)).toBe(true);
      await wait(10);
      expect(visiblePanels()).toEqual([]);
      keyEvent('keyup', KEY.ok);
      await wait(10);
      expect(visiblePanels()).toEqual(['.osd']);
      expect(focusedRow('.osd')).toBe('HDMI 1');
    });

    it('holding Down moves the focus once', async () => {
      keyEvent('keydown', KEY.down);
      for (let tick = 0; tick < 20; tick += 1) {
        await wait(50);
        keyEvent('keydown', KEY.down, true);
      }
      keyEvent('keyup', KEY.down);
      await wait(10);
      expect(focusedRow('.osd')).toBe('HDMI 2');
    });

    it('keys the app does not use are not swallowed', () => {
      expect(keyEvent('keydown', KEY.left)).toBe(false);
      expect(keyEvent('keyup', KEY.left)).toBe(false);
    });

    it('OK switches to HDMI 2, shows it and remembers it', async () => {
      press(KEY.ok);
      await wait(10);
      expect(osdTitle()).toBe('Cambiando a HDMI 2…');
      await wait(1000);
      expect(plane()).toContain('HDMI 2');
      expect(plane()).toContain('165 Hz');
      expect(window.localStorage.getItem(SETTINGS_KEY)).toBe('{"version":1,"lastInput":"HDMI:2"}');
      await wait(2000);
      expect(osdTitle()).toBe('HDMI 2 · señal presente');
      expect(panel('.osd').querySelector('.osd-detail')?.textContent).toBe('3840×2160 · 165 Hz (señal)');
      await wait(5000);
      expect(visiblePanels()).toEqual([]);
    });

    it('Back with nothing on screen opens the exit dialog on Seguir; 10009 closes it', async () => {
      press(KEY.back);
      await wait(10);
      expect(visiblePanels()).toEqual(['.dialog']);
      expect(focusedRow('.dialog')).toBe('Seguir');
      await wait(60_000);
      expect(visiblePanels()).toEqual(['.dialog']);
      press(KEY.back);
      await wait(10);
      expect(visiblePanels()).toEqual([]);
    });

    it('Escape is Back in a desktop browser', async () => {
      press(KEY.escape);
      await wait(10);
      expect(visiblePanels()).toEqual(['.dialog']);
      press(KEY.escape);
      await wait(10);
      expect(visiblePanels()).toEqual([]);
    });
  });

  describe('visibility', () => {
    it('hidden in the middle of a press and of the dialog: everything is dropped', async () => {
      press(KEY.back);
      keyEvent('keydown', KEY.ok);
      await wait(10);
      setDocumentHidden(true);
      await wait(10);
      expect(visiblePanels()).toEqual([]);
      // The key-up arrives after the app is visible again: it must not act.
      await wait(30_000);
      expect(document.querySelector('.mock-plane')?.textContent).toContain('HDMI 2');
    });

    it('visible again: restores the last input and then hides', async () => {
      setDocumentHidden(false);
      keyEvent('keyup', KEY.ok);
      await wait(10);
      expect(visiblePanels()).toEqual(['.osd']);
      expect(osdTitle()).toBe('Restaurando HDMI 2…');
      await wait(1000);
      expect(osdTitle()).toBe('HDMI 2 · comprobando señal…');
      await wait(7000);
      expect(visiblePanels()).toEqual([]);
    });

    it('the whole session logged no error (no unhandled rejection either)', async () => {
      press(KEY.ok);
      for (let step = 0; step < 6; step += 1) press(KEY.down);
      press(KEY.ok);
      await wait(10);
      const text = panel('.diag').textContent;
      expect(text).toContain('Últimos erroresNinguno');
      expect(text).toContain('Plataformasimulación (escenarios: ninguno)');
    });
  });
});
