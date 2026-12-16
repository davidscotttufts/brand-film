// Starter simulations: each is a function from a few plain settings to a
// complete scene: the layout (an openflow3d scenario), its building, yard and
// light (an openflow3d cinema script: the furnished site, its racking, people,
// forklifts and models), the what-if controls the live player offers, and a
// camera tour that plays if a film gives no shots of its own.
//
//   npm run sim -- starters                     what there is, in words
//   npm run sim -- new truck-dock --id arrival  adds one to sims.json
//
// Every distance, speed and time here is generic: none is measured from a real
// site. Metres and seconds; +X along the dock wall, +Z out to the yard, +Y up.
import { SAMPLES } from './samples.mjs';

const P = (x, y, z) => [x, y, z];
const track = (id, from, to, exits, o = {}) => ({ type: 'track', id, path: { start: from, segments: to.map((p) => ({ to: p })) }, speed: 0.8, style: 'belt', exits, ...o });
const DT = 1 / 60; // two steps a film frame at real time, so slow shots move evenly

/** The common hall: a dock wall at z = 22 with the yard beyond it, the floor behind, racking at the back. */
const HALL = { x0: -38, x1: 18, z0: -22, z1: 22, height: 11.5 };
const DOORS = [-26, -20.5, -15, -9.5, -4, 1.5, 7, 12.5];
/** Doors on the dock wall. A trailer stands at some of the doors nothing is simulated at. */
const doorsOn = (xs, busy = []) => xs.map((x, i) => ({ wall: 'z1', at: x, width: 3.2, height: 3.4, kind: 'dock', ...(!busy.includes(x) && i % 3 !== 2 ? { trailer: true } : {}) }));
const hall = (over = {}) => ({ ...HALL, style: 'warehouse', office: true, sign: { at: -12 }, ...over });
/** Early light, low and warm across the yard. */
const morning = (T, from = 5.9, to = 6.3) => ({ hour: [[0, from], [T, to]], latitude: 48, day: 150, north: 203, seed: 7, weather: { cloud: 0.3, fog: 0.1 } });
const YARD = { parked: 8, seed: 4 };
/** Racking, floor markings, and pallets waiting in the lanes of the doors in `stocked`. */
function inside(xs, stocked, over = {}) {
  const stock = stocked.flatMap((x, k) => [14.8, 16.15, 17.5, 18.85].flatMap((z, i) => [-0.72, 0.72].flatMap((dx, j) => ((i * 5 + j * 3 + k * 7) % 4 ? [{ x: x + dx, z }] : []))));
  return {
    racks: [{ x0: -35, x1: 15, z0: -21, z1: -8.4, along: 'z', levels: 4 }],
    zones: [
      ...xs.flatMap((x) => [{ kind: 'staging', x0: x - 1.55, x1: x + 1.55, z0: 14, z1: 19.7 }, { kind: 'hatch', x0: x - 1.5, x1: x + 1.5, z0: 20, z1: 21.5 }]),
      { kind: 'walkway', x0: -36.5, x1: -1.5, z0: 12.3, z1: 13.6 }, { kind: 'walkway', x0: -36.5, x1: 15, z0: -4.4, z1: -3.1 },
    ],
    stock, columns: [14.5, 14.67], seed: 4, ...over,
  };
}
/** The sample models a starter is drawn with, by part; "models" in sims.json changes them. */
const MODELS = { tractor: SAMPLES.tractor, forklift: SAMPLES.forklift, person: SAMPLES.person, pallet: SAMPLES.pallet, case: SAMPLES.case };

/** A dock with a truck that arrives on camera, or one that has been standing there since before the scene. */
const arriving = (id, x, o = {}) => ({ type: 'dock', id, position: P(x, 0, HALL.z1), yaw: -90, mode: 'outbound', interval: 100000, firstAt: 4, capacity: 6, maneuverTime: 62, handlingTime: 8, ...o });
const parked = (id, x, o = {}) => arriving(id, x, { firstAt: 0, maneuverTime: 0.5, capacity: 60, ...o });

/** Pallets carried from a pickup to the lane of a dock door, on one-way lanes. The door's own forklift (the script's `loaders`) drives them into the trailer. */
const shuttleFleet = ({ id = 'trucks', kind = 'forklift', vehicles = 2, from, pickup, capacity = 2, place = [-1.5, 0], door, out }) => {
  const z1 = 14.4, a = P(from[0], 0, from[1]);
  return {
    type: 'fleet', id, kind, vehicles, speed: kind === 'forklift' ? 1.8 : 1.4, handlingTime: 5,
    waypoints: { a, b: P(from[0], 0, z1), d: P(door, 0, z1), c: P(door - 4, 0, z1), e: P(door - 6, 0, z1), f: P(door - 6, 0, 17.4) },
    lanes: [['a', 'b'], ['b', 'd'], ['d', 'c'], ['c', 'e'], ['e', 'f']],
    homes: ['e', 'f'], pickups: [{ id: pickup, at: 'a', capacity, place }], dropoffs: [{ id: `${out}-drop`, at: 'd', output: out }],
  };
};

const pallet = { kind: 'pallet', length: 1.2, width: 0.8, height: 1.15 };
const carton = { kind: 'case', length: 0.5, width: 0.35, height: 0.3 };

/** Cartons palletized, stretch wrapped and left for the fleet, along z = 11 from x to x + 8. */
const palletLine = ({ x = 1.2, z = 11, wrap = 18, layers = 3, cycle = 2 }) => [
  { type: 'palletizer', id: 'palletizer', position: P(x + 1.2, 0, z), perLayer: 4, layers, cycleTime: cycle, output: 'pallet-belt', pallet: { ...pallet, height: 0.15 + 0.3 * layers } },
  track('pallet-belt', P(x + 2.5, 0.45, z), [P(x + 4.3, 0.45, z)], ['wrapper'], { speed: 0.35, style: 'roller', spacing: 0.3, width: 1 }),
  { type: 'station', id: 'wrapper', position: P(x + 5.2, 0, z), yaw: 0, capacity: 1, processTime: { const: wrap }, output: 'staging', operator: 'none' },
];

/** Pick stations along a belt, each on a spur, all feeding one take-away belt that ends at `to`. */
function pickLine({ xs, rate, pick, z = 2.5, collect = 11, to = 1.2, end = 'palletizer' }) {
  const nodes = [{ type: 'source', id: 'receiving', output: 'belt-1', rate, load: { ...carton, dest: xs.map((_, i) => `pick-${i + 1}`) } }];
  xs.forEach((x, i) => {
    const last = i === xs.length - 1, n = i + 1;
    nodes.push(
      track(`belt-${n}`, P(i ? xs[i - 1] : x - 6, 0.8, z), [P(x, 0.8, z)], last ? [`spur-${n}`] : [`spur-${n}`, `belt-${n + 1}`], { speed: 1 }),
      track(`spur-${n}`, P(x, 0.8, z), [P(x + 0.4, 0.8, z + 0.6), P(x + 0.4, 0.8, z + 3)], [`pick-${n}`], { speed: 0.6, style: 'roller' }),
      { type: 'station', id: `pick-${n}`, position: P(x + 0.4, 0.8, z + 3.6), yaw: 90, capacity: 1, processTime: { triangular: [pick * 0.6, pick * 0.95, pick * 1.6] }, output: `take-${n}`, operatorAt: [0, -0.9] },
      track(`take-${n}`, P(x + 0.4, 0.8, z + 4.2), [P(x + 0.4, 0.8, collect)], [`collect-${n}`], { speed: 0.6, style: 'roller' }),
      track(`collect-${n}`, P(x + 0.4, 0.8, collect), [P(last ? to : xs[i + 1] + 0.4, 0.8, collect)], [last ? end : `collect-${n + 1}`], { mergePolicy: 'alternate' }),
    );
  });
  return nodes;
}

const whatIf = (key, label, value, min, max, step, unit = '') => ({ key, label, value, min, max, step, unit });
const scenario = (name, description, duration, nodes, kpis) => ({ version: 1, name, description, seed: 7, dt: DT, duration, nodes, kpis });

export const STARTERS = {
  'truck-dock': {
    title: 'Truck and dock',
    summary: 'A truck comes into the yard, swings past its door and reverses on; forklifts load it. Other doors stand busy.',
    ask: ['a truck arriving', 'a truck backing onto a dock', 'our yard', 'dock doors', 'loading a trailer'],
    controls: [whatIf('doors', 'Dock doors', 6, 3, 8, 1), whatIf('docking', 'Docking time', 62, 40, 120, 2, 's'), whatIf('forklifts', 'Forklifts', 2, 1, 3, 1)],
    build({ doors, docking, forklifts }) {
      const xs = DOORS.slice(DOORS.length - doors), me = xs[Math.floor(xs.length / 2)];
      const when = (u) => Math.round((4 + u * docking) * 10) / 10; // a moment of the manoeuvre, 0 to 1
      const T = docking + 120, others = xs.filter((x) => x !== me);
      // The doors either side stay clear where there are enough of them, so the arriving truck can be seen.
      const standing = [...others].sort((a, b) => Math.abs(b - me) - Math.abs(a - me)).slice(0, others.filter((_, i) => i % 3 !== 1).length).sort((a, b) => a - b);
      return {
        scenario: scenario('Truck and dock', 'A truck arrives, reverses onto a door and is loaded. Every figure is invented.', Math.ceil(T), [
          { type: 'source', id: 'ready', output: 'stage-belt', rate: 240, load: { ...pallet } },
          track('stage-belt', P(me + 8.4, 0.45, 10), [P(me + 5.4, 0.45, 10)], ['staging'], { speed: 0.4, style: 'roller', width: 1, spacing: 0.3 }),
          shuttleFleet({ vehicles: forklifts, from: [me + 3.9, 10], pickup: 'staging', place: [1.5, 0], door: me, out: 'door-live' }),
          arriving('door-live', me, { maneuverTime: docking }),
          ...standing.map((x, i) => parked(`door-${i + 1}`, x)),
        ], [{ name: 'Pallets loaded', count: 'door-live.loads' }, { name: 'Forklifts busy', utilisation: 'trucks' }]),
        cinema: {
          trucks: true, loaders: ['door-live'], building: hall({ openings: doorsOn(xs, xs.filter((x) => Math.abs(x - me) < 6)), sign: { at: -27 } }), yard: YARD, sky: morning(T), look: { preset: 'golden' }, models: MODELS,
          interior: inside(xs, xs.filter((x) => Math.abs(x - me + 3) > 8 && x < me)), xray: [[docking + 6, 0], [docking + 14, 1]], fadeWalls: { min: 0, margin: 1, amount: [[docking + 6, 0], [docking + 14, 1]] },
          people: [{ action: 'push', path: [[me - 4, 12.95], [-35, 12.95]], start: -9 }, { action: 'walk', path: [[-34, -3.7], [12, -3.7]], start: -20 }, { action: 'stand', path: [[me - 3.4, 11.4]], facing: -60 }],
        },
        tour: [
          { id: 'yard', d: 5, sim: [3, 9], title: 'The yard', camera: { kind: 'keys', fov: 38, keys: [{ at: 0, position: [-62, 13, 72], target: [-15, 2, 22] }, { at: 5, position: [-54, 8, 76], target: [-12, 2, 26] }] } },
          { id: 'arrive', d: 5, sim: [when(0.14), when(0.23)], title: 'A truck arrives', camera: { kind: 'keys', fov: 40, keys: [{ at: 0, position: [-29, 5.2, 79], target: 'truck:door-live' }, { at: 5, position: [-26, 5.8, 79], target: 'truck:door-live' }] } },
          { id: 'reverse', d: 7, sim: [when(0.64), when(1)], title: 'Onto the door', camera: { kind: 'keys', fov: 42, keys: [{ at: 0, position: [me + 15.5, 0.5, 49], target: 'truck:door-live' }, { at: 7, position: [me + 8.6, 2.4, 44], target: [me, 1.6, 29] }] } },
          { id: 'load', d: 6, sim: [docking + 14, docking + 56], title: 'Loaded', camera: { kind: 'keys', fov: 38, keys: [{ at: 0, position: [me + 10.5, 4.4, 41], target: [me, 0.7, 28] }, { at: 6, position: [me + 8.5, 3.4, 42], target: [me, 0.7, 28.5] }] } },
        ],
      };
    },
  },

  'distribution-centre': {
    title: 'Distribution centre',
    summary: 'The whole building: picking along a belt, palletizing, stretch wrapping, and a truck loaded at the dock. The roof lifts off to show it.',
    ask: ['our warehouse', 'a distribution centre', 'how the building works', 'an overview of the operation'],
    controls: [whatIf('rate', 'Cartons an hour', 1500, 300, 2400, 100), whatIf('pick', 'Seconds a pick', 8, 4, 20, 1, 's'), whatIf('stations', 'Pick stations', 4, 2, 4, 1), whatIf('trucks', 'Automated trucks', 2, 1, 4, 1)],
    build({ rate, pick, stations, trucks }) {
      const xs = [-27, -20, -13, -6].slice(4 - stations), T = 420;
      return {
        scenario: scenario('Distribution centre', 'Cartons are picked along a belt, palletized, wrapped and loaded. Every figure is invented.', T, [
          ...pickLine({ xs, rate, pick }), ...palletLine({}),
          shuttleFleet({ kind: 'agv', vehicles: trucks, from: [10.6, 11], pickup: 'staging', door: 1.5, out: 'door-live' }),
          arriving('door-live', 1.5, { firstAt: 4, maneuverTime: 62, capacity: 8 }), parked('door-1', -9.5), parked('door-2', -20.5), parked('door-3', 12.5),
        ], [{ name: 'Cartons palletized / h', rate: 'palletizer.cases' }, { name: 'Pallets built', count: 'palletizer.pallets' }, { name: 'Wrapper busy', utilisation: 'wrapper' }, { name: 'Trucks busy', utilisation: 'trucks' }, { name: 'Pallets in the trailer', count: 'door-live.loads' }]),
        cinema: {
          trucks: true, loaders: ['door-live'], wrappers: ['wrapper'], building: hall({ openings: doorsOn(DOORS.slice(1), [-20.5, -9.5, 1.5, 7, 12.5]) }), yard: YARD, sky: morning(T), look: { preset: 'golden' }, models: MODELS,
          interior: inside(DOORS.slice(1), [-20.5, -15, -9.5]), cutaway: { open: [[70, 0], [100, 1]], lift: 30, stagger: 0, fade: 0, ease: 'smooth' }, fadeWalls: { min: 0, margin: 1, amount: [[100, 0], [108, 1]] }, xray: [[180, 0], [196, 1]],
          people: [{ action: 'push', path: [[-35, 12.95], [-4, 12.95]], start: -10 }, { action: 'carry', path: [[12, -3.7], [-30, -3.7]], start: -25 }, { action: 'walk', path: [[-35.6, 19], [-35.6, 13], [-35.6, -3.4], [-8, -3.4]], start: -60 }, { action: 'stand', path: [[-0.6, 8.4]], facing: -50 }, { action: 'lift', path: [[-31.4, 8]], facing: 180 }],
        },
        dress: { vehicles: [{ model: 'forklift', path: [[-34, -5.8], [12, -5.8]], speed: 2.2 }] },
        tour: [
          { id: 'outside', d: 5, sim: [10, 50], title: 'The building', camera: { kind: 'keys', fov: 38, keys: [{ at: 0, position: [-58, 14, 70], target: [-10, 2, 16] }, { at: 5, position: [-50, 18, 66], target: [-9, 2, 14] }] } },
          { id: 'open', d: 6, sim: [66, 112], title: 'Opened up', camera: { kind: 'keys', fov: 38, keys: [{ at: 0, position: [-50, 18, 66], target: [-9, 2, 14] }, { at: 5, position: [-43, 36, 47], target: [-9, 0, 2] }, { at: 6, position: [-42, 36.5, 46], target: [-9, 0, 2] }] } },
          { id: 'floor', d: 5, sim: [118, 128], title: 'The floor', camera: { kind: 'keys', fov: 46, keys: [{ at: 0, position: [-35.2, 3, -0.8], target: [-13, 1, 4.6] }, { at: 5, position: [-31.5, 3.6, -0.4], target: [-11, 0.8, 4.6] }] } },
          { id: 'pick', d: 5, sim: [138, 146], title: 'Picking', camera: { kind: 'keys', fov: 36, keys: [{ at: 0, position: [-8.2, 1.75, 9.4], target: [-12.2, 1.1, 6.1] }, { at: 5, position: [-9, 1.6, 9.5], target: [-12.2, 1.1, 6.1] }] } },
          { id: 'pallet', d: 5, sim: [150, 166], title: 'Palletized', camera: { kind: 'keys', fov: 40, keys: [{ at: 0, position: [5.8, 1.6, 14.6], target: [2.6, 1, 10.8] }, { at: 5, position: [4.4, 1.3, 15], target: [2.6, 1, 10.8] }] } },
          { id: 'load', d: 6, sim: [204, 224], title: 'Into the trailer', camera: { kind: 'keys', fov: 38, keys: [{ at: 0, position: [12, 4.2, 41], target: [1.7, 0.7, 28] }, { at: 6, position: [10, 3.2, 42], target: [1.7, 0.7, 28.5] }] } },
        ],
      };
    },
  },

  'picking-station': {
    title: 'Goods-to-person picking',
    summary: 'An automated storage aisle sends totes to people at pick stations; shuttles and lifts work behind them.',
    ask: ['a picking station', 'our pickers', 'goods to person', 'shuttles and lifts', 'picking equipment', 'automated storage'],
    controls: [whatIf('rate', 'Lines an hour', 1080, 240, 1800, 60), whatIf('pick', 'Seconds a pick', 7, 4, 16, 1, 's'), whatIf('levels', 'Storage levels', 9, 5, 12, 1)],
    build({ rate, pick, levels }) {
      const T = 300, Y = 0.8, run = (id, start, heading, segments, exits) => ({ type: 'track', id, speed: 1.2, path: { start, heading, segments }, exits });
      // One loop: out of the aisle, past three stations on spurs, and home. A station's spur and exit are quarter turns.
      const stations = [0, 1, 2].flatMap((i) => {
        const z = 3.5 + 3 * i, n = i + 1;
        return [
          run(`spur-${n}`, P(-5, Y, z - 1), 90, [{ arc: [1, 90] }], [`pick-${n}`]),
          { type: 'station', id: `pick-${n}`, position: P(-6.5, Y, z), yaw: 0, operatorAt: [0, 0.95], processTime: { uniform: [pick * 0.75, pick * 1.25] }, output: `exit-${n}` },
          run(`exit-${n}`, P(-7, Y, z), 180, [{ arc: [1, 90] }], [['home', 'back-2', 'back-1'][i]]),
        ];
      });
      return {
        scenario: {
          ...scenario('Goods-to-person picking', 'An automated aisle brings totes to people who pick. Every figure is invented.', T, [
            { type: 'aisle', id: 'storage', position: P(0, 0, 0), levels, bays: 30, lifts: 2, lift: { speed: 4, accel: 4, handlingTime: 0.8 }, output: 'out', fill: { share: 0.85, skus: 300, load: { kind: 'tote', length: 0.6, width: 0.4, height: 0.32 } } },
            run('out', P(-2.6, Y, 0.4), 180, [{ straight: 1.4 }, { arc: [1, -90] }, { straight: 1.1 }], ['spur-1', 'main-2']),
            run('main-2', P(-5, Y, 2.5), 90, [{ straight: 3 }], ['spur-2', 'main-3']),
            run('main-3', P(-5, Y, 5.5), 90, [{ straight: 3 }], ['spur-3', 'tail']),
            run('tail', P(-5, Y, 8.5), 90, [{ straight: 1.5 }, { arc: [1.5, 180] }], ['back-0']),
            run('back-0', P(-8, Y, 10), 270, [{ straight: 1.5 }], ['back-1']),
            run('back-1', P(-8, Y, 8.5), 270, [{ straight: 3 }], ['back-2']),
            run('back-2', P(-8, Y, 5.5), 270, [{ straight: 3 }], ['home']),
            run('home', P(-8, Y, 2.5), 270, [{ straight: 1.9 }, { arc: [1, 90] }, { straight: 4.4 }], ['storage']),
            ...stations,
          ], [{ name: 'Lines picked / h', rate: 'release.lines' }, { name: 'Orders completed', count: 'orders.completed' }, { name: 'Pickers busy', utilisation: 'pick-1' }]),
          demand: [{ type: 'orders', rate: rate * 0.65, lines: { choice: [[1, 5], [2, 3], [3, 2]] }, skus: { count: 300, zipf: 0.8 }, release: { from: ['storage'], to: ['pick-1', 'pick-2', 'pick-3'], wip: 4 } }],
        },
        cinema: {
          building: hall({ x0: -24, x1: 26, z0: -20, z1: 20, height: 12, sign: false, office: false }), sky: morning(T), look: { preset: 'golden' }, models: { person: SAMPLES.person, 'load:tote': SAMPLES['load:tote'] }, fadeWalls: { min: 0, margin: 1 },
          interior: { racks: [{ x0: -21, x1: 23, z0: -19, z1: -6.2, along: 'z', levels: 4 }, { x0: -3, x1: 23, z0: 13.6, z1: 19, along: 'x', levels: 4 }], zones: [{ kind: 'walkway', x0: -22.5, x1: 24, z0: 11.4, z1: 12.7 }, { kind: 'walkway', x0: -12.9, x1: -11.6, z0: -4, z1: 11.4 }, { kind: 'staging', x0: -20, x1: -15, z0: 1, z1: 8 }], stock: [[-19, 2.2], [-19, 3.6], [-17.4, 2.2], [-17.4, 5], [-19, 6.4], [-17.4, 6.4]].map(([x, z]) => ({ x, z })), columns: [12.5, 13.33], clear: [[-11.5, 6.66]], seed: 4 },
          people: [{ action: 'push', path: [[20, 12.05], [-20, 12.05]], start: -28, speed: 1 }, { action: 'walk', path: [[-12.25, 7.4], [-12.25, -3.4]], start: -4 }, { action: 'stand', path: [[-9.9, 1.4]], facing: -35 }],
        },
        tour: [
          { id: 'aisle', d: 5, sim: [116, 134], title: 'Storage', camera: { kind: 'keys', fov: 46, keys: [{ at: 0, position: [-14.8, 4.8, 11], target: [-1, 2, 1] }, { at: 5, position: [-13.2, 3.6, 10.8], target: [-3, 1.6, 2.4] }] } },
          { id: 'stations', d: 6, sim: [137, 152], title: 'To a person', camera: { kind: 'keys', fov: 44, keys: [{ at: 0, position: [-12.8, 3.3, 10.6], target: [-5, 1, 4] }, { at: 6, position: [-10.6, 2.6, 10.8], target: [-5.6, 1, 5.4] }] } },
          { id: 'pick', d: 6, sim: [160, 168], title: 'Picked', camera: { kind: 'keys', fov: 38, keys: [{ at: 0, position: [-8.8, 1.75, 9.4], target: [-6.6, 1.1, 6.5] }, { at: 6, position: [-9.4, 1.6, 8.7], target: [-6.6, 1.1, 6.6] }] } },
          { id: 'shuttles', d: 5, sim: [172, 190], title: 'Fast behind', camera: { kind: 'keys', fov: 46, keys: [{ at: 0, position: [-3.8, 3.4, -4.6], target: [10, 1.8, 0] }, { at: 5, position: [-4, 1.6, -4.4], target: [10, 2.4, 0] }] } },
        ],
      };
    },
  },

  'pallet-flow': {
    title: 'Pallet flow to the trailer',
    summary: 'Cartons become pallets: built layer by layer, stretch wrapped, carried by forklift and loaded into a trailer you can see into.',
    ask: ['palletizing', 'wrapping pallets', 'end of line', 'loading a trailer', 'forklifts'],
    controls: [whatIf('rate', 'Cartons an hour', 2400, 900, 3000, 100), whatIf('wrap', 'Wrapping time', 16, 8, 40, 2, 's'), whatIf('layers', 'Layers a pallet', 3, 2, 5, 1), whatIf('forklifts', 'Forklifts', 2, 1, 3, 1)],
    build({ rate, wrap, layers, forklifts }) {
      const T = 360;
      return {
        scenario: scenario('Pallet flow', 'Cartons are palletized, wrapped and loaded by forklift. Every figure is invented.', T, [
          { type: 'source', id: 'line', output: 'infeed', rate, load: { ...carton } },
          track('infeed', P(-16, 0.8, 5.5), [P(-6, 0.8, 5.5), P(-6, 0.8, 11), P(1.2, 0.8, 11)], ['palletizer'], { speed: 0.9 }),
          ...palletLine({ wrap, layers, cycle: 1.6 }),
          shuttleFleet({ vehicles: forklifts, from: [10.6, 11], pickup: 'staging', door: 1.5, out: 'door-live' }),
          parked('door-live', 1.5, { capacity: 10, handlingTime: 8 }), parked('door-1', -9.5), parked('door-2', 12.5),
        ], [{ name: 'Pallets built', count: 'palletizer.pallets' }, { name: 'Wrapper busy', utilisation: 'wrapper' }, { name: 'Forklifts busy', utilisation: 'trucks' }, { name: 'Pallets in the trailer', count: 'door-live.loads' }]),
        cinema: {
          trucks: true, loaders: ['door-live'], wrappers: ['wrapper'], building: hall({ openings: doorsOn(DOORS.slice(3), [-9.5, 1.5, 7, 12.5]) }), yard: YARD, sky: morning(T), look: { preset: 'golden' }, models: MODELS,
          interior: inside(DOORS.slice(3), [-9.5]), fadeWalls: { min: 0, margin: 1 }, xray: 1,
          people: [{ action: 'walk', path: [[-34, 12.95], [-3, 12.95]], start: -14 }, { action: 'push', path: [[12, -3.7], [-30, -3.7]], start: -22 }, { action: 'stand', path: [[-0.4, 8.6]], facing: -55 }],
        },
        tour: [
          { id: 'build', d: 5, sim: [70, 86], title: 'Built', camera: { kind: 'keys', fov: 40, keys: [{ at: 0, position: [5.8, 1.6, 14.6], target: [2.6, 0.9, 10.8] }, { at: 5, position: [4.4, 1.3, 15], target: [2.6, 0.9, 10.8] }] } },
          { id: 'wrap', d: 5, sim: [90, 106], title: 'Wrapped', camera: { kind: 'keys', fov: 40, keys: [{ at: 0, position: [9.8, 1.6, 14], target: [6.2, 0.9, 11] }, { at: 5, position: [9, 1.9, 14.8], target: [6.3, 0.9, 11] }] } },
          { id: 'load', d: 5, sim: [148, 157], title: 'Carried', camera: { kind: 'keys', fov: 46, keys: [{ at: 0, position: [6.8, 1.4, 12.8], target: 'loader:door-live' }, { at: 5, position: [6.2, 1.3, 13.2], target: 'loader:door-live' }] } },
          { id: 'trailer', d: 6, sim: [158.5, 169], title: 'Into the trailer', camera: { kind: 'keys', fov: 52, keys: [{ at: 0, position: [1.5, 2, 35], target: 'loader:door-live' }, { at: 6, position: [1.3, 2.3, 35.1], target: 'loader:door-live' }] } },
        ],
      };
    },
  },
};

export const starterIds = Object.keys(STARTERS);

/** A starter with its settings filled in and checked: { id, params, controls, scenario, cinema, dress, tour }. */
export function buildStarter(id, params = {}) {
  const s = STARTERS[id];
  if (!s) throw new Error(`no starter simulation "${id}": choose one of ${starterIds.join(', ')}`);
  const controls = s.controls.map((c) => {
    const v = params[c.key] ?? c.value;
    if (!(typeof v === 'number' && v >= c.min && v <= c.max)) throw new Error(`${id}: ${c.key} (${c.label}) is a number from ${c.min} to ${c.max}, got ${JSON.stringify(params[c.key])}`);
    return { ...c, value: v };
  });
  for (const k of Object.keys(params)) if (!s.controls.some((c) => c.key === k)) throw new Error(`${id}: no setting "${k}" (it has ${s.controls.map((c) => c.key).join(', ')})`);
  const filled = Object.fromEntries(controls.map((c) => [c.key, c.value])), made = s.build(filled);
  return { id, params: filled, controls, dress: {}, ...structuredClone(made), cinema: { cinema: 1, captions: false, ...structuredClone(made.cinema) } };
}
