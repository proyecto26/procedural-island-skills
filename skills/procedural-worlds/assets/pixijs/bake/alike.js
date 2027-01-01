/**
 * Translated code as a text that is the same for two translations of the same thing. The translator numbers its names, and differently in every page, so here each of them gets the place where it
 * is first read for a number. Two names stay two names.
 */
export function alike(code) {
  const places = new Map();
  return JSON.stringify(code).replace(/\\[nt]/g, ' ').replace(/\b(list_nodeUniform|nodeVarying|nodeUniform|nodeConst|nodeVar|list|fn|u)(\d+)(?=_|\b)/g, (name, kind) => {
    if (!places.has(name)) places.set(name, places.size); return `${kind}#${places.get(name)}`;
  });
}
