import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import net from 'node:net';

/** A port a command is about to use. */
export interface PortNeed {
  name: string;
  port: number;
  /**
   * True when it is fine for this project to hold the port already: a container that is
   * up stays up. False for the dev servers, where "already held by us" means a second
   * `npm run dev`.
   */
  ownIsFine: boolean;
}

export interface Container {
  name: string;
  /** Docker Compose project, or '' for a container started without Compose. */
  project: string;
  /** Ranges of ports on this machine that the container publishes, both ends included. */
  hostPorts: Array<[number, number]>;
}

export interface Listener {
  pid: number;
  program: string;
  /** The folder the program runs in, or null when that cannot be read. */
  folder: string | null;
}

export type Holder =
  | { kind: 'nobody' }
  | { kind: 'own container'; name: string }
  | { kind: 'own program'; pid: number }
  | { kind: 'other container'; name: string; project: string }
  | { kind: 'other program'; pid: number; program: string }
  | { kind: 'unknown' };

/** Reads `docker ps --format '{{.Names}}\t{{.Label "com.docker.compose.project"}}\t{{.Ports}}'`. */
export function parseDockerPs(output: string): Container[] {
  return output
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => {
      const [name = '', project = '', ports = ''] = line.split('\t');
      // "0.0.0.0:5433->5432/tcp, [::]:5433->5432/tcp" or a range, "0.0.0.0:8000-8001->8000-8001/tcp".
      const hostPorts = [...ports.matchAll(/:(\d+)(?:-(\d+))?->/g)].map(
        (match): [number, number] => [Number(match[1]), Number(match[2] ?? match[1])],
      );
      return { name, project, hostPorts };
    });
}

/**
 * Works out who holds a port from what the machine reports. A container counts before a
 * program, because a published port also shows up as a listener owned by Docker itself.
 * "Own" means this Compose project, or a program running from inside this folder.
 */
export function whoHolds(
  port: number,
  facts: { containers: Container[]; listeners: Listener[]; answers: boolean },
  own: { project: string; root: string },
): Holder {
  const container = facts.containers.find((each) =>
    each.hostPorts.some(([from, to]) => port >= from && port <= to),
  );
  if (container) {
    return container.project === own.project
      ? { kind: 'own container', name: container.name }
      : { kind: 'other container', name: container.name, project: container.project };
  }
  const inside = (folder: string | null) =>
    folder !== null && (folder === own.root || folder.startsWith(`${own.root}/`));
  const ours = facts.listeners.find((listener) => inside(listener.folder));
  if (ours) return { kind: 'own program', pid: ours.pid };
  const other = facts.listeners[0];
  if (other) return { kind: 'other program', pid: other.pid, program: other.program };
  // Something accepted a connection, but neither Docker nor the process list shows it.
  return facts.answers ? { kind: 'unknown' } : { kind: 'nobody' };
}

/** Why a command must not go ahead with this port, or null when it may. */
export function problemWith(need: PortNeed, holder: Holder): string | null {
  switch (holder.kind) {
    case 'nobody':
      return null;
    case 'own container':
      return need.ownIsFine ? null : `already in use by this project's container ${holder.name}`;
    case 'own program':
      return need.ownIsFine
        ? null
        : 'already in use by this project: `npm run dev` is running. Stop it with `npm run dev:stop`';
    case 'other container':
      return (
        `held by the container ${holder.name}` +
        (holder.project ? ` (project ${holder.project})` : '')
      );
    case 'other program':
      return `held by another program (pid ${holder.pid}, ${holder.program})`;
    case 'unknown':
      return 'held by a program that could not be identified';
  }
}

export interface PortProblem {
  need: PortNeed;
  problem: string;
}

/** What to print when a command stops before starting anything. Columns lined up. */
export function formatPortProblems(problems: PortProblem[]): string {
  const names = Math.max(...problems.map(({ need }) => need.name.length));
  const ports = Math.max(...problems.map(({ need }) => String(need.port).length));
  return [
    'Nothing was started, because a port it needs is in use:',
    ...problems.map(
      ({ need, problem }) =>
        `  ${need.name.padEnd(names)}  port ${String(need.port).padEnd(ports)}  ${problem}`,
    ),
  ].join('\n');
}

/** Output of a command, or '' when it is missing, fails or takes too long. */
function run(command: string, args: string[]): string {
  try {
    return execFileSync(command, args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 5000,
    });
  } catch {
    return '';
  }
}

const baseName = (path: string) => path.slice(path.lastIndexOf('/') + 1);

function listenersOn(port: number): Listener[] {
  return run('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'])
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const pid = Number(line);
      const folder = run('lsof', ['-a', '-p', String(pid), '-d', 'cwd', '-Fn'])
        .split('\n')
        .find((entry) => entry.startsWith('n'));
      return {
        pid,
        program: baseName(run('ps', ['-p', String(pid), '-o', 'comm=']).trim()) || 'unknown',
        folder: folder ? folder.slice(1) : null,
      };
    });
}

function answers(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host: 'localhost', port });
    const done = (result: boolean) => {
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(500, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

/**
 * Checks the ports a command is about to use and returns the ones it must not go ahead
 * with: held by another project's container or another program, or (for the dev servers)
 * by a copy of this project that is already running.
 *
 * Asks Docker which containers publish which ports, then `lsof` and `ps` for programs.
 * Where one of those is missing or Docker is not running, that source reports nothing
 * and the check gets less exact, never stricter.
 */
export async function findPortProblems(
  needs: PortNeed[],
  own: { project: string; root: string },
): Promise<PortProblem[]> {
  const root = realpathSync(own.root);
  const containers = parseDockerPs(
    run('docker', [
      'ps',
      '--format',
      '{{.Names}}\t{{.Label "com.docker.compose.project"}}\t{{.Ports}}',
    ]),
  );
  const problems: PortProblem[] = [];
  for (const need of needs) {
    const facts = {
      containers,
      listeners: listenersOn(need.port),
      answers: await answers(need.port),
    };
    const problem = problemWith(need, whoHolds(need.port, facts, { project: own.project, root }));
    if (problem) problems.push({ need, problem });
  }
  return problems;
}
