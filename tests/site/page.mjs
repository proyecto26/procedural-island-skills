// The public page with another engine than three.js, for the build.mjs of each port: one file beside page.js, in the newest folder of a checkout of gh-pages. All of the page is in it as it is there, except what
// draws: stage.js and letters.js come from `site/` in the tests of the port. `own` is how the port is built. Everything that came along keeps its license, in a file of its own.
import { readdir, readFile, writeFile } from 'node:fs/promises'; import { resolve } from 'node:path';
const engine = resolve(import.meta.dirname, '../../skills/procedural-worlds/assets/engine/src');
export async function pageWith({ root, tests, file, name, own: { both, build, plugins } }) {
  const code = (await readdir(root)).filter((n) => /^v\d+$/.test(n)).sort((a, b) => b.slice(1) - a.slice(1))[0], to = `${resolve(root)}/${code}`;
  const page = { name: 'page', setup(b) {
    // islands.js has begun with the first island long before this file is there, so both use the same one.
    b.onResolve({ filter: /^\.\/islands\.js$/ }, ({ path }) => ({ path, external: true })); b.onResolve({ filter: /^\.\/(stage|letters)\.js$/ }, ({ path }) => ({ path: `${tests}/site/${path.slice(2)}` }));
    b.onResolve({ filter: /^\.\/engine\// }, ({ path, importer }) => (importer.startsWith(`${to}/`) ? { path: path.replace('./engine', engine) } : undefined));
  } };
  const { metafile } = await build({ ...both, entryPoints: [`${to}/page.js`], outfile: `${to}/${file}.js`, plugins: [page, ...plugins], minify: true, metafile: true, legalComments: 'none', banner: { js: `// The page with ${name} instead of three.js, made by ${tests.split('/').slice(-2).join('/')}/build.mjs of the repository. Licenses: ${file}.LICENSE.txt.` } });
  const wrong = Object.keys(metafile.inputs).filter((n) => /three\.(webgpu|tsl|module)|three\/src/.test(n)); if (wrong.length) throw new Error(`does not belong in the page: ${wrong}`);
  const [out] = Object.values(metafile.outputs), owners = [...new Set(Object.entries(out.inputs).filter(([, { bytesInOutput: n }]) => n).map(([f]) => /^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(f)?.[1]).filter(Boolean))].sort(), texts = [];
  for (const dir of owners) { const { name: what, version, license } = JSON.parse(await readFile(`${dir}/package.json`)), text = (await readdir(dir)).find((n) => /^licen[sc]e/i.test(n)); if (!text) console.log(`no license file: ${what} (${license})`); texts.push(`${what} ${version}\n\n${text ? (await readFile(`${dir}/${text}`, 'utf8')).trim() : license}\n`); }
  await writeFile(`${to}/${file}.LICENSE.txt`, texts.join(`\n${'-'.repeat(60)}\n\n`)); console.log(`${code}/${file}.js`, out.bytes, 'bytes'); return to;
}
