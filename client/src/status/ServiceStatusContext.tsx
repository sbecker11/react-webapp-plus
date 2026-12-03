import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { onServerTrouble } from '../api/client';
import { fetchUnavailableServices, type ServiceName } from '../api/health';

interface ServiceStatusValue {
  /** The services known to be down right now. Empty when all is well. */
  unavailable: ServiceName[];
  /** Asks the server again now and resolves with the fresh list. */
  check(): Promise<ServiceName[]>;
}

const ServiceStatusContext = createContext<ServiceStatusValue | null>(null);

/** How often to ask while everything is up, and while something is down. */
const POLL_MS = { up: 30_000, down: 5_000 };

function sameServices(a: ServiceName[], b: ServiceName[]): boolean {
  return a.length === b.length && a.every((name, i) => name === b[i]);
}

/**
 * Knows which back-end services are down. It asks GET /api/health when the page loads, on a
 * timer after that (more often during an outage, so recovery shows up quickly), and at once
 * whenever an API call fails in a way that points at the server.
 */
export function ServiceStatusProvider({ children }: { children: ReactNode }) {
  const [unavailable, setUnavailable] = useState<ServiceName[]>([]);
  const inFlight = useRef<Promise<ServiceName[]> | null>(null);

  const check = useCallback(() => {
    // Callers that ask while a check is running share its answer.
    inFlight.current ??= fetchUnavailableServices().then((found) => {
      inFlight.current = null;
      setUnavailable((current) => (sameServices(current, found) ? current : found));
      return found;
    });
    return inFlight.current;
  }, []);

  useEffect(() => {
    void check();
    return onServerTrouble(() => void check());
  }, [check]);

  const anyDown = unavailable.length > 0;
  useEffect(() => {
    const timer = setInterval(() => void check(), anyDown ? POLL_MS.down : POLL_MS.up);
    return () => clearInterval(timer);
  }, [anyDown, check]);

  const value = useMemo(() => ({ unavailable, check }), [unavailable, check]);
  return <ServiceStatusContext.Provider value={value}>{children}</ServiceStatusContext.Provider>;
}

export function useServiceStatus(): ServiceStatusValue {
  const value = useContext(ServiceStatusContext);
  if (!value) throw new Error('useServiceStatus must be used inside <ServiceStatusProvider>');
  return value;
}

/**
 * True while something an action needs is down, which is when its button should be off.
 * Everything that talks to the server needs the API and the database. Name what else the
 * action needs, e.g. useServiceDown('email') for one that sends mail.
 */
export function useServiceDown(...alsoNeeds: ServiceName[]): boolean {
  const { unavailable } = useServiceStatus();
  return unavailable.some(
    (name) => name === 'api' || name === 'database' || alsoNeeds.includes(name),
  );
}
