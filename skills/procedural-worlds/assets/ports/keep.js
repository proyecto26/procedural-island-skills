// Who frees what. What a port makes for the graphics card stays there until somebody frees it.

/**
 * What was made, last first, is taken back when an island goes, and also when its start fails, so that a game can try again. `free` says how one thing is taken back. If that fails for
 * one, the others go all the same, and the first error is thrown in the end: that of a start that failed, if it is given.
 */
export function createKeeper(free = (thing) => thing.dispose()) {
  const made = [];
  return {
    keep(thing) { made.push(thing); return thing; },
    dispose(failed) { const wrong = failed ? [failed] : []; while (made.length) try { free(made.pop()); } catch (error) { wrong.push(error); } if (wrong.length) throw wrong[0]; },
  };
}

/** What a port made for the things of the engine, each once. Between `begin` and `sweep` everything asks for what the next world needs. What nobody asked for goes. */
export function createStore(free) {
  const made = new Map(), used = new Set();
  return {
    of(key, make) { used.add(key); if (!made.has(key)) made.set(key, make()); return made.get(key); },
    values: () => made.values(), count: () => made.size,
    begin() { used.clear(); },
    sweep() { for (const [key, thing] of made) if (!used.has(key)) { made.delete(key); free(thing); } },
    dispose() { used.clear(); this.sweep(); },
  };
}
