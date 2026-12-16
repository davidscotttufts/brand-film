// The engine's sample models, and how each lies in its file. They are read from
// the pinned commit (engine.mjs); their credits are in the files.
/** The engine's sample people: two builds and their skins. */
export const PEOPLE = ['human-male.glb', 'human-female.glb', ...['african', 'asian', 'european', 'medium'].flatMap((s) => [`skin-female-${s}.webp`, `skin-male-${s}.webp`])];
/** How each sample model lies in its file, by the part it stands for. */
export const SAMPLES = {
  tractor: { src: 'sample:semi-truck', node: 'tractor', rotateY: 180, hitch: 12.5, steer: ['front_left_tire', 'front_right_tire'], wheels: ['rear_wheel_set_1_L', 'rear_wheel_set_1_R', 'rear_wheel_set_2_L', 'rear_wheel_set_2_R'] },
  forklift: { src: 'sample:forklift', reach: 1.05, forks: 0.465 },
  person: { src: 'sample:people/' },
  pallet: { src: 'sample:pallet-load' },
  case: { src: 'sample:case' },
  'load:tote': { src: 'sample:eurobox', tint: true },
};
