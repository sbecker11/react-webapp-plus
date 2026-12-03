import { describe, expect, it } from 'vitest';
import {
  formatPortProblems,
  parseDockerPs,
  problemWith,
  whoHolds,
  type Container,
  type Listener,
  type PortNeed,
} from '../src/cli/portCheck.js';

// How `npm run dev` and the Docker start commands decide whether a port they need is free
// to use. Nothing here touches the machine: what Docker and the process list would report
// is written out by hand.

const OWN = { project: 'this-app', root: '/home/dev/app' };

const container = (name: string, project: string, port: number): Container => ({
  name,
  project,
  hostPorts: [[port, port]],
});
const listener = (pid: number, program: string, folder: string | null): Listener => ({
  pid,
  program,
  folder,
});
const facts = (over: Partial<Parameters<typeof whoHolds>[1]> = {}) => ({
  containers: [],
  listeners: [],
  answers: false,
  ...over,
});

describe('reading the list of running containers', () => {
  it('takes the port on this machine, not the one inside the container', () => {
    const [db] = parseDockerPs('app-db-1\tthis-app\t0.0.0.0:5433->5432/tcp, [::]:5433->5432/tcp\n');

    expect(db).toEqual({
      name: 'app-db-1',
      project: 'this-app',
      hostPorts: [
        [5433, 5433],
        [5433, 5433],
      ],
    });
  });

  it('reads a range of ports, and a container with no project or no published port', () => {
    const list = parseDockerPs(
      'ranged\t\t0.0.0.0:8000-8002->8000-8002/tcp\nprivate\tthis-app\t3000/tcp\n',
    );

    expect(list[0]).toEqual({ name: 'ranged', project: '', hostPorts: [[8000, 8002]] });
    expect(list[1]).toEqual({ name: 'private', project: 'this-app', hostPorts: [] });
  });

  it('gives an empty list when Docker says nothing', () => {
    expect(parseDockerPs('')).toEqual([]);
  });
});

describe('working out who holds a port', () => {
  it('is nobody when nothing publishes it, listens on it or answers', () => {
    expect(whoHolds(5432, facts(), OWN)).toEqual({ kind: 'nobody' });
  });

  it('is our own container when its Compose project is this one', () => {
    const holder = whoHolds(5432, facts({ containers: [container('app-db-1', 'this-app', 5432)] }), OWN);

    expect(holder).toEqual({ kind: 'own container', name: 'app-db-1' });
  });

  it('is another container when the project differs, even with the same image', () => {
    const holder = whoHolds(
      5432,
      facts({ containers: [container('sushi-postgres', 'sushi', 5432)] }),
      OWN,
    );

    expect(holder).toEqual({ kind: 'other container', name: 'sushi-postgres', project: 'sushi' });
  });

  it('names the container, not Docker, for a published port', () => {
    // A published port also shows as a listener that belongs to Docker itself.
    const holder = whoHolds(
      5432,
      facts({
        containers: [container('sushi-postgres', 'sushi', 5432)],
        listeners: [listener(900, 'com.docker.backend', '/')],
      }),
      OWN,
    );

    expect(holder.kind).toBe('other container');
  });

  it('finds a container by a port inside a published range', () => {
    const ranged: Container = { name: 'ranged', project: '', hostPorts: [[8000, 8002]] };

    expect(whoHolds(8001, facts({ containers: [ranged] }), OWN).kind).toBe('other container');
    expect(whoHolds(8003, facts({ containers: [ranged] }), OWN).kind).toBe('nobody');
  });

  it('is our own program when it runs from this folder or below it', () => {
    const below = facts({ listeners: [listener(140, 'node', '/home/dev/app/server')] });

    expect(whoHolds(3000, below, OWN)).toEqual({ kind: 'own program', pid: 140 });
  });

  it('is another program when it runs anywhere else, including a folder with a similar name', () => {
    const elsewhere = facts({ listeners: [listener(77, 'Python', '/home/dev/app-copy')] });

    expect(whoHolds(3000, elsewhere, OWN)).toEqual({ kind: 'other program', pid: 77, program: 'Python' });
  });

  it('is another program when its folder cannot be read', () => {
    const hidden = facts({ listeners: [listener(5, 'postgres', null)] });

    expect(whoHolds(5432, hidden, OWN).kind).toBe('other program');
  });

  it('is unknown when something answers but nothing shows who', () => {
    expect(whoHolds(5432, facts({ answers: true }), OWN)).toEqual({ kind: 'unknown' });
  });
});

describe('deciding whether a command may go ahead', () => {
  const database: PortNeed = { name: 'Database', port: 5432, ownIsFine: true };
  const api: PortNeed = { name: 'API', port: 3000, ownIsFine: false };

  it('goes ahead when the port is free', () => {
    expect(problemWith(database, { kind: 'nobody' })).toBeNull();
    expect(problemWith(api, { kind: 'nobody' })).toBeNull();
  });

  it('goes ahead when our own container already holds a container port', () => {
    expect(problemWith(database, { kind: 'own container', name: 'app-db-1' })).toBeNull();
  });

  it('stops a second dev server, and says how to stop the first', () => {
    const problem = problemWith(api, { kind: 'own program', pid: 140 });

    expect(problem).toContain('`npm run dev` is running');
    expect(problem).toContain('`npm run dev:stop`');
  });

  it('stops for another container and names it and its project', () => {
    const holder = { kind: 'other container', name: 'sushi-postgres', project: 'sushi' } as const;

    expect(problemWith(database, holder)).toBe('held by the container sushi-postgres (project sushi)');
  });

  it('names a container that has no project without the brackets', () => {
    const holder = { kind: 'other container', name: 'loose', project: '' } as const;

    expect(problemWith(database, holder)).toBe('held by the container loose');
  });

  it('stops for another program and names it', () => {
    const holder = { kind: 'other program', pid: 77, program: 'Python' } as const;

    expect(problemWith(api, holder)).toBe('held by another program (pid 77, Python)');
  });

  it('stops when the holder cannot be identified', () => {
    expect(problemWith(database, { kind: 'unknown' })).toBe(
      'held by a program that could not be identified',
    );
  });
});

describe('the printed list of port problems', () => {
  it('says nothing was started and lines the columns up', () => {
    const text = formatPortProblems([
      {
        need: { name: 'Database', port: 5432, ownIsFine: true },
        problem: 'held by the container sushi-postgres (project sushi)',
      },
      {
        need: { name: 'API', port: 80, ownIsFine: false },
        problem: 'held by another program (pid 77, Python)',
      },
    ]);

    expect(text).toBe(
      [
        'Nothing was started, because a port it needs is in use:',
        '  Database  port 5432  held by the container sushi-postgres (project sushi)',
        '  API       port 80    held by another program (pid 77, Python)',
      ].join('\n'),
    );
  });
});
