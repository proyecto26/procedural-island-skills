// Builds Island Whale.app from the scene here, our engine and the desktop host of ThreeRT, which is not part of this repository.
//   node build.mjs <folder of github.com/threert/examples> [--page]
// It leaves the app in dist/, changes one file of that clone (host.patch) and copies host/ into its apps. It installs nothing.
// --page: only what is written in JavaScript, into the app that is there.
import { execFileSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const here = import.meta.dirname, engine = join(here, '../skills/procedural-worlds/assets/engine'), host = process.argv[2] && resolve(process.argv[2]), id = 'island-whale', pageOnly = process.argv.includes('--page');
const fail = (why) => { console.error(why); process.exit(1); }, run = (command, args, options) => execFileSync(command, args, { stdio: 'inherit', ...options });
if (!host || !existsSync(join(host, 'hosts/desktop/src/mac.rs'))) fail('Usage: node build.mjs <folder of github.com/threert/examples, cloned with --recursive>');
if (!existsSync(join(host, 'node_modules/esbuild'))) fail(`Run npm ci in ${host} first.`);
if (!existsSync(join(engine, 'node_modules/three'))) fail(`Run pnpm install in ${engine} first.`);
const { build } = createRequire(join(host, 'package.json'))('esbuild');

// The window behind the icons. Applied once: the reverse works only where it already is.
const patch = join(here, 'host.patch'), git = (...args) => { try { execFileSync('git', ['apply', ...args, patch], { cwd: host, stdio: 'pipe' }); return true; } catch { return false; } };
if (!git('--check', '--reverse') && !git()) fail('host.patch does not fit this version of threert/examples. It was made for 88c83d5.');

const out = join(here, 'dist'), app = join(out, 'Island Whale.app'), resources = join(app, 'Contents/Resources'), common = { bundle: true, format: 'iife', target: 'es2022', minify: true, logLevel: 'warning', legalComments: 'none' };
if (!pageOnly) rmSync(app, { recursive: true, force: true });
mkdirSync(resources, { recursive: true }); mkdirSync(join(app, 'Contents/MacOS'), { recursive: true });
await build({ ...common, platform: 'neutral', entryPoints: [join(host, 'vendor/ThreeRT/webgpu/js/index.ts')], outfile: join(resources, 'runtime.js') });
// The three.js of our engine, not the older one of the examples, and only one copy of it.
const three = { name: 'three', setup(b) { b.onResolve({ filter: /^three(\/|$)/ }, ({ path, kind, pluginData }) => (pluginData === 'ours' ? undefined : b.resolve(path === 'three' ? 'three/webgpu' : path, { kind, resolveDir: engine, pluginData: 'ours' }))); } };
await build({ ...common, platform: 'browser', entryPoints: [join(here, 'app/main.js')], outfile: join(resources, 'app.js'), plugins: [three] });

const sign = () => run('codesign', ['--force', '--sign', '-', '--entitlements', join(host, 'hosts/desktop/App.entitlements'), app]);
if (pageOnly) { sign(); process.exit(0); }

const crate = join(host, 'apps', id, 'targets/desktop'); mkdirSync(crate, { recursive: true }); cpSync(join(here, 'host'), crate, { recursive: true });
run('cargo', ['build', '--release', '-p', id], { cwd: host });
copyFileSync(join(host, 'target/release', id), join(app, 'Contents/MacOS', id));
for (const [from, to] of [['LICENSE', 'LICENSE-threert-examples'], ['vendor/ThreeRT/LICENSE', 'LICENSE-ThreeRT'], ['vendor/ThreeRT/THIRD_PARTY_NOTICES.md', 'NOTICES-ThreeRT.md']]) copyFileSync(join(host, from), join(resources, to));
copyFileSync(join(engine, 'node_modules/three/LICENSE'), join(resources, 'LICENSE-three.js'));
writeFileSync(join(app, 'Contents/Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>Island Whale</string>
  <key>CFBundleIdentifier</key><string>com.proyecto26.island-whale</string>
  <key>CFBundleExecutable</key><string>${id}</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>0.1.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>LSUIElement</key><true/>
  <key>NSHighResolutionCapable</key><true/>
  <key>LSEnvironment</key><dict><key>MallocLargeCache</key><string>0</string></dict>
</dict></plist>
`);
// Signed for this Mac only. JavaScriptCore needs the entitlement to compile the page.
sign();
console.log(app);
