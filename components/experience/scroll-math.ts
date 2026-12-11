export type Triple = [number, number, number];

export function clampWorldProgress(value: number) {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
}

export function worldTransition(from: number, to: number, progress: number) {
  const t = clampWorldProgress((progress - from) / (to - from));
  return t * t * (3 - 2 * t);
}

// Positions are in metres in one continuous studio. After crossing the portals,
// the camera swings clear of the rack and looks down on the assembled edition.
const shots = [
  { at: 0, pos: [0, .34, 11.15], look: [.55, .02, -5], roll: -.045, fov: 40 },
  { at: .19, pos: [.18, .45, 6.8], look: [.38, -.10, -8], roll: .025, fov: 44 },
  { at: .35, pos: [.80, -.02, -.4], look: [1.50, .15, -16], roll: -.19, fov: 52 },
  { at: .48, pos: [1.16, .17, -8.8], look: [1.5, .15, -23], roll: -.11, fov: 56 },
  { at: .62, pos: [3.15, 1.65, -16.8], look: [.67, -.32, -26.6], roll: .105, fov: 47 },
  { at: .77, pos: [6.8, 2.85, -22.0], look: [.75, -.54, -29], roll: -.025, fov: 44 },
  { at: 1, pos: [7.65, 5.85, -21.30], look: [1.50, -.48, -31.3], roll: 0, fov: 39 },
];

export function sampleWorldCamera(progress: number, aspect = 1.6) {
  const p = clampWorldProgress(progress);
  let segment = 0;
  while (segment < shots.length - 2 && shots[segment + 1].at < p) segment++;
  const a = shots[Math.max(0, segment - 1)], b = shots[segment];
  const c = shots[segment + 1], d = shots[Math.min(segment + 2, shots.length - 1)];
  const duration = c.at - b.at, t = (p - b.at) / duration;
  // Non-uniform Hermite interpolation keeps velocity continuous at chapter cuts.
  const interpolate = (w: number, x: number, y: number, z: number) => {
    const left = (y - w) * duration / (c.at - a.at), right = (z - x) * duration / (d.at - b.at);
    return (2*t*t*t-3*t*t+1)*x + (t*t*t-2*t*t+t)*left + (-2*t*t*t+3*t*t)*y + (t*t*t-t*t)*right;
  };
  const vector = (key: 'pos' | 'look'): Triple => [0, 1, 2].map(n => interpolate(a[key][n], b[key][n], c[key][n], d[key][n])) as Triple;
  const position = vector('pos'), target = vector('look');
  const narrow = 1 - worldTransition(.60, 1.35, aspect);
  // On a portrait screen keep the installation below the chapter headline.
  const opening = 1 - worldTransition(.13, .32, p), ending = worldTransition(.64, .90, p);
  position[2] += narrow * (6.70 * opening + 4.85 * ending);
  position[1] += narrow * ending * 2.10;
  position[0] += narrow * ending * 2.35;
  target[0] += narrow * (3.15 * opening + 1.62 * ending);
  target[1] += narrow * (3.30 * opening + 3.50 * ending);
  target[2] -= narrow * ending * .76;
  return {
    position, target,
    roll: interpolate(a.roll, b.roll, c.roll, d.roll),
    fov: interpolate(a.fov, b.fov, c.fov, d.fov) + 10 * narrow,
    paper: worldTransition(.80, .92, p),
  };
}
