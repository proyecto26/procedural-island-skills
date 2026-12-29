import * as THREE from 'three/webgpu';
import { abs, clamp, cross, dFdx, dFdy, diffuseColor, dot, exp2, Fn, length, max, min, normalize, normalView, normalWorldGeometry, positionViewDirection, positionView, positionWorld, pow, property, roughness, sign, vec3 } from 'three/tsl';
import { cloudShade } from './detail.js';

/** What the look of a surface leaves for its light: height in metres, roughness, light that it gives off. Every look sets those that its material reads. */
export const relief = property('float', 'relief'), rough = property('float', 'rough'), shine = property('vec3', 'shine');

/** The light on a world: the clouds dim the sun, and it can shine through what is thin. */
export class WorldLight extends THREE.PhysicalLightingModel {
  constructor(through = false) { super(); this.through = through; }
  direct(data, builder) {
    if (!data.lightNode?.light?.isDirectionalLight) { super.direct(data, builder); return; }
    const lightColor = data.lightColor.mul(cloudShade(positionWorld)).toVar(), away = data.lightDirection.negate(); super.direct({ ...data, lightColor }, builder);
    // Leaves and blades glow yellow when the sun stands behind them.
    if (this.through) data.reflectedLight.directDiffuse.addAssign(lightColor.mul(diffuseColor.rgb).mul(vec3(1.10, 1, 0.42).mul(1 / Math.PI)).mul(max(dot(normalView, away), 0).mul(0.45).add(pow(max(dot(positionViewDirection, away), 0), 3).mul(1.5))));
  }
  /**
   * How much of its surroundings a surface mirrors, from Karis's short formula ("Physically Based Shading on Mobile", 2014) with
   * the light that bounces twice added (Fdez-Agüera 2019). The table in three.js 0.188 has rough things mirror far more sky at a low angle, which greys lawns and makes relief glitter along its edges.
   */
  computeMultiscattering(f90, f0) {
    const smooth = roughness.oneMinus().toVar(), a = min(smooth.mul(smooth), exp2(clamp(dot(normalView, positionViewDirection), 0, 1).mul(-9.28))).mul(smooth).add(roughness.mul(-0.0275)).add(0.0425).toVar();
    const x = a.mul(-1.04).add(roughness.mul(-0.572)).add(1.04).toVar(), y = a.mul(1.04).add(roughness.mul(0.022)).sub(0.04).toVar();
    const once = f0.mul(x).add(f90.mul(y)).toVar(), lost = x.add(y).oneMinus().toVar(), mean = f0.oneMinus().mul(0.047619).add(f0).toVar();
    return once.add(once.mul(mean).mul(lost).div(lost.mul(mean).oneMinus()));
  }
  /** The pipeline finds the shade in corners from the picture. */
  ambientOcclusion() {}
}

/**
 * A MeshStandardMaterial whose shader is written in steps, each a function that adds TSL to it:
 *   shape  moves the corners, `positionLocal` and `normalLocal`, before a copy is put in its place
 *   look   changes `diffuseColor`, which holds the colours of the material, the corner and the copy, and sets `relief`, `rough` and `shine`
 *   light  returns the lighting model
 * Materials with the same `key` and the same nodes share one program.
 */
export class WorldMaterial extends THREE.MeshStandardNodeMaterial {
  static get type() { return 'WorldMaterial'; }
  constructor({ key = null, shape = null, look = null, light = null, ...options } = {}) {
    super(); Object.assign(this, { key, shape, look, light }); this.setValues(options);
  }
  customProgramCacheKey() { return `${super.customProgramCacheKey()}:${this.key}`; }
  setupPosition(builder) { this.shape?.(builder); return super.setupPosition(builder); }
  setupDiffuseColor(builder) { super.setupDiffuseColor(builder); this.look?.(builder); }
  setupLightingModel() { return this.light?.() ?? new WorldLight(); }
}

/** The normal, seen from the camera, tilted by the slope of a height given in metres. For a `normalNode`. `even` says how far that slope can be trusted, 0 to 1. */
export const bumped = (height = relief, even = 1) => Fn(() => {
  const n = normalView, dx = dFdx(positionView).toVar(), dy = dFdy(positionView).toVar(), r1 = cross(dy, n).toVar(), r2 = cross(n, dx).toVar(), det = dot(dx, r1).toVar(), size = max(abs(det), 1e-9).toVar();
  const grad = sign(det).mul(dFdx(height).mul(r1).add(dFdy(height).mul(r2))).toVar();
  // On a face that falls away diagonally, both screen directions run almost the same way over it. They then say little about
  // the direction across, which would flicker from pixel to pixel, so there the relief fades.
  const way = normalize(dx.add(sign(dot(dx, dy)).mul(dy))).toVar(), along = way.mul(dot(grad, way)).toVar(), sure = min(size.div(length(dx).mul(length(dy)).add(1e-12)), 1).toVar();
  grad.assign(along.add(grad.sub(along).mul(sure).mul(sure).mul(sure)).mul(even));
  return normalize(size.mul(n).sub(clamp(grad, size.mul(-1.5), size.mul(1.5))));
})();

/** How large one pixel is on the surface, in metres. */
export const pixel = (p = positionWorld) => length(dFdx(p).abs().add(dFdy(p).abs()));
/** 1 on faces that look up, -1 on those that look down. */
export const upward = normalWorldGeometry.y;
