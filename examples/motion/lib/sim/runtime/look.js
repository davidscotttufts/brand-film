// The look: the light the materials reflect, the surfaces, and the finishing
// passes (contact shadow, a little bloom, tone). It is set from the brand's
// tokens and the quality asked for, once, so frames stay a function of time.
import {
  CanvasTexture, Color, DoubleSide, HalfFloatType, Mesh, MeshBasicMaterial, MeshStandardMaterial, NoColorSpace, NeutralToneMapping,
  PMREMGenerator, RepeatWrapping, SRGBColorSpace, Scene, SphereGeometry, BoxGeometry, BackSide, Vector2, WebGLRenderTarget,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export const hex = (s) => new Color(s);
export const mixed = (a, b, k) => new Color(a).lerp(new Color(b), k);
const num = (c) => c.getHex(SRGBColorSpace);

/** The engine's theme from the brand: accents where the eye should go, neutrals everywhere else. */
export function themeFrom(c) {
  const steel = '#8d959e', dark = mixed(c.stage, '#23272c', 0.6);
  return {
    background: num(mixed(c.stage, '#dfe4e8', 0.85)), floor: num(hex('#c9ccce')), grid: num(hex('#b9bdc1')),
    belt: num(hex('#2a2d31')), frame: num(hex(steel)), upright: num(mixed(c.accent, '#2d3740', 0.62)), beam: num(hex(c.accent)),
    shuttle: num(hex(c.accent)), lift: num(mixed(c.accent, '#59636d', 0.45)), station: num(hex('#aeb5bc')), operator: num(hex('#5f6f82')),
    load: num(mixed(c.accent, '#ffffff', 0.1)), highlight: num(hex(c.accentOnStage)), hover: num(mixed(c.accentOnStage, '#ffffff', 0.4)),
    labelText: c.stageText, labelBackground: c.stage, shadows: true, dark: num(dark),
  };
}

/** A soft studio sky with three large lights, baked into the map that every material reflects. */
export function environment(renderer, scene, intensity = 0.55) {
  const room = new Scene(), geos = [];
  const add = (g, color, k, x, y, z, lookAtCentre) => { geos.push(g); const m = new Mesh(g, new MeshBasicMaterial({ color: new Color(color).multiplyScalar(k), side: lookAtCentre ? DoubleSide : BackSide })); m.position.set(x, y, z); if (lookAtCentre) m.lookAt(0, 0, 0); room.add(m); };
  add(new SphereGeometry(50, 32, 16), '#aeb9c4', 0.5, 0, 0, 0);
  add(new BoxGeometry(60, 0.5, 60), '#6f6f6c', 0.35, 0, -14, 0);
  for (const [w, h, k, x, y, z] of [[26, 12, 6, -22, 24, 14], [18, 8, 4, 24, 20, 18], [30, 6, 3, 0, 28, -24]]) add(new BoxGeometry(w, h, 0.2), '#ffffff', k, x, y, z, true);
  const pm = new PMREMGenerator(renderer), map = pm.fromScene(room, 0.05).texture;
  for (const g of geos) g.dispose();
  scene.environment = map; scene.environmentIntensity = intensity;
  return () => { scene.environment = null; map.dispose(); pm.dispose(); };
}

/** A repeatable canvas texture drawn by code: seeded, so it is the same everywhere. */
export function drawn(size, draw, { color = true, repeat = true } = {}) {
  const c = document.createElement('canvas'); c.width = size[0]; c.height = size[1];
  draw(c.getContext('2d'), size[0], size[1]);
  const t = new CanvasTexture(c);
  t.colorSpace = color ? SRGBColorSpace : NoColorSpace; t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}
export const seeded = (seed) => { let s = seed >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

/** Fine speckle and broad, soft patches: what makes a flat floor read as concrete or asphalt. */
const ground = (base, speck, patch, seed, joints = 0) => drawn([1024, 1024], (g, w, h) => {
  const r = seeded(seed);
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 70; i++) {
    const x = r() * w, y = r() * h, rad = 60 + r() * 190;
    for (const [dx, dy] of [[0, 0], [w, 0], [-w, 0], [0, h], [0, -h]]) { const q = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, rad); q.addColorStop(0, `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${patch})`); q.addColorStop(1, 'rgba(128,128,128,0)'); g.fillStyle = q; g.fillRect(0, 0, w, h); }
  }
  for (let i = 0; i < 26000; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${speck * r()})`; const s = 0.6 + r() * 1.5; g.fillRect(r() * w, r() * h, s, s); }
  if (joints) { g.strokeStyle = `rgba(40,42,45,${joints})`; g.lineWidth = 2; g.strokeRect(0, 0, w, h); }
});

/** UVs in metres from world x and z, for flat ground that came without any. */
function groundUV(mesh, metres) {
  const p = mesh.geometry.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { uv[2 * i] = (p.getX(i) + mesh.position.x) / metres; uv[2 * i + 1] = (p.getZ(i) + mesh.position.z) / metres; }
  mesh.geometry.setAttribute('uv', new (p.constructor)(uv, 2));
}

/** Concrete inside, asphalt outside; the engine's metre grid is hidden. */
export function surfaces(view) {
  const { scene } = view, yard = scene.getObjectByName('yard');
  // A truck has a 'floor' too: the hall's is the one that lies in the scene itself.
  const floor = scene.children.find((o) => o.name === 'floor') ?? view.root?.children.find((o) => o.name === 'floor');
  if (floor) { groundUV(floor, 9); floor.material.dispose(); floor.material = new MeshStandardMaterial({ map: ground('#a9a9a6', 0.1, 0.03, 11, 0.4), roughness: 0.5, metalness: 0, envMapIntensity: 0.8 }); }
  if (yard) { groundUV(yard, 14); const old = yard.material; yard.material = new MeshStandardMaterial({ map: ground('#8b8a87', 0.16, 0.014, 5), roughness: 0.94, metalness: 0, polygonOffset: true, polygonOffsetFactor: old.polygonOffsetFactor, polygonOffsetUnits: old.polygonOffsetUnits }); old.dispose(); yard.receiveShadow = true; }
  for (const o of scene.children) if (o.isLineSegments) o.visible = false;
  scene.traverse((o) => { if (o.name === 'dock-well' && o.material) { o.material = o.material.clone(); o.material.color.set('#8f8e8b'); o.material.roughness = 0.95; } });
}

/**
 * The light's balance. The engine's sky sets the sun and the fill for the hour;
 * with an environment map as well that is too flat, so the fill comes down, the
 * sun up, and the ground runs out into the horizon.
 */
export function balance(view) {
  const { scene } = view, seen = new WeakMap();
  const scale = (l, k) => { if (!l) return; if (seen.get(l) !== l.intensity) { l.intensity *= k; seen.set(l, l.intensity); } };
  let hemi; scene.traverse((o) => { if (o.isHemisphereLight) hemi ??= o; });
  return () => {
    scale(hemi, 0.5); scale(scene.getObjectByName('sun'), 0.95);
    if (scene.fog?.isFog) { scene.fog.near = Math.min(scene.fog.near, 70); scene.fog.far = Math.min(scene.fog.far, 330); }
  };
}

/**
 * The finishing passes. Returns { draw, size, dispose }. `level`: 'full' has
 * contact shadows and bloom, 'none' draws straight to the canvas (phones, and
 * browsers drawing on the CPU).
 */
export function finishing(renderer, scene, camera, level) {
  renderer.toneMapping = NeutralToneMapping;
  if (level === 'none') return { draw: (raw) => raw(scene, camera), size() {}, dispose() {} };
  const target = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  // The pass makes its noise with Math.random as it is built: give it the same numbers every time.
  const random = Math.random;
  let ao;
  Math.random = seeded(17);
  try { ao = new GTAOPass(scene, camera, 4, 4); } finally { Math.random = random; }
  ao.updateGtaoMaterial({ radius: 0.9, distanceExponent: 1.4, thickness: 1.6, scale: 1.1, samples: 16, distanceFallOff: 1 });
  ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, rings: 2, samples: 16 });
  ao.blendIntensity = 0.85;
  ao.normalMaterial.side = DoubleSide; // the dock wells are drawn from both sides: they hide what is behind them here too
  // Glass, walls that have mostly faded and the sky cast no contact shadow: leave them out of that pass.
  const hide = ao._overrideVisibility?.bind(ao), hidden = [];
  if (hide) {
    ao._overrideVisibility = () => { hide(); scene.traverse((o) => { if (o.visible && o.isMesh && ((o.material?.transparent && o.material.opacity < 0.75) || o.name === 'sky-dome' || o.name === 'brand-mark')) { o.visible = false; hidden.push(o); } }); };
    const back = ao._restoreVisibility.bind(ao);
    ao._restoreVisibility = () => { for (const o of hidden.splice(0)) o.visible = true; back(); };
  }
  composer.addPass(ao);
  const bloom = new UnrealBloomPass(new Vector2(4, 4), 0.1, 0.5, 0.92);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  return {
    draw() { composer.render(0); },
    size(w, h, ratio) { composer.setPixelRatio(ratio); composer.setSize(w, h); },
    dispose() { ao.dispose(); bloom.dispose(); composer.dispose(); target.dispose(); },
  };
}
