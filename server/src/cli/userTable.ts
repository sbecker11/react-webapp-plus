import type { UserListing } from '../repos/users.js';

const HEADINGS = ['ID', 'Name', 'Email', 'Created (UTC)'];

/** "2026-12-02 21:47". UTC, so the same row prints the same on every machine. */
function formatDate(date: Date): string {
  return date.toISOString().slice(0, 16).replace('T', ' ');
}

/** Plain-text table of users for the terminal: one line each, columns padded to line up. */
export function formatUserTable(users: UserListing[]): string {
  if (users.length === 0) return 'No users yet.';

  const rows = users.map((user) => [
    user.id,
    user.display_name,
    user.email,
    formatDate(user.created_at),
  ]);
  const widths = HEADINGS.map((heading, column) =>
    Math.max(heading.length, ...rows.map((row) => row[column]!.length)),
  );
  const line = (cells: string[]) =>
    cells.map((cell, column) => cell.padEnd(widths[column]!)).join('  ').trimEnd();

  return [
    line(HEADINGS),
    line(widths.map((width) => '-'.repeat(width))),
    ...rows.map(line),
    '',
    `${users.length} ${users.length === 1 ? 'user' : 'users'}`,
  ].join('\n');
}
