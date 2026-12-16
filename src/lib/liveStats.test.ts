import type { ContainerStatsResponse } from '../api/types';
import {
  appendLiveSample,
  chartCeiling,
  latestValue,
  sparklineSegments,
  toLiveSample,
  type LiveSample,
} from './liveStats';

function sample(at: number, cpu: number | null = 1, memory: number | null = 1): LiveSample {
  return { at, cpu, memory, memoryLimit: null };
}

describe('toLiveSample', () => {
  const stats: ContainerStatsResponse = {
    // Half a core on a 2-core host, sampled 1 s apart.
    cpu_stats: { cpu_usage: { total_usage: 1_500 }, system_cpu_usage: 4_000, online_cpus: 2 },
    precpu_stats: { cpu_usage: { total_usage: 1_000 }, system_cpu_usage: 2_000 },
    memory_stats: { usage: 900, limit: 4_000, stats: { inactive_file: 100 } },
  };

  it('reads CPU, memory without page cache, and the limit', () => {
    expect(toLiveSample(stats, 42)).toEqual({ at: 42, cpu: 50, memory: 800, memoryLimit: 4_000 });
  });

  it('keeps unreadable values as missing', () => {
    expect(toLiveSample({}, 0)).toEqual({ at: 0, cpu: null, memory: null, memoryLimit: null });
  });
});

describe('appendLiveSample', () => {
  it('adds the reading at the end', () => {
    expect(appendLiveSample([sample(0)], sample(3), 10).map((s) => s.at)).toEqual([0, 3]);
  });

  it('drops readings that fell out of the window', () => {
    const samples = [sample(0), sample(5), sample(8)];
    expect(appendLiveSample(samples, sample(12), 10).map((s) => s.at)).toEqual([5, 8, 12]);
  });

  it('drops a whole stale window after a long absence', () => {
    expect(appendLiveSample([sample(0), sample(3)], sample(100), 10)).toEqual([sample(100)]);
  });
});

describe('chartCeiling', () => {
  it('leaves headroom above the peak', () => {
    expect(chartCeiling([20, null, 50, 10], 10)).toBe(60);
  });

  it('never goes below the floor, so idle noise stays flat', () => {
    expect(chartCeiling([0.2, 0.5], 10)).toBe(10);
    expect(chartCeiling([], 10)).toBe(10);
  });
});

describe('latestValue', () => {
  it('skips trailing missing readings', () => {
    expect(latestValue([1, 2, null])).toBe(2);
    expect(latestValue([null])).toBeNull();
  });
});

describe('sparklineSegments', () => {
  const box = { slots: 5, width: 100, height: 10, ceiling: 10 };

  it('puts the newest reading on the right edge', () => {
    expect(sparklineSegments([0, 5, 10], box)).toEqual([
      [
        { x: 50, y: 10 },
        { x: 75, y: 5 },
        { x: 100, y: 0 },
      ],
    ]);
  });

  it('breaks the line on a missing reading', () => {
    const segments = sparklineSegments([1, null, 2, 3], box);
    expect(segments.map((points) => points.map((point) => point.x))).toEqual([[25], [75, 100]]);
  });

  it('clamps values to the chart', () => {
    const [points] = sparklineSegments([-5, 50], box);
    expect(points.map((point) => point.y)).toEqual([10, 0]);
  });
});
