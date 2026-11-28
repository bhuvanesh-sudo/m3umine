/** Tiny observable state: set(patch) notifies listeners of keys whose value changed. */
export function createStore(initial = {}) {
  let state = { ...initial };
  const listeners = new Map();
  return {
    get: () => state,
    set(patch) {
      const changed = Object.keys(patch).filter((k) => state[k] !== patch[k]);
      state = { ...state, ...patch };
      for (const k of changed) for (const fn of listeners.get(k) || []) fn(state[k], state);
    },
    on(key, fn) {
      if (!listeners.has(key)) listeners.set(key, new Set());
      listeners.get(key).add(fn);
      return () => listeners.get(key).delete(fn);
    },
  };
}
