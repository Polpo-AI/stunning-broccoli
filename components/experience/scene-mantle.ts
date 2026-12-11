import * as THREE from 'three';
import { MarchingCubes } from 'three/examples/jsm/objects/MarchingCubes.js';

export type ArmSection = { center: THREE.Vector3; normal: THREE.Vector3; radius: number };

// A single isosurface rounds the mantle into all eight shoulders. The separate
// moving meshes emerge only where the arms already have a round cross section.
export function mantleGeometry(stems: ArmSection[][], compact: boolean) {
  const resolution = compact ? 48 : 60;
  const extent = 1.78, midY = .24, step = 2 * extent / resolution;
  const marching = new MarchingCubes(resolution, new THREE.MeshBasicMaterial(), false, false, 22000);
  marching.isolation = 0;
  const profile = new THREE.CatmullRomCurve3([
    [0,-.66,-.02],[.31,-.57,-.03],[.52,-.37,-.04],[.61,-.09,-.06],
    [.70,.14,-.075],[.67,.38,-.06],[.72,.59,-.02],[.81,.88,.04],
    [.82,1.14,.11],[.71,1.40,.17],[.53,1.60,.20],[.29,1.73,.21],[0,1.77,.21],
  ].map(([radius, height, sweep]) => new THREE.Vector3(radius, height, sweep)));
  const outline = profile.getPoints(240);
  for (let y = 0; y < resolution; y++) {
    const wy = y * step - extent + midY;
    const next = outline.findIndex(point => point.y >= wy);
    const a = outline[Math.max(0, next === -1 ? outline.length - 2 : next - 1)];
    const b = outline[Math.max(1, next === -1 ? outline.length - 1 : next)];
    const blend = THREE.MathUtils.clamp((wy - a.y) / (b.y - a.y), 0, 1);
    const radius = THREE.MathUtils.lerp(a.x, b.x, blend);
    const sweep = THREE.MathUtils.lerp(a.z, b.z, blend);
    const t = THREE.MathUtils.clamp((wy + .66) / 2.43, 0, 1);
    // A distance lookup in the meridian plane preserves a rounded dome even
    // where its profile becomes horizontal at the top and bottom poles.
    const radialStep = .018;
    const distances = new Float32Array(200);
    for (let bin = 0; bin < distances.length; bin++) {
      const query = bin * radialStep;
      let best = Infinity;
      for (let n = 1; n < outline.length; n++) {
        const from = outline[n - 1], to = outline[n];
        const dx = to.x - from.x, dy = to.y - from.y;
        const along = THREE.MathUtils.clamp(((query - from.x) * dx + (wy - from.y) * dy) / (dx * dx + dy * dy), 0, 1);
        const ex = query - from.x - along * dx, ey = wy - from.y - along * dy;
        best = Math.min(best, ex * ex + ey * ey);
      }
      distances[bin] = Math.sqrt(best) * (query < radius ? -1 : 1);
    }
    for (let z = 0; z < resolution; z++) {
      for (let x = 0; x < resolution; x++) {
        const wx = x * step - extent - sweep, wz = (z * step - extent + .05 + .22 * t * t) / .92;
        const angle = Math.atan2(wz, wx);
        const lobe = Math.cos(3 * angle + t * 1.4) * .023 + Math.cos(2 * angle - .7) * .034;
        const radial = Math.hypot(wx, wz) / ((1 + lobe) * radialStep);
        const bin = Math.min(Math.floor(radial), distances.length - 2);
        const distance = THREE.MathUtils.lerp(distances[bin], distances[bin + 1], radial - bin);
        marching.field[x + resolution * (y + resolution * z)] = -distance;
      }
    }
  }
  const nearest = new Float32Array(marching.field.length);
  const cell = (value: number, offset = 0) => Math.floor((value + extent - offset) / step);
  for (const sections of stems) {
    nearest.fill(Infinity);
    for (let n = 1; n < sections.length; n++) {
      const a = sections[n - 1], b = sections[n];
      const start = a.center, end = b.center, axis = end.clone().sub(start);
      const squared = axis.lengthSq();
      const pad = Math.max(a.radius, b.radius) + .27;
      const lower = start.clone().min(end).addScalar(-pad), upper = start.clone().max(end).addScalar(pad);
      for (let z = Math.max(0, cell(lower.z)); z <= Math.min(resolution - 1, cell(upper.z)); z++) {
        for (let y = Math.max(0, cell(lower.y, midY)); y <= Math.min(resolution - 1, cell(upper.y, midY)); y++) {
          for (let x = Math.max(0, cell(lower.x)); x <= Math.min(resolution - 1, cell(upper.x)); x++) {
            const dx = x * step - extent - start.x, dy = y * step - extent + midY - start.y, dz = z * step - extent - start.z;
            const t = THREE.MathUtils.clamp((dx * axis.x + dy * axis.y + dz * axis.z) / squared, 0, 1);
            const vx = dx - axis.x * t, vy = dy - axis.y * t, vz = dz - axis.z * t;
            const projected = vx * b.normal.x + vy * b.normal.y + vz * b.normal.z;
            const radial = Math.sqrt(vx * vx + vy * vy + vz * vz + .32 * projected * projected);
            const distance = radial - THREE.MathUtils.lerp(a.radius, b.radius, t);
            const i = x + resolution * (y + resolution * z);
            nearest[i] = Math.min(nearest[i], distance);
          }
        }
      }
    }
    for (let i = 0; i < nearest.length; i++) {
      const overlap = Math.max(.22 - Math.abs(marching.field[i] + nearest[i]), 0);
      marching.field[i] = Math.max(marching.field[i], -nearest[i]) + overlap * overlap / .88;
    }
  }
  marching.update();
  const count = marching.count * 3;
  const position = new THREE.Float32BufferAttribute(marching.positionArray.slice(0, count), 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', position);
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(marching.normalArray.slice(0, count), 3));
  geometry.scale(extent, extent, extent);
  geometry.translate(0, midY, 0);
  marching.geometry.dispose();
  (marching.material as THREE.Material).dispose();
  return geometry;
}
