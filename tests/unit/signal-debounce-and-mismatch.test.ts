/**
 * The two pure helpers behind polling: the debounce of a lost signal (B4) and the detection of
 * a stable mismatch between the chosen input and the one the TV reports.
 */
import { describe, expect, it } from 'vitest';
import { InputMismatch } from '../../app/src/core/input-mismatch';
import { SignalDebounce } from '../../app/src/core/signal-debounce';

describe('SignalDebounce', () => {
  it('publishes present and unknown at once', () => {
    const debounce = new SignalDebounce(2000);
    expect(debounce.read('present', 0)).toEqual({ signal: 'present', confirming: false });
    expect(debounce.read('unknown', 10)).toEqual({ signal: 'unknown', confirming: false });
  });

  it('publishes absent only after two reads spanning the delay', () => {
    const debounce = new SignalDebounce(2000);
    debounce.read('present', 0);
    expect(debounce.read('absent', 1000)).toEqual({ signal: 'present', confirming: true });
    expect(debounce.read('absent', 2500)).toEqual({ signal: 'present', confirming: true });
    expect(debounce.read('absent', 3000)).toEqual({ signal: 'absent', confirming: false });
    expect(debounce.read('absent', 3100)).toEqual({ signal: 'absent', confirming: false });
  });

  it('one read is never enough, however long ago the signal was present', () => {
    const debounce = new SignalDebounce(0);
    debounce.read('present', 0);
    expect(debounce.read('absent', 60_000).confirming).toBe(true);
    expect(debounce.read('absent', 60_001).signal).toBe('absent');
  });

  it('a present read in between restarts the count', () => {
    const debounce = new SignalDebounce(2000);
    debounce.read('present', 0);
    debounce.read('absent', 1000);
    debounce.read('present', 2000);
    expect(debounce.read('absent', 3000).confirming).toBe(true);
    expect(debounce.read('absent', 4000).confirming).toBe(true);
    expect(debounce.read('absent', 5000).signal).toBe('absent');
  });

  it('reset forgets the published value and a pending absent', () => {
    const debounce = new SignalDebounce(2000);
    debounce.read('absent', 0);
    debounce.reset();
    expect(debounce.read('absent', 5000)).toEqual({ signal: 'unknown', confirming: true });
  });
});

describe('InputMismatch', () => {
  it('is stable after two consecutive reads of the same other input', () => {
    const mismatch = new InputMismatch();
    expect(mismatch.read('HDMI:2', 'HDMI:1')).toBeNull();
    expect(mismatch.read('HDMI:2', 'HDMI:1')).toBe('HDMI:2');
    expect(mismatch.read('HDMI:2', 'HDMI:1')).toBe('HDMI:2');
  });

  it('null or the expected input ends it; another input starts over', () => {
    const mismatch = new InputMismatch();
    mismatch.read('HDMI:2', 'HDMI:1');
    expect(mismatch.read(null, 'HDMI:1')).toBeNull();
    expect(mismatch.read('HDMI:2', 'HDMI:1')).toBeNull();
    expect(mismatch.read('HDMI:3', 'HDMI:1')).toBeNull();
    expect(mismatch.read('HDMI:3', 'HDMI:1')).toBe('HDMI:3');
    expect(mismatch.read('HDMI:1', 'HDMI:1')).toBeNull();
    mismatch.read('HDMI:3', 'HDMI:1');
    mismatch.reset();
    expect(mismatch.read('HDMI:3', 'HDMI:1')).toBeNull();
  });
});
