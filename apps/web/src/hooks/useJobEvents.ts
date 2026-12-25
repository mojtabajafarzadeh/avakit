import { useEffect, useRef } from 'react';
import { subscribeEvents } from '../api/eventBus';
import type { JobEvent } from '../api/jobs';

/** Subscribe to `/ws` events; the handler always sees the latest closure. */
export function useJobEvents(handler: (ev: JobEvent) => void): void {
  const ref = useRef(handler);
  useEffect(() => {
    ref.current = handler;
  }, [handler]);
  useEffect(() => subscribeEvents((ev) => ref.current(ev)), []);
}
