import type { ContainerStatsResponse } from '../api/types';
import { cpuPercent, memoryUsed } from './resources';

/**
 * Time between two readings. Docker takes about a second to answer each one
 * (it waits for a second sample to compute the CPU delta), so a shorter pace
 * would only stack requests up.
 */
export const LIVE_SAMPLE_INTERVAL_MS = 3_000;

/** How far back the curve goes: long enough to see a spike come and go. */
export const LIVE_WINDOW_MS = 2 * 60_000;

/** Readings the window holds at the regular pace: the chart's x-axis slots. */
export const LIVE_WINDOW_SLOTS = LIVE_WINDOW_MS / LIVE_SAMPLE_INTERVAL_MS;

export interface LiveSample {
  /** When the reading came back, in ms since the epoch. */
  at: number;
  /** Share of one core, as `docker stats` shows it; `null` when unreadable. */
  cpu: number | null;
  memory: number | null;
  /** The container's memory limit, or the host's memory when it has none. */
  memoryLimit: number | null;
}

export function toLiveSample(stats: ContainerStatsResponse, at: number): LiveSample {
  const limit = stats.memory_stats?.limit;
  return {
    at,
    cpu: cpuPercent(stats),
    memory: memoryUsed(stats),
    memoryLimit: limit && limit > 0 ? limit : null,
  };
}

/**
 * Adds a reading and drops those that fell out of the window. Going by time
 * rather than by count keeps a window cached while the screen was closed
 * from being drawn as if it had just been read.
 */
export function appendLiveSample(
  samples: readonly LiveSample[],
  sample: LiveSample,
  windowMs: number = LIVE_WINDOW_MS,
): LiveSample[] {
  const kept = samples.filter((previous) => previous.at > sample.at - windowMs);
  return [...kept, sample];
}

/**
 * Top of the chart's scale. It follows the window's peak, with headroom so
 * the curve doesn't touch the edge, but never drops below `floor`: an idle
 * container's noise would otherwise fill the whole chart and look busy.
 */
export function chartCeiling(values: readonly (number | null)[], floor: number): number {
  const peak = values.reduce<number>(
    (max, value) => (value === null ? max : Math.max(max, value)),
    0,
  );
  return Math.max(peak * 1.2, floor);
}

/** The most recent reading that has a value, for the figure next to the curve. */
export function latestValue(values: readonly (number | null)[]): number | null {
  for (let index = values.length - 1; index >= 0; index--) {
    const value = values[index];
    if (value !== null) return value;
  }
  return null;
}

export interface ChartPoint {
  x: number;
  y: number;
}

/**
 * Lines of a sparkline, newest reading on the right edge, one slot per
 * reading. A missing reading breaks the line rather than being bridged: a
 * gap reads as "no data", a bridge would invent some.
 */
export function sparklineSegments(
  values: readonly (number | null)[],
  {
    slots,
    width,
    height,
    ceiling,
  }: { slots: number; width: number; height: number; ceiling: number },
): ChartPoint[][] {
  const step = slots > 1 ? width / (slots - 1) : 0;
  const offset = slots - values.length;
  const segments: ChartPoint[][] = [];
  let current: ChartPoint[] = [];
  values.forEach((value, index) => {
    if (value === null) {
      if (current.length > 0) segments.push(current);
      current = [];
      return;
    }
    const ratio = ceiling > 0 ? Math.min(Math.max(value / ceiling, 0), 1) : 0;
    current.push({ x: (offset + index) * step, y: height - ratio * height });
  });
  if (current.length > 0) segments.push(current);
  return segments;
}
