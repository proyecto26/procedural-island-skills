// Runs before a page does: notes each frame, and whether something was drawn in it. The first usable picture is the first of five frames in a row that were all drawn and none later than 250 ms after the one before.
// `FRAMES.shift` moves the clock that the page gets with each frame, so that two pages can be brought to the same moment.
(() => {
  const F = window.FRAMES = { at: [], drawn: [], usable: 0, shift: 0 }, ask = window.requestAnimationFrame.bind(window); let draws = 0; window.requestAnimationFrame = (f) => ask((t) => f(t + F.shift));
  for (const P of [window.WebGL2RenderingContext, window.GPUQueue]) if (P) for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'submit']) { const f = P.prototype[k]; if (f) P.prototype[k] = function (...a) { draws++; return f.apply(this, a); }; }
  ask(function each(t) {
    const n = F.at.length; F.at.push(t); F.drawn.push(draws); draws = 0;
    // `drawn` of a frame counts what came since the one before.
    if (!F.usable && n > 5 && document.querySelector('canvas') && [0, 1, 2, 3, 4].every((i) => F.drawn[n - i] > 0 && F.at[n - i] - F.at[n - i - 1] < 250)) F.usable = F.at[n - 5];
    ask(each);
  });
})();
