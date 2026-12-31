type BackHandler = () => boolean;

const handlers = new Map<string, BackHandler>();

/**
 * Registers a back-button interceptor checked in LIFO order when the user
 * presses the browser/Android Back button. Return true to consume the press.
 */
export function registerBackHandler(id: string, handler: BackHandler): () => void {
  handlers.set(id, handler);
  return () => {
    if (handlers.get(id) === handler) {
      handlers.delete(id);
    }
  };
}

/**
 * Runs registered back-button interceptors from most recently registered to oldest.
 * Returns true if any handler consumed the Back navigation event.
 */
export function runBackHandlers(): boolean {
  const entries = Array.from(handlers.values()).reverse();
  for (const handler of entries) {
    try {
      if (handler()) return true;
    } catch {
      // Ignore handler errors so navigation guard never breaks
    }
  }
  return false;
}
