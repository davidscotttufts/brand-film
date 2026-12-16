// The furnished site on the page: the brand's colours and mark put into the
// engine's theme, the script's files handed over, and the light that follows
// the camera (site.mjs has the rules; this applies them).
import { SRGBColorSpace } from 'three';
import { loadCinemaAssets, lookAt } from 'openflow3d/cinema';
import { fileName, keyed, lightFor, smooth as ramp } from '../site.mjs';
import { hex, mixed } from './look.js';

const num = (c) => c.getHex(SRGBColorSpace);
const LOGO = 'brand:logo';

/** The engine's theme from the brand's tokens: the accent on what is branded, neutrals on the rest. The film's own `theme` wins. */
export function brandTheme(c, theme = {}, mark) {
  const accent = num(hex(c.accent));
  return {
    ...theme,
    colors: {
      wall: num(mixed('#dfe3e5', c.card, 0.2)), band: num(mixed(c.accent, c.stage, 0.6)), accent, beam: accent, rack: num(mixed(c.accent, '#2d3740', 0.62)),
      cab: accent, trailer: 0xf1f2f2, stripe: accent, ...theme.colors,
    },
    ...(theme.logo === null || (!mark && !theme.logo) ? { logo: undefined } : { logo: { width: 11, ...(theme.logo ?? { src: LOGO }) } }),
  };
}

/** Every file the script names, read from the page itself. */
export function siteAssets(script, files, mark) {
  const at = (name) => {
    if (name === LOGO) return mark.texture.image.toDataURL('image/png');
    const url = files[fileName(name)];
    if (!url) throw new Error(`the film has no file for "${name}": run npm run sim`);
    return url;
  };
  return loadCinemaAssets(script, { file: at });
}

/** The dock doors of a scenario: where each is, and which way the hall lies. */
export const docksOf = (scenario) => (scenario.nodes ?? []).filter((n) => n.type === 'dock').map((n) => { const p = Array.isArray(n.position) ? n.position : [n.position.x, 0, n.position.z]; return { x: p[0], z: p[2], yaw: n.yaw ?? 0 }; });

/**
 * The script's light, cutaway and see-through trailers, set for each frame
 * from the camera and the second. The engine reads them from the objects it was
 * given, so they are written there just before it draws.
 */
export function followCamera(script, scenario) {
  const given = script.look === true ? {} : script.look ?? {}, look = (script.look = { ...given });
  const b = script.building, open = script.cutaway?.open ?? 0, fade = script.fadeWalls ? script.fadeWalls.amount ?? 1 : 0, through = script.xray ?? 0;
  if (script.cutaway) script.cutaway = { ...script.cutaway };
  if (script.fadeWalls) script.fadeWalls = script.fadeWalls === true ? {} : { ...script.fadeWalls };
  const xray = (script.xray = [[0, 0]]);
  const docks = docksOf(scenario);
  return (t, camera, target) => {
    const base = lookAt(given, t), o = keyed(open, t), f = keyed(fade, t), l = lightFor({ building: b, docks, open: o, fade: f }, camera, target, base);
    for (const k of ['interior', 'exposure', 'warmth', 'blur']) if (given[k] === undefined) look[k] = l[k];
    // A camera in the hall has the roof over it, and one in a trailer has its walls round it.
    // Walls clear for a camera outside only (from indoors the doors are for looking
    // through), and stand where it looks in from above, over them.
    if (script.cutaway) script.cutaway.open = o * (1 - l.hall);
    if (script.fadeWalls) script.fadeWalls.amount = f * (1 - Math.max(l.hall, l.van)) * (1 - o * ramp((camera.y - (b?.height ?? 10)) / 3));
    xray[0][1] = keyed(through, t) * (1 - Math.min(1, l.van * 2));
  };
}

/**
 * The figures, with pallets still on their way to the trailer left out: the
 * simulation counts one when the dock takes it, the picture shows a forklift
 * driving it in after that.
 */
export function shownKpi(spec, value, loaders, t) {
  const dock = /^(.+)\.loads$/.exec(spec?.count ?? '')?.[1], runs = dock && loaders?.runs.get(dock);
  return runs ? Math.max(0, value - runs.filter((r) => r.taken <= t && r.end > t).length) : value;
}
