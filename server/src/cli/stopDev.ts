import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { parsePs, scriptRoot, withAncestors, withDescendants } from './processTree.js';

/** One dev server to look for: the port it listens on and what to call it. */
export interface Target {
  port: number;
  name: string;
}

export type Outcome = 'stopped' | 'not running' | 'left alone';

export interface TargetResult extends Target {
  outcome: Outcome;
  /** For 'left alone': the other program that holds the port. */
  detail?: string;
}

/** Output of a command, or '' when it exits non-zero (lsof does when it finds nothing). */
function run(command: string, args: string[]): string {
  try {
    return execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new Error(`This command needs "${command}", which macOS and Linux have.`);
    }
    return '';
  }
}

function listeners(port: number): number[] {
  return run('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'])
    .split('\n')
    .filter(Boolean)
    .map(Number);
}

/** The folder a process is running in, or null when that cannot be read. */
function workingFolder(pid: number): string | null {
  const line = run('lsof', ['-a', '-p', String(pid), '-d', 'cwd', '-Fn'])
    .split('\n')
    .find((entry) => entry.startsWith('n'));
  return line ? line.slice(1) : null;
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function signal(pids: Iterable<number>, name: NodeJS.Signals): void {
  for (const pid of pids) {
    try {
      process.kill(pid, name);
    } catch {
      // Already gone, which is the aim.
    }
  }
}

/**
 * Stops the dev servers that `npm run dev` started in this project, from any terminal.
 *
 * A port alone does not say whose server it is, so a listener is touched only if it runs
 * from inside `repoRoot`. From there it climbs to the `npm run dev` on top and stops that
 * whole tree, so no file watcher is left behind to start a server again.
 */
export async function stopDevServers(repoRoot: string, targets: Target[]): Promise<TargetResult[]> {
  const root = realpathSync(repoRoot);
  const table = parsePs(run('ps', ['-Ao', 'pid=,ppid=,command=']));
  // This command and the `npm run` above it must survive.
  const keep = withAncestors(process.pid, table);
  const doomed = new Set<number>();

  const results = targets.map((target): TargetResult => {
    const pids = listeners(target.port).filter((pid) => !keep.has(pid));
    if (pids.length === 0) return { ...target, outcome: 'not running' };

    const ours = pids.filter((pid) => {
      const folder = workingFolder(pid);
      return folder !== null && (folder === root || folder.startsWith(`${root}/`));
    });
    if (ours.length === 0) {
      const program = table.get(pids[0]!)?.command.split(/\s+/)[0] ?? 'unknown';
      const other = program.slice(program.lastIndexOf('/') + 1);
      return {
        ...target,
        outcome: 'left alone',
        detail: `the port is held by another program (pid ${pids[0]}, ${other})`,
      };
    }
    for (const pid of ours) {
      for (const each of withDescendants(scriptRoot(pid, table, keep, root), table)) {
        if (!keep.has(each)) doomed.add(each);
      }
    }
    return { ...target, outcome: 'stopped' };
  });

  // Ask first, so the servers can close their connections; insist only if that is ignored.
  signal(doomed, 'SIGTERM');
  for (let waited = 0; waited < 5000 && [...doomed].some(isAlive); waited += 100) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  signal([...doomed].filter(isAlive), 'SIGKILL');

  return results;
}

/** One line per dev server, columns lined up: "API      port 3000  stopped". */
export function formatStopReport(results: TargetResult[]): string {
  const names = Math.max(...results.map((result) => result.name.length));
  const ports = Math.max(...results.map((result) => String(result.port).length));
  return results
    .map((result) =>
      [
        result.name.padEnd(names),
        `port ${String(result.port).padEnd(ports)}`,
        result.detail ? `${result.outcome}: ${result.detail}` : result.outcome,
      ].join('  '),
    )
    .join('\n');
}
