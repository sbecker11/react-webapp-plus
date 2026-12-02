import type { ReactNode } from 'react';

/** A message about the whole form. Errors interrupt screen readers; successes wait their turn. */
export function Alert({ kind, children }: { kind: 'error' | 'success'; children: ReactNode }) {
  return (
    <p className={`alert alert-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      {children}
    </p>
  );
}
