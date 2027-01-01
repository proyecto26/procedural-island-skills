// The tools of ports/tools for PlayCanvas.
//   node tools.mjs serve               serves out/ on port 5696
//   node tools.mjs shot "query" name   takes the picture of three.js (out/<name>-three.png) and of PlayCanvas (out/<name>-playcanvas.png). Ends with 1 if anything went wrong: an error of the
//                                      page or of the graphics card, no end in time, or a picture that is missing or of one colour
//   node tools.mjs compare name ...    how far each two are from each other. Ends with 1 past the limits. `a:b` compares two files given by their names without .png
import { judge } from '../ports/tools/compare.mjs'; import { serve } from '../ports/tools/serve.mjs'; import { shot } from '../ports/tools/shot.mjs';
const here = import.meta.dirname, own = 'playcanvas', port = 5696, [what, ...rest] = process.argv.slice(2); process.chdir(here);
if (what === 'serve') await serve(here, port);
else if (what === 'shot') await shot({ port, own, query: rest[0], name: rest[1] });
else if (what === 'compare') process.exit(await judge(`${here}/out`, own, rest) ? 1 : 0);
else { console.log('serve, shot or compare'); process.exit(1); }
