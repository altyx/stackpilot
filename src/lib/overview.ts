import type { ContainerInspect, ContainerSummary } from '../api/types';
import { containerName } from './format';
import type { StackOverview } from './stacks';

export type ContainerHealth = 'healthy' | 'unhealthy' | 'starting' | 'none';

/**
 * Health as Docker reports it in the list's `Status` ("Up 2 hours (healthy)").
 * Read from the text rather than an inspect per container: the list is
 * already loaded and refreshed.
 */
export function containerHealth(container: ContainerSummary): ContainerHealth {
  const status = container.Status;
  if (status.includes('(unhealthy)')) return 'unhealthy';
  if (status.includes('(healthy)')) return 'healthy';
  if (status.includes('(health: starting)')) return 'starting';
  return 'none';
}

/** Exit code of a stopped container, from "Exited (1) 3 hours ago". */
export function exitCode(container: ContainerSummary): number | null {
  const match = /^Exited \((-?\d+)\)/.exec(container.Status);
  return match ? Number(match[1]) : null;
}

/**
 * Codes a requested stop leaves behind: 0, and the SIGINT/SIGTERM exits of
 * apps that don't trap the signal. Any other code needs the container's
 * inspect to tell a crash from a stop (see `stoppedOnPurpose`).
 */
const CLEAN_EXIT_CODES: ReadonlySet<number> = new Set([0, 130, 143]);

/** An exited container whose code alone can't tell a crash from a stop. */
export function needsStopCheck(container: ContainerSummary): boolean {
  if (container.State !== 'exited') return false;
  const code = exitCode(container);
  return code !== null && !CLEAN_EXIT_CODES.has(code);
}

/**
 * Whether Docker's record of a container exited with an unclean code points
 * to a requested stop rather than a crash.
 */
export function stoppedOnPurpose(inspect: ContainerInspect): boolean {
  if (inspect.State.OOMKilled) return false;
  // A SIGKILL the kernel didn't send for memory: `docker stop` past its
  // timeout, which is how a PID 1 that doesn't trap SIGTERM (a shell, most
  // apps not written for containers) always ends, or `docker kill`.
  if (inspect.State.ExitCode === 137) return true;
  const policy = inspect.HostConfig.RestartPolicy;
  switch (policy?.Name) {
    // Docker restarts these after any exit, except a requested stop.
    case 'always':
    case 'unless-stopped':
      return true;
    // Same while retries remain: a crash leaves it exited only once exhausted.
    case 'on-failure':
      return (
        policy.MaximumRetryCount === 0 || (inspect.RestartCount ?? 0) < policy.MaximumRetryCount
      );
    default:
      return false;
  }
}

export type ProblemKind = 'unhealthy' | 'restarting' | 'crashed' | 'dead';

export interface ContainerProblem {
  container: ContainerSummary;
  kind: ProblemKind;
}

const PROBLEM_ORDER: Record<ProblemKind, number> = {
  unhealthy: 0,
  restarting: 1,
  crashed: 2,
  dead: 3,
};

/**
 * Containers worth a look, most urgent first. `stopVerdicts` holds, for the
 * containers `needsStopCheck` picks, whether they were stopped on purpose:
 * one without a verdict yet is left out rather than flagged, then cleared.
 */
export function containerProblems(
  containers: ContainerSummary[],
  stopVerdicts: ReadonlyMap<string, boolean>,
): ContainerProblem[] {
  const problems: ContainerProblem[] = [];
  for (const container of containers) {
    const kind = problemOf(container, stopVerdicts);
    if (kind) problems.push({ container, kind });
  }
  return problems.sort(
    (a, b) =>
      PROBLEM_ORDER[a.kind] - PROBLEM_ORDER[b.kind] ||
      containerName(a.container).localeCompare(containerName(b.container)),
  );
}

function problemOf(
  container: ContainerSummary,
  stopVerdicts: ReadonlyMap<string, boolean>,
): ProblemKind | null {
  if (container.State === 'dead') return 'dead';
  if (container.State === 'restarting') return 'restarting';
  if (containerHealth(container) === 'unhealthy') return 'unhealthy';
  if (needsStopCheck(container) && stopVerdicts.get(container.Id) === false) return 'crashed';
  return null;
}

export interface ContainerCounts {
  total: number;
  running: number;
  stopped: number;
  healthy: number;
  unhealthy: number;
  starting: number;
  /** Containers without a healthcheck: Docker can't tell their health. */
  unchecked: number;
}

export function countContainers(containers: ContainerSummary[]): ContainerCounts {
  const counts: ContainerCounts = {
    total: containers.length,
    running: 0,
    stopped: 0,
    healthy: 0,
    unhealthy: 0,
    starting: 0,
    unchecked: 0,
  };
  for (const container of containers) {
    if (container.State === 'running') counts.running += 1;
    else counts.stopped += 1;
    const health = containerHealth(container);
    if (health === 'none') counts.unchecked += 1;
    else counts[health] += 1;
  }
  return counts;
}

export interface StackCounts {
  total: number;
  /** Every container running. */
  complete: number;
  partial: number;
  /** No container running, including stacks Portainer knows but that have none. */
  stopped: number;
}

export function countStackStates(overviews: StackOverview[]): StackCounts {
  const counts: StackCounts = { total: overviews.length, complete: 0, partial: 0, stopped: 0 };
  for (const { running, total } of overviews) {
    if (total > 0 && running === total) counts.complete += 1;
    else if (running > 0) counts.partial += 1;
    else counts.stopped += 1;
  }
  return counts;
}
