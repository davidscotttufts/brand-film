// Starter simulations: each is a function from a few plain settings to a
// complete scene: the layout (an openflow3d scenario), its building, yard and
// sky (an openflow3d cinema script), the dressing around it (racking, people,
// the brand's sign; runtime/dress.js), the what-if controls the live player
// offers, and a camera tour that plays if a film gives no shots of its own.
//
//   npm run sim -- starters                     what there is, in words
//   npm run sim -- new truck-dock --id arrival  adds one to sims.json
//
// Every distance, speed and time here is generic: none is measured from a real
// site. Metres and seconds; +X along the dock wall, +Z out to the yard, +Y up.
const P = (x, y, z) => [x, y, z];
const track = (id, from, to, exits, o = {}) => ({ type: 'track', id, path: { start: from, segments: to.map((p) => ({ to: p })) }, speed: 0.8, style: 'belt', exits, ...o });
const DT = 1 / 60; // two steps a film frame at real time, so slow shots move evenly

/** The common hall: a dock wall at z = 22, the floor behind it, racking at the back. */
const HALL = { x0: -38, x1: 18, z0: -22, z1: 22, height: 11.5 };
const doorsOn = (xs) => xs.map((x) => ({ wall: 'z1', at: x, width: 3.2, height: 4.2 }));
const morning = (from = 8.2, to = 9.4, T = 300) => ({ hour: [[0, from], [T, to]], latitude: 46, day: 150, north: 318, seed: 7, weather: { cloud: 0.22, fog: 0.06 } });
const backRacks = [-18.5, -13.2, -7.9].map((z) => ({ x: -35, z, length: 48, levels: 4, depth: 2 }));
const hall = (over = {}) => ({ ...HALL, storeys: 1, yardColor: 0x8b8a87, ...over });

/** A dock with a truck that arrives on camera, or one that has been standing there since before the scene. */
const arriving = (id, x, o = {}) => ({ type: 'dock', id, position: P(x, 0, HALL.z1), yaw: -90, mode: 'outbound', interval: 100000, firstAt: 4, capacity: 6, maneuverTime: 62, handlingTime: 8, ...o });
const parked = (id, x, o = {}) => arriving(id, x, { firstAt: 0, maneuverTime: 0.5, capacity: 60, ...o });

/** Pallets carried from a pickup to a dock door by trucks on lanes one way round. */
const shuttleFleet = ({ id = 'trucks', kind = 'forklift', vehicles = 2, from, pickup, capacity = 2, place = [-1.5, 0], door, out }) => {
  const z1 = 15.2, z2 = 19.6, a = P(from[0], 0, from[1]);
  return {
    type: 'fleet', id, kind, vehicles, speed: kind === 'forklift' ? 1.8 : 1.4, handlingTime: 5,
    waypoints: { a, b: P(from[0], 0, z1), c: P(door, 0, z1), d: P(door, 0, z2), e: P(door - 6, 0, z1), f: P(door - 6, 0, z2 - 1) },
    lanes: [['a', 'b'], ['b', 'c'], ['c', 'd'], ['c', 'e'], ['e', 'f']],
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
const DOORS = [-26, -20.5, -15, -9.5, -4, 1.5, 7, 12.5];
const scenario = (name, description, duration, nodes, kpis) => ({ version: 1, name, description, seed: 7, dt: DT, duration, nodes, kpis });

export const STARTERS = {
  'truck-dock': {
    title: 'Truck and dock',
    summary: 'A truck comes into the yard, swings past its door and reverses on; forklifts load it. Other doors stand busy.',
    ask: ['a truck arriving', 'a truck backing onto a dock', 'our yard', 'dock doors', 'loading a trailer'],
    controls: [whatIf('doors', 'Dock doors', 6, 3, 8, 1), whatIf('docking', 'Docking time', 62, 40, 120, 2, 's'), whatIf('forklifts', 'Forklifts', 2, 1, 3, 1)],
    build({ doors, docking, forklifts }) {
      const xs = DOORS.slice(DOORS.length - doors), me = xs[Math.floor(xs.length / 2)];
      const T = docking + 120;
      return {
        scenario: scenario('Truck and dock', 'A truck arrives, reverses onto a door and is loaded. Every figure is invented.', Math.ceil(T), [
          { type: 'source', id: 'ready', output: 'stage-belt', rate: 240, load: { ...pallet } },
          track('stage-belt', P(me + 8.4, 0.45, 10), [P(me + 5.4, 0.45, 10)], ['staging'], { speed: 0.4, style: 'roller', width: 1, spacing: 0.3 }),
          shuttleFleet({ vehicles: forklifts, from: [me + 3.9, 10], pickup: 'staging', place: [1.5, 0], door: me, out: 'door-live' }),
          arriving('door-live', me, { maneuverTime: docking }),
          ...xs.filter((x) => x !== me).filter((_, i) => i % 3 !== 1).map((x, i) => parked(`door-${i + 1}`, x)),
        ], [{ name: 'Pallets loaded', count: 'door-live.loads' }, { name: 'Forklifts busy', utilisation: 'trucks' }]),
        cinema: { trucks: true, building: hall({ openings: doorsOn(xs) }), sky: morning(7.6, 8.4, T), fadeWalls: { min: 0.08, margin: 2, amount: [[docking + 2, 0], [docking + 10, 1]] } },
        dress: { seeThrough: { 'door-live': [[docking + 4, 0], [docking + 12, 1]] }, sign: { at: -10, y: 8.2, width: 13 }, doors: xs, racks: backRacks, yard: true, people: [{ path: [[me - 7, 12], [me - 16, 12], [me - 16, 17]], action: 'push' }, { path: [[me - 3.2, 17], [me - 3.2, 12]], action: 'walk' }] },
        tour: [
          { id: 'yard', d: 5, sim: [2, 24], title: 'The yard', camera: { kind: 'orbit', around: [me - 4, 2, 27], radius: 58, height: 17, from: 46, to: 62, fov: 32 } },
          { id: 'arrive', d: 5, sim: [24, 44], title: 'A truck arrives', camera: { kind: 'follow', target: 'truck:door-live', back: -17, up: 2.6, side: 7, ahead: 4, smooth: 1.2, fov: 34, transition: { blend: 1.4, ease: 'in-out', arc: 1 } }, tall: { back: -24, side: 5 } },
          { id: 'reverse', d: 6, sim: [44, docking + 5], title: 'Onto the door', camera: { kind: 'crane', target: [me, 1.6, 27], distance: 25, azimuth: 34, fromHeight: 1.6, toHeight: 9, fov: 36, transition: { blend: 1.6, ease: 'in-out' } } },
          { id: 'load', d: 6, sim: [docking + 5, docking + 62], title: 'Loaded', camera: { kind: 'orbit', around: [me + 1, 0.5, 18.5], radius: 21, height: 11, from: 72, to: 46, fov: 38, transition: { blend: 1.8, ease: 'in-out', arc: 2 } } },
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
        cinema: { trucks: true, wrappers: ['wrapper'], building: hall({ openings: doorsOn(DOORS.slice(1)) }), sky: morning(8, 9.6, T), cutaway: { open: [[70, 0], [100, 1]], lift: 16, stagger: 0.2, fade: 0 }, fadeWalls: { min: 0.06, margin: 3, amount: [[70, 0], [92, 1]] } },
        dress: { seeThrough: { 'door-live': [[180, 0], [196, 1]] }, sign: { at: -12, y: 8.2, width: 14 }, doors: DOORS.slice(1), racks: backRacks, yard: true, people: [{ path: [[-33, 14.5], [-12, 14.5], [-12, 18]], action: 'push' }, { path: [[-16, 17.8], [-30, 17.8]], action: 'carry' }, { path: [[-34, -1.6], [8, -1.6]], action: 'walk' }], vehicles: [{ model: 'forklift', path: [[-34, -5.2], [12, -5.2]], speed: 2.2 }] },
        tour: [
          { id: 'outside', d: 5, sim: [10, 50], title: 'The building', camera: { kind: 'orbit', around: [-8, 2, 20], radius: 74, height: 22, from: 52, to: 66, fov: 32 } },
          { id: 'open', d: 6, sim: [66, 120], title: 'Opened up', camera: { kind: 'orbit', around: [-9, 0, 3], radius: 52, height: 40, from: 66, to: 44, fov: 36, transition: { blend: 2, ease: 'in-out' } } },
          { id: 'pick', d: 6, sim: [120, 150], title: 'Picking', camera: { kind: 'keys', fov: 38, transition: { blend: 2.2, ease: 'in-out' }, keys: [{ at: 0, position: [-24, 3.4, 11.4], target: [-18, 1, 5.5] }, { at: 6, position: [-12.5, 2.7, 10.2], target: [-6, 1.1, 5.6] }] } },
          { id: 'pallet', d: 5, sim: [150, 196], title: 'Palletized and wrapped', camera: { kind: 'orbit', around: [4.4, 1, 11], radius: 10, height: 3.6, from: 118, to: 62, fov: 38, transition: { blend: 2, ease: 'in-out' } } },
          { id: 'load', d: 6, sim: [196, 270], title: 'Into the trailer', camera: { kind: 'orbit', around: [2.5, 0.5, 18.5], radius: 21, height: 11, from: 74, to: 50, fov: 38, transition: { blend: 2, ease: 'in-out', arc: 2 } } },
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
          { type: 'station', id: `pick-${n}`, position: P(-6.5, Y, z), yaw: 90, processTime: { uniform: [pick * 0.75, pick * 1.25] }, output: `exit-${n}` },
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
        cinema: { building: hall({ x0: -24, x1: 26, z0: -20, z1: 20, height: 12 }), sky: morning(9, 10, T), cutaway: { open: 1, lift: 16, stagger: 0, fade: 0 }, fadeWalls: { min: 0.06, margin: 3 } },
        dress: { racks: [-16, -10.5].map((z) => ({ x: -20, z, length: 42, levels: 4, depth: 2 })), people: [{ path: [[-12, 14], [10, 14]], action: 'push' }, { path: [[-13, 2], [-13, 11]], action: 'walk' }] },
        tour: [
          { id: 'aisle', d: 5, sim: [116, 138], title: 'Storage', camera: { kind: 'keys', fov: 40, keys: [{ at: 0, position: [-13, 6.8, 13.5], target: [2, 3, 0] }, { at: 5, position: [-12, 4.4, 10.5], target: [-1, 2.4, 1] }] } },
          { id: 'stations', d: 6, sim: [138, 160], title: 'To a person', camera: { kind: 'orbit', around: [-6.4, 1.2, 6.5], radius: 8.5, height: 3.4, from: 168, to: 118, fov: 38, transition: { blend: 2, ease: 'in-out' } } },
          { id: 'pick', d: 6, sim: [160, 172], title: 'Picked', camera: { kind: 'orbit', around: [-6.8, 1.2, 6.5], radius: 4.4, height: 1.5, from: 150, to: 112, fov: 36, transition: { blend: 1.8, ease: 'in-out' } } },
          { id: 'shuttles', d: 5, sim: [172, 190], title: 'Fast behind', camera: { kind: 'dolly', from: [-5, 3.4, -4.6], to: [10, 4.8, -5.2], target: [6, 3, 0], fov: 42 } },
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
        cinema: { trucks: true, wrappers: ['wrapper'], building: hall({ openings: doorsOn(DOORS.slice(3)) }), sky: morning(9, 10.4, T), cutaway: { open: 1, lift: 16, stagger: 0, fade: 0 }, fadeWalls: { min: 0.06, margin: 3 } },
        dress: { seeThrough: { 'door-live': 1 }, doors: DOORS.slice(3), racks: backRacks, yard: true, people: [{ path: [[-4, 14], [-18, 14]], action: 'walk' }, { path: [[-20, 8], [-10, 8]], action: 'push' }] },
        tour: [
          { id: 'build', d: 6, sim: [60, 90], title: 'Built', camera: { kind: 'orbit', around: [2.4, 1.2, 11], radius: 8.5, height: 2.6, from: 128, to: 84, fov: 38 } },
          { id: 'wrap', d: 5, sim: [90, 116], title: 'Wrapped', camera: { kind: 'orbit', around: [6.4, 1.1, 11], radius: 7.5, height: 2.4, from: 100, to: 62, fov: 38, transition: { blend: 1.8, ease: 'in-out' } } },
          { id: 'carry', d: 6, sim: [116, 142], title: 'Carried', camera: { kind: 'follow', target: 'vehicle:trucks/0', back: 7.5, up: 3.2, azimuth: 118, ahead: 0.6, smooth: 2, fov: 40, transition: { blend: 1.8, ease: 'in-out' } } },
          { id: 'load', d: 6, sim: [142, 240], title: 'Loaded', camera: { kind: 'orbit', around: [2.5, 0.5, 18.5], radius: 20, height: 10.5, from: 74, to: 48, fov: 38, transition: { blend: 2, ease: 'in-out', arc: 2 } } },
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
  return { id, params: filled, controls, ...made, cinema: { cinema: 1, captions: false, ...made.cinema } };
}
