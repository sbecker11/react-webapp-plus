import { describe, expect, it } from 'vitest';
import {
  isScriptRunner,
  parsePs,
  scriptRoot,
  withAncestors,
  withDescendants,
} from '../src/cli/processTree.js';
import { formatStopReport } from '../src/cli/stopDev.js';

// How `npm run dev:stop` decides which processes to stop. The rule that matters most is
// what it must NOT stop: a shell, an editor, or any program outside this project.

const ROOT = '/home/dev/app';

/** `ps -Ao pid=,ppid=,command=` while `npm run dev` runs, as typed into a terminal (pid 50). */
const PS = `
    1     0 /sbin/launchd
   40     1 /Applications/Terminal.app/Contents/MacOS/Terminal
   50    40 -zsh
  100    50 npm run dev
  110   100 node ${ROOT}/node_modules/.bin/concurrently -n server,client npm run dev -w server npm run dev -w client
  120   110 npm run dev
  121   110 npm run dev
  130   120 node ${ROOT}/node_modules/.bin/tsx watch src/server.ts
  131   121 node ${ROOT}/node_modules/.bin/vite
  140   130 /usr/local/bin/node --require ${ROOT}/node_modules/tsx/dist/preflight.cjs src/server.ts
  200    50 node /opt/other-project/server.js
`;
const API_LISTENER = 140;
const WEB_LISTENER = 131;

describe('reading the process list', () => {
  it('keeps the pid, the parent and the whole command line', () => {
    const table = parsePs(PS);

    expect(table.size).toBe(11);
    expect(table.get(130)).toEqual({
      pid: 130,
      ppid: 120,
      command: `node ${ROOT}/node_modules/.bin/tsx watch src/server.ts`,
    });
  });
});

describe('what counts as part of an npm script of this project', () => {
  it.each([
    'npm run dev',
    '/usr/local/bin/npm run dev',
    `node ${ROOT}/node_modules/.bin/vite`,
    `/usr/local/bin/node --require ${ROOT}/node_modules/tsx/dist/preflight.cjs src/server.ts`,
    'node /usr/local/lib/node_modules/npm/bin/npm-cli.js run dev',
  ])('yes: %s', (command) => {
    expect(isScriptRunner(command, ROOT)).toBe(true);
  });

  it.each([
    '-zsh',
    'zsh -c npm run dev',
    'sh -c concurrently "npm run dev -w server"',
    'node /opt/other-project/server.js',
    `node ${ROOT}-copy/node_modules/.bin/vite`,
    '/Applications/Code.app/Contents/MacOS/Electron',
    `/usr/bin/python3 ${ROOT}/tool.py`,
  ])('no: %s', (command) => {
    expect(isScriptRunner(command, ROOT)).toBe(false);
  });
});

describe('finding the top of the dev script', () => {
  const table = parsePs(PS);

  it('climbs from either listener to the npm run dev that was typed', () => {
    expect(scriptRoot(API_LISTENER, table, new Set(), ROOT)).toBe(100);
    expect(scriptRoot(WEB_LISTENER, table, new Set(), ROOT)).toBe(100);
  });

  it('stops below the shell it was typed into', () => {
    const root = scriptRoot(API_LISTENER, table, new Set(), ROOT);

    expect(withDescendants(root, table)).not.toContain(50);
    expect(withDescendants(root, table)).not.toContain(40);
  });

  it('does not climb into a node program of another project that launched it', () => {
    const launchedByOther = parsePs(PS.replace('  100    50 npm', '  100   200 npm'));

    expect(scriptRoot(API_LISTENER, launchedByOther, new Set(), ROOT)).toBe(100);
  });

  it('does not climb into a process it was told to keep', () => {
    expect(scriptRoot(API_LISTENER, table, new Set([110]), ROOT)).toBe(120);
  });

  it('stays put when the parent is missing from the list', () => {
    expect(scriptRoot(999, table, new Set(), ROOT)).toBe(999);
  });
});

describe('everything under the dev script', () => {
  const table = parsePs(PS);

  it('lists the whole tree, parents before children, and nothing outside it', () => {
    expect(withDescendants(100, table)).toEqual([100, 110, 120, 121, 130, 131, 140]);
  });

  it('lists a process and its ancestors, for the command to protect itself', () => {
    expect([...withAncestors(131, table)]).toEqual([131, 121, 110, 100, 50, 40]);
  });
});

describe('the printed stop report', () => {
  it('lines the columns up', () => {
    const text = formatStopReport([
      { name: 'API', port: 3000, outcome: 'stopped' },
      { name: 'Web app', port: 5173, outcome: 'not running' },
    ]);

    expect(text).toBe(['API      port 3000  stopped', 'Web app  port 5173  not running'].join('\n'));
  });

  it('says why a port was left alone', () => {
    const text = formatStopReport([
      {
        name: 'Web app',
        port: 5173,
        outcome: 'left alone',
        detail: 'the port is held by another program (pid 77, Python)',
      },
    ]);

    expect(text).toBe(
      'Web app  port 5173  left alone: the port is held by another program (pid 77, Python)',
    );
  });
});
