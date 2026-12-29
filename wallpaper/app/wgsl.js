/**
 * Says the same in words that the shader compiler of ThreeRT knows. It is the naga of wgpu 25, which refuses two things that three.js 0.188
 * writes and browsers take: `u32( 0.0 )` as the sample of a textureLoad, which must have a sign here, and a whole number as the level of a textureSampleLevel.
 */
export function plainer(code) {
  let text = code.replace(/\bu32\( (\d+)\.0 \)/g, '$1i'), from = 0;
  for (;;) {
    const at = text.indexOf('textureSampleLevel(', from); if (at < 0) return text;
    let i = at + 18, deep = 0, comma = 0; do { const c = text[i]; if (c === '(') deep++; else if (c === ')') deep--; else if (c === ',' && deep === 1) comma = i; i++; } while (deep && i < text.length);
    const level = text.slice(comma + 1, i - 1).trim(); if (/^\d+$/.test(level)) text = `${text.slice(0, comma + 1)} ${level}.0 ${text.slice(i - 1)}`;
    from = at + 19;
  }
}
