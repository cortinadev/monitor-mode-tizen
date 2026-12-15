import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Poller } from '../../app/src/core/poller';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

/** A task whose runs are recorded and finished by the test. */
function manualTask(): {
  task: (isCurrent: () => boolean) => Promise<void>;
  runs: { startedAt: number; isCurrent: () => boolean; finish: () => void }[];
  active: () => number;
  maxActive: () => number;
} {
  const runs: { startedAt: number; isCurrent: () => boolean; finish: () => void }[] = [];
  let active = 0;
  let maxActive = 0;
  const task = (isCurrent: () => boolean): Promise<void> =>
    new Promise<void>((resolve) => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      runs.push({
        startedAt: Date.now(),
        isCurrent,
        finish: () => {
          active -= 1;
          resolve();
        },
      });
    });
  return { task, runs, active: () => active, maxActive: () => maxActive };
}

describe('Poller', () => {
  it('runs first after the given delay, then with a fixed pause after each run ends', async () => {
    const { task, runs } = manualTask();
    const poller = new Poller(task, 3000);
    const t0 = Date.now();
    poller.start(1500);
    await vi.advanceTimersByTimeAsync(1499);
    expect(runs).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(runs).toHaveLength(1);

    // The run takes 5 s: no second run overlaps it.
    await vi.advanceTimersByTimeAsync(5000);
    expect(runs).toHaveLength(1);
    runs[0]?.finish();
    await vi.advanceTimersByTimeAsync(3000);
    expect(runs).toHaveLength(2);
    expect((runs[1]?.startedAt ?? 0) - t0).toBe(1500 + 5000 + 3000);
    poller.stop();
  });

  it('runNow while a run is in flight queues exactly one extra run right after it', async () => {
    const { task, runs, maxActive } = manualTask();
    const poller = new Poller(task, 3000);
    poller.start(0);
    await vi.advanceTimersByTimeAsync(0);
    expect(runs).toHaveLength(1);
    poller.runNow();
    poller.runNow();
    poller.runNow();
    runs[0]?.finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(runs).toHaveLength(2);
    runs[1]?.finish();
    await vi.advanceTimersByTimeAsync(2999);
    expect(runs).toHaveLength(2);
    expect(maxActive()).toBe(1);
    poller.stop();
  });

  it('runNow when idle runs at once; when stopped it does nothing', async () => {
    const { task, runs } = manualTask();
    const poller = new Poller(task, 3000);
    poller.runNow();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(runs).toHaveLength(0);
    poller.start(3000);
    poller.runNow();
    await vi.advanceTimersByTimeAsync(0);
    expect(runs).toHaveLength(1);
    poller.stop();
  });

  it('stop() during a run marks it stale, schedules nothing and leaves no timer', async () => {
    const { task, runs } = manualTask();
    const poller = new Poller(task, 3000);
    poller.start(0);
    await vi.advanceTimersByTimeAsync(0);
    poller.stop();
    expect(runs[0]?.isCurrent()).toBe(false);
    runs[0]?.finish();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(runs).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(poller.running).toBe(false);
  });

  it('a restart during a run makes the old run stale; the old run does not schedule another', async () => {
    const { task, runs } = manualTask();
    const poller = new Poller(task, 3000);
    poller.start(0);
    await vi.advanceTimersByTimeAsync(0);
    poller.start(1500);
    expect(runs[0]?.isCurrent()).toBe(false);
    runs[0]?.finish();
    await vi.advanceTimersByTimeAsync(1500);
    expect(runs).toHaveLength(2);
    expect(runs[1]?.isCurrent()).toBe(true);
    runs[1]?.finish();
    await vi.advanceTimersByTimeAsync(3000);
    expect(runs).toHaveLength(3);
    poller.stop();
  });

  it('a failing task does not stop polling', async () => {
    let count = 0;
    const poller = new Poller(() => {
      count += 1;
      return Promise.reject(new Error('boom'));
    }, 1000);
    poller.start(0);
    await vi.advanceTimersByTimeAsync(3500);
    expect(count).toBe(4);
    poller.stop();
  });
});
