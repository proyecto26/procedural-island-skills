// Prints the code of a few worlds. Run it in any runtime and compare: node, bun, deno. `--write` saves them.
import { writeFileSync } from 'node:fs';
import { fingerprint } from '../src/world/fingerprint.js';
import { generateWorld } from '../src/world/generate.js';

const codes = {};
for (const [recipe, seed] of [['village', 26], ['town', 12], ['alpine', 17], ['volcanic', 4]]) codes[`${recipe} ${seed}`] = fingerprint(generateWorld(recipe, seed));
console.log(JSON.stringify(codes));
if (process.argv.includes('--write')) writeFileSync(new URL('./fingerprints.json', import.meta.url), `${JSON.stringify(codes, null, 2)}\n`);
