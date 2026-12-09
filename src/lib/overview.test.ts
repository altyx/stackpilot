import { makeContainer, makeContainerInspect } from '../testing/fixtures';
import type { StackOverview } from './stacks';
import {
  containerHealth,
  containerProblems,
  countContainers,
  countStackStates,
  exitCode,
  needsStopCheck,
  stoppedOnPurpose,
} from './overview';

describe('containerHealth', () => {
  it('reads the health Docker appends to the status', () => {
    expect(containerHealth(makeContainer({ Status: 'Up 2 hours (healthy)' }))).toBe('healthy');
    expect(containerHealth(makeContainer({ Status: 'Up 5 min (unhealthy)' }))).toBe('unhealthy');
    expect(containerHealth(makeContainer({ Status: 'Up 3 s (health: starting)' }))).toBe(
      'starting',
    );
    expect(containerHealth(makeContainer({ Status: 'Up 2 hours' }))).toBe('none');
  });
});

describe('exitCode', () => {
  it('parses the code of a stopped container', () => {
    expect(exitCode(makeContainer({ Status: 'Exited (1) 3 hours ago' }))).toBe(1);
    expect(exitCode(makeContainer({ Status: 'Exited (0) 2 days ago' }))).toBe(0);
    expect(exitCode(makeContainer({ Status: 'Up 2 hours' }))).toBeNull();
  });
});

describe('containerProblems', () => {
  const exited = (name: string, code: number) =>
    makeContainer({
      Id: name,
      Names: [`/${name}`],
      State: 'exited',
      Status: `Exited (${code}) 1 hour ago`,
    });

  it('flags unhealthy, looping, crashed and dead containers, most urgent first', () => {
    const problems = containerProblems(
      [
        makeContainer({ Names: ['/ok'], Status: 'Up 2 hours (healthy)' }),
        exited('crashed', 1),
        makeContainer({ Names: ['/zombie'], State: 'dead', Status: 'Dead' }),
        makeContainer({ Names: ['/loop'], State: 'restarting', Status: 'Restarting (1) 5 s ago' }),
        makeContainer({ Names: ['/sick'], Status: 'Up 1 hour (unhealthy)' }),
      ],
      new Map([['crashed', false]]),
    );
    expect(problems.map((p) => [p.container.Names[0], p.kind])).toEqual([
      ['/sick', 'unhealthy'],
      ['/loop', 'restarting'],
      ['/crashed', 'crashed'],
      ['/zombie', 'dead'],
    ]);
  });

  it('flags an unclean exit only once its inspect rules out a requested stop', () => {
    const names = containerProblems(
      [exited('clean', 0), exited('stopped', 137), exited('crashed', 1), exited('pending', 2)],
      new Map([
        ['stopped', true],
        ['crashed', false],
      ]),
    ).map((p) => p.container.Names[0]);
    expect(names).toEqual(['/crashed']);
  });
});

describe('needsStopCheck', () => {
  it('picks exited containers whose code a requested stop does not explain', () => {
    const exited = (code: number) =>
      makeContainer({ State: 'exited', Status: `Exited (${code}) 1 hour ago` });
    expect([0, 130, 143].map((code) => needsStopCheck(exited(code)))).toEqual([
      false,
      false,
      false,
    ]);
    expect(needsStopCheck(exited(137))).toBe(true);
    expect(needsStopCheck(exited(1))).toBe(true);
    expect(needsStopCheck(makeContainer({ Status: 'Up 2 hours' }))).toBe(false);
  });
});

describe('stoppedOnPurpose', () => {
  const inspect = (
    exitCode: number,
    restart: string,
    extra: { oom?: boolean; maxRetries?: number; restarts?: number } = {},
  ) =>
    makeContainerInspect({
      RestartCount: extra.restarts ?? 0,
      State: {
        Status: 'exited',
        Running: false,
        Paused: false,
        Restarting: false,
        ExitCode: exitCode,
        OOMKilled: extra.oom ?? false,
        StartedAt: '2026-09-16T14:05:00Z',
        FinishedAt: '2026-09-16T15:05:00Z',
      },
      HostConfig: { RestartPolicy: { Name: restart, MaximumRetryCount: extra.maxRetries ?? 0 } },
    });

  it('takes a SIGKILL for a stop past its timeout, unless out of memory', () => {
    expect(stoppedOnPurpose(inspect(137, 'no'))).toBe(true);
    expect(stoppedOnPurpose(inspect(137, 'always', { oom: true }))).toBe(false);
  });

  it('reads a stop from a restart policy Docker did not apply', () => {
    expect(stoppedOnPurpose(inspect(1, 'always'))).toBe(true);
    expect(stoppedOnPurpose(inspect(1, 'unless-stopped'))).toBe(true);
    expect(stoppedOnPurpose(inspect(1, 'on-failure'))).toBe(true);
    expect(stoppedOnPurpose(inspect(1, 'on-failure', { maxRetries: 3, restarts: 1 }))).toBe(true);
  });

  it('keeps a crash when nothing points to a stop', () => {
    expect(stoppedOnPurpose(inspect(1, 'no'))).toBe(false);
    expect(stoppedOnPurpose(inspect(1, ''))).toBe(false);
    expect(stoppedOnPurpose(inspect(1, 'on-failure', { maxRetries: 3, restarts: 3 }))).toBe(false);
  });
});

describe('countContainers', () => {
  it('counts states and health, with containers lacking a healthcheck apart', () => {
    expect(
      countContainers([
        makeContainer({ State: 'running', Status: 'Up (healthy)' }),
        makeContainer({ State: 'running', Status: 'Up (unhealthy)' }),
        makeContainer({ State: 'running', Status: 'Up (health: starting)' }),
        makeContainer({ State: 'exited', Status: 'Exited (0) 1 day ago' }),
      ]),
    ).toEqual({
      total: 4,
      running: 3,
      stopped: 1,
      healthy: 1,
      unhealthy: 1,
      starting: 1,
      unchecked: 1,
    });
  });
});

describe('countStackStates', () => {
  const stack = (running: number, total: number) => ({ running, total }) as StackOverview;

  it('splits complete, partial and stopped stacks', () => {
    expect(countStackStates([stack(2, 2), stack(1, 3), stack(0, 2), stack(0, 0)])).toEqual({
      total: 4,
      complete: 1,
      partial: 1,
      stopped: 2,
    });
  });
});
