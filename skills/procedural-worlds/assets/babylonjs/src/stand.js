import * as THREE from 'three/webgpu';
/** A picture that stands for one that Babylon.js has: its name is what the code calls it. */
export const stand = (name) => Object.assign(name === 'Sun' ? new THREE.Data3DTexture(new Uint8Array(32), 2, 2, 2) : new THREE.DataTexture(new Uint8Array(4), 1, 1), { name, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, needsUpdate: true });
