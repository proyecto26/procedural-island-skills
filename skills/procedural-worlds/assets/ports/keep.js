// Who frees what. What a port makes for the graphics card stays there until somebody frees it.

/** Does all `steps`, also those after one that fails, and throws the first error in the end: that in `failed`, if one is why they are done. */
export function undo(steps, ...failed) {
  const wrong = failed; for (const step of steps) try { step(); } catch (error) { wrong.push(error); } if (wrong.length) throw wrong[0];
}

/** What was made, last first, is taken back when an island goes, and also when its start `failed`, so that a game can try again. `free` says how one thing is taken back. */
export function createKeeper(free = (thing) => thing.dispose()) {
  const made = [];
  return {
    keep(thing) { made.push(thing); return thing; },
    dispose(...failed) { undo(made.splice(0).reverse().map((thing) => () => free(thing)), ...failed); },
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

/** Gives each object a number of its own, so that what many share can be known by it. */
export function numbering() {
  const numbers = new WeakMap(); let last = 0;
  return (thing) => { if (!numbers.has(thing)) numbers.set(thing, ++last); return numbers.get(thing); };
}
