// What a game does: the package alone, with a few things of its own.
import { AppBase, AppOptions, CameraComponentSystem, Color, createGraphicsDevice, Entity, FILLMODE_FILL_WINDOW, LightComponentSystem, RenderComponentSystem, RESOLUTION_AUTO, StandardMaterial, Texture } from 'playcanvas';
import { createIslands } from '@dist/playcanvas.js';

const params = new URLSearchParams(location.search), log = (...a) => { (window.LOG ??= []).push(a.join(' ')); console.log(...a); };
const canvas = Object.assign(document.createElement('canvas'), { id: 'playcanvas' }); document.body.append(canvas);
const device = await createGraphicsDevice(canvas, { deviceTypes: [params.get('api') === 'webgl' ? 'webgl2' : 'webgpu'], antialias: false }), app = new AppBase(canvas);
app.init(Object.assign(new AppOptions(), { graphicsDevice: device, componentSystems: [CameraComponentSystem, LightComponentSystem, RenderComponentSystem] })); app.setCanvasFillMode(FILLMODE_FILL_WINDOW); app.setCanvasResolution(RESOLUTION_AUTO);
// A lamp with shadows, and a sun whose shadows stand still, which the game has drawn before there is an island.
let lamp = null, still = null; if (params.has('lamp')) { const eye = new Entity('eye'); eye.addComponent('camera'); eye.setPosition(0, 0, 6); const ground = new Entity('ground'); ground.addComponent('render', { type: 'box' }); app.root.addChild(ground); lamp = new Entity('lamp'); lamp.setPosition(0, 2, 2); lamp.addComponent('light', { type: 'omni', castShadows: true, range: 20 }); app.root.addChild(eye); app.root.addChild(lamp); still = new Entity('still'); still.addComponent('light', { type: 'directional', castShadows: true }); app.root.addChild(still); for (let i = 0; i < 3; i++) app.render(); still.light.shadowUpdateMode = 0; still.was = still.light.light.shadowMap; eye.destroy(); ground.destroy(); if (params.get('lamp') === 'away') app.root.removeChild(lamp); }
const from = performance.now(), islands = await createIslands(app, { recipe: params.get('world') ?? 'village', seed: params.get('seed') ?? 26, quality: params.get('quality') ?? 'high', hour: Number(params.get('hour') ?? 15.5) }); log('ready after', Math.round(performance.now() - from), 'ms');
// A box and a ball of the game, before the first house.
const house = islands.world.buildings[0], a = house.angle + 0.5, at = (d, side) => { const x = house.x + Math.sin(a) * d + Math.cos(a) * side, z = house.z + Math.cos(a) * d - Math.sin(a) * side; return [x, islands.heightAt(x, z) + 0.6, z]; };
const thing = (type, place, colour) => { const entity = new Entity(type), material = Object.assign(new StandardMaterial(), { diffuse: new Color(...colour), useMetalness: true, metalness: 0, gloss: 0.5 }); material.update(); entity.addComponent('render', { type, material }); entity.setLocalScale(1.2, 1.2, 1.2); entity.setPosition(...place); app.root.addChild(entity); return entity; };
const box = thing('box', at(9, -1.2), [0.91, 0.25, 0.19]), ball = thing('sphere', at(9, 1.2), [0.35, 0.58, 0.95]);
const [x, y, z] = at(15, 0); islands.look({ x, y: y + 2.4, z }, { x: house.x, y: house.y + 2, z: house.z });
Object.assign(window, { islands, app, device, box, ball, lamp, still, createIslands, Entity, Texture });
if (params.has('still')) app.autoRender = false; else app.on('update', (passed) => { box.rotate(0, passed * 57, 0); islands.update(Math.min(passed, 0.1)); }); app.start(); addEventListener('resize', () => app.resizeCanvas()); window.DONE = true;
