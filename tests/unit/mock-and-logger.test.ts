import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventLog } from '../../app/src/diagnostics/logger';
import { createMockPlatform, parseMockScenarios } from '../../app/src/platform/mock-adapter';
import { DESKTOP_USER_AGENT, TV_USER_AGENT } from '../fixtures/fake-tv';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('mock platform', () => {
  it.each([
    TV_USER_AGENT,
    'Mozilla/5.0 (SMART-TV; LINUX; Tizen 6.5) AppleWebKit/537.36 (KHTML, like Gecko) 85.0.4183.93/6.5 TV Safari/537.36',
    'Mozilla/5.0 (SMART-TV; Linux; Tizen 2.4.0) AppleWebkit/538.1 (KHTML, like Gecko) SamsungBrowser/1.1 TV Safari/538.1',
  ])('refuses to run with a TV user agent: %s', (userAgent) => {
    expect(() => createMockPlatform({ userAgent })).toThrow('must never run on a TV');
  });

  it('runs with a desktop user agent', () => {
    expect(createMockPlatform({ userAgent: DESKTOP_USER_AGENT }).kind).toBe('mock');
  });

  it('parses scenarios and reports unknown names', () => {
    const selection = parseMockScenarios('?mock= timeout,no-signal,,typo ,show-first');
    expect([...selection.scenarios]).toEqual(['timeout', 'no-signal', 'show-first']);
    expect(selection.unknown).toEqual(['typo']);
    expect([...parseMockScenarios('').scenarios]).toEqual([]);
  });

  it('dispose clears its pending timers and listeners', async () => {
    const platform = createMockPlatform({ userAgent: DESKTOP_USER_AGENT });
    let events = 0;
    platform.onVideoChange(() => {
      events += 1;
    });
    void platform.listInputs();
    const select = platform.selectInput('HDMI:1');
    await vi.advanceTimersByTimeAsync(300);
    await select;
    platform.dispose();
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(1000);
    expect(events).toBe(0);
  });
});

describe('EventLog', () => {
  it('is bounded, keeps errors apart from info noise and survives a failing listener', () => {
    const log = new EventLog({ console: null, capacity: 3, errorCapacity: 2 });
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    log.subscribe(() => {
      throw new Error('listener bug');
    });
    log.error('e1');
    log.error('e2');
    log.error('e3');
    for (let index = 0; index < 10; index += 1) log.info(`i${String(index)}`);
    expect(log.entries().map((entry) => entry.message)).toEqual(['i7', 'i8', 'i9']);
    expect(log.errors().map((entry) => entry.message)).toEqual(['e2', 'e3']);
    expect(errorSpy).toHaveBeenCalled();
    errorSpy.mockRestore();
  });
});
