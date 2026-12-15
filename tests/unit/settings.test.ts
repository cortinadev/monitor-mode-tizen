import { afterEach, describe, expect, it, vi } from 'vitest';
import { browserStorage, Settings, SETTINGS_KEY } from '../../app/src/core/settings';
import { MemoryStore } from '../fixtures/harness';

function settingsWith(raw: string | null): { settings: Settings; warnings: string[]; store: MemoryStore } {
  const store = new MemoryStore();
  if (raw !== null) store.data.set(SETTINGS_KEY, raw);
  const warnings: string[] = [];
  const settings = new Settings(store, (message) => warnings.push(message));
  return { settings, warnings, store };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Settings.loadLastInput', () => {
  it('nothing stored: null without a warning', () => {
    const { settings, warnings } = settingsWith(null);
    expect(settings.loadLastInput()).toBeNull();
    expect(warnings).toEqual([]);
  });

  it('a valid record is read', () => {
    expect(settingsWith('{"version":1,"lastInput":"HDMI:3"}').settings.loadLastInput()).toBe('HDMI:3');
  });

  it.each([
    ['not JSON', '{oops'],
    ['empty string', ''],
    ['JSON null', 'null'],
    ['a bare string', '"HDMI:1"'],
    ['an array', '["HDMI:1"]'],
    ['a number', '42'],
    ['another version', '{"version":2,"lastInput":"HDMI:1"}'],
    ['no version', '{"lastInput":"HDMI:1"}'],
    ['port zero', '{"version":1,"lastInput":"HDMI:0"}'],
    ['leading zero', '{"version":1,"lastInput":"HDMI:01"}'],
    ['four digits', '{"version":1,"lastInput":"HDMI:1000"}'],
    ['trailing space', '{"version":1,"lastInput":"HDMI:1 "}'],
    ['lower case', '{"version":1,"lastInput":"hdmi:1"}'],
    ['a number id', '{"version":1,"lastInput":1}'],
    ['a prototype key', '{"version":1,"lastInput":"__proto__"}'],
  ])('corrupt data (%s) is ignored with a warning', (_label, raw) => {
    const { settings, warnings } = settingsWith(raw);
    expect(settings.loadLastInput()).toBeNull();
    expect(warnings).toEqual(['Ajustes guardados no válidos: se ignoran']);
  });

  it('a throwing store is tolerated', () => {
    const { settings, warnings, store } = settingsWith(null);
    store.getThrows = new DOMException('denied', 'SecurityError');
    expect(settings.loadLastInput()).toBeNull();
    expect(warnings[0]).toContain('No se pudo leer');
  });

  it('no store at all is tolerated on read and write', () => {
    const warnings: string[] = [];
    const settings = new Settings(null, (message) => warnings.push(message));
    expect(settings.loadLastInput()).toBeNull();
    expect(settings.saveLastInput('HDMI:1')).toBe(false);
    expect(warnings).toHaveLength(1);
  });

  it('works without a warn callback', () => {
    const store = new MemoryStore();
    store.data.set(SETTINGS_KEY, '{oops');
    expect(new Settings(store).loadLastInput()).toBeNull();
  });
});

describe('Settings.saveLastInput', () => {
  it('round-trips through the store', () => {
    const { settings, store } = settingsWith(null);
    expect(settings.saveLastInput('HDMI:4')).toBe(true);
    expect(store.lastInput()).toBe('HDMI:4');
    expect(settings.loadLastInput()).toBe('HDMI:4');
  });

  it('overwrites corrupt data', () => {
    const { settings } = settingsWith('{oops');
    settings.saveLastInput('HDMI:2');
    expect(settings.loadLastInput()).toBe('HDMI:2');
  });

  it('a full or refusing store returns false and warns, never throws', () => {
    const { settings, warnings, store } = settingsWith(null);
    store.setThrows = new DOMException('full', 'QuotaExceededError');
    expect(settings.saveLastInput('HDMI:1')).toBe(false);
    expect(warnings[0]).toContain('No se pudo guardar');
  });
});

describe('browserStorage', () => {
  it('returns localStorage when it is available', () => {
    expect(browserStorage()).toBe(window.localStorage);
  });

  it('returns null when the runtime refuses access', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    expect(browserStorage()).toBeNull();
  });
});
