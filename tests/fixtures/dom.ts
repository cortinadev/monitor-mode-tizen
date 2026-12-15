/**
 * Helpers to boot app/src/main.ts in jsdom and drive it like the TV would: remote keys as DOM
 * keyboard events (with Tizen key codes) and visibility changes.
 */
import { vi } from 'vitest';

export function setUserAgent(userAgent: string): void {
  Object.defineProperty(window.navigator, 'userAgent', { configurable: true, get: () => userAgent });
}

let documentHidden = false;

export function setDocumentHidden(hidden: boolean): void {
  documentHidden = hidden;
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => documentHidden });
  document.dispatchEvent(new Event('visibilitychange'));
}

export const KEY = {
  ok: { keyCode: 13, key: 'Enter' },
  up: { keyCode: 38, key: 'ArrowUp' },
  down: { keyCode: 40, key: 'ArrowDown' },
  left: { keyCode: 37, key: 'ArrowLeft' },
  back: { keyCode: 10009, key: 'XF86Back' },
  escape: { keyCode: 27, key: 'Escape' },
} as const;

type Key = (typeof KEY)[keyof typeof KEY];

/** Dispatches one key event with a Tizen keyCode; returns whether the app prevented the default. */
export function keyEvent(type: 'keydown' | 'keyup', key: Key, repeat = false): boolean {
  const event = new KeyboardEvent(type, { key: key.key, repeat, bubbles: true, cancelable: true });
  Object.defineProperty(event, 'keyCode', { get: () => key.keyCode });
  document.dispatchEvent(event);
  return event.defaultPrevented;
}

/** A full press: key-down then key-up. */
export function press(key: Key): void {
  keyEvent('keydown', key);
  keyEvent('keyup', key);
}

export function appRoot(): HTMLElement {
  const root = document.getElementById('app');
  if (root === null) throw new Error('no #app');
  return root;
}

export function panel(selector: '.osd' | '.dialog' | '.diag'): HTMLElement {
  const element = appRoot().querySelector<HTMLElement>(selector);
  if (element === null) throw new Error(`no ${selector}`);
  return element;
}

/** Class names of the OSD panels currently rendered (not `hidden`). */
export function visiblePanels(): string[] {
  return (['.osd', '.dialog', '.diag'] as const).filter((selector) => !panel(selector).hidden);
}

export function osdTitle(): string {
  return panel('.osd').querySelector('.osd-title')?.textContent ?? '';
}

export function focusedRow(container: '.osd' | '.dialog'): string {
  return panel(container).querySelector('.is-focused .osd-name')?.textContent ?? '';
}

/** Boots main.ts on a fresh #app. Call once per test file: its listeners are global. */
export async function bootApp(search = ''): Promise<void> {
  document.body.innerHTML = '<div id="app"></div>';
  window.history.replaceState(null, '', `/${search}`);
  vi.resetModules();
  await import('../../app/src/main');
}
