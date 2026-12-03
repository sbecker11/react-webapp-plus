/** One line of `ps -Ao pid=,ppid=,command=`. */
export interface Proc {
  pid: number;
  ppid: number;
  command: string;
}

export type ProcTable = Map<number, Proc>;

export function parsePs(output: string): ProcTable {
  const table: ProcTable = new Map();
  for (const line of output.split('\n')) {
    const match = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line);
    if (match) {
      const pid = Number(match[1]);
      table.set(pid, { pid, ppid: Number(match[2]), command: match[3]!.trim() });
    }
  }
  return table;
}

/**
 * True for the kinds of process an npm script of this project is made of:
 *  - npm itself (it runs under its own name, or as `node .../npm-cli.js`),
 *  - node running a program from inside `projectRoot` (tsx, vite, concurrently, the servers).
 * False for everything else: any shell, an editor, or another node program that happened to
 * launch `npm run dev`. Those must never be stopped.
 */
export function isScriptRunner(command: string, projectRoot: string): boolean {
  const [program = '', ...args] = command.split(/\s+/);
  const baseName = (path: string) => path.slice(path.lastIndexOf('/') + 1);
  const name = baseName(program);
  if (name === 'npm' || name === 'npx') return true;
  return (
    name === 'node' &&
    args.some(
      (arg) => arg.startsWith(`${projectRoot}/`) || /^np[mx](-cli\.js)?$/.test(baseName(arg)),
    )
  );
}

/**
 * Climbs from a process to the top of the npm script that started it: for a dev server,
 * from the process listening on the port up to the `npm run dev` someone typed. Stopping
 * only the listener would leave its watcher behind, ready to start it again.
 *
 * Never climbs into `keep` (this command's own ancestors) or past a process that is not
 * part of an npm script of this project. A shell in the chain ends the climb too: what is
 * above it exits by itself once everything below has stopped.
 */
export function scriptRoot(
  pid: number,
  table: ProcTable,
  keep: Set<number>,
  projectRoot: string,
): number {
  let root = pid;
  for (;;) {
    const parent = table.get(table.get(root)?.ppid ?? -1);
    if (
      !parent ||
      parent.pid <= 1 ||
      keep.has(parent.pid) ||
      !isScriptRunner(parent.command, projectRoot)
    ) {
      return root;
    }
    root = parent.pid;
  }
}

/** `pid` and everything it started, parents before their children. */
export function withDescendants(pid: number, table: ProcTable): number[] {
  const found = [pid];
  for (const current of found) {
    for (const proc of table.values()) {
      if (proc.ppid === current && !found.includes(proc.pid)) found.push(proc.pid);
    }
  }
  return found;
}

/** A process and each of its ancestors, as far up as the table goes. */
export function withAncestors(pid: number, table: ProcTable): Set<number> {
  const found = new Set<number>();
  for (let current = pid; current > 1 && !found.has(current); ) {
    found.add(current);
    current = table.get(current)?.ppid ?? 0;
  }
  return found;
}
