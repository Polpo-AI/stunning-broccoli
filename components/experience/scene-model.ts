import * as THREE from 'three';
import { mantleGeometry } from './scene-mantle';

type Coordinates = [number, number, number];
type Arm = { path: Coordinates[]; radius: number; underside: Coordinates };

// The three-quarter pose is sculpted in depth as well as in silhouette.
const arms: Arm[] = [
  { radius: .34, underside: [-.45, -.25, 1], path: [[-.12,-.27,.33],[-.38,-.64,.72],[-.63,-1.13,.97],[-1.03,-1.53,1.08],[-1.51,-1.63,.98],[-1.76,-1.41,.84],[-1.67,-1.20,.78],[-1.48,-1.21,.84],[-1.44,-1.36,.90]] },
  { radius: .33, underside: [.94, -.25, .65], path: [[.21,-.26,.34],[.42,-.75,.71],[.36,-1.22,1.10],[.49,-1.69,1.19],[.84,-1.99,1.00],[1.16,-1.98,.73],[1.30,-1.77,.62],[1.19,-1.62,.65],[1.06,-1.67,.75]] },
  { radius: .30, underside: [-.12, .89, .78], path: [[.38,-.22,.12],[.78,-.60,.40],[1.16,-.90,.57],[1.64,-.97,.53],[1.94,-.77,.34],[2.12,-.37,.19],[2.34,-.25,.17],[2.46,-.39,.17],[2.34,-.49,.22]] },
  { radius: .25, underside: [-.82, -.28, .62], path: [[.38,-.21,-.19],[.86,-.42,-.39],[1.32,-.22,-.51],[1.53,.22,-.40],[1.74,.65,-.27],[2.04,.80,-.20],[2.26,.65,-.12],[2.23,.41,-.09],[2.05,.34,-.13],[1.97,.46,-.18]] },
  { radius: .27, underside: [.4, -.72, .46], path: [[.15,-.20,-.35],[.62,-.69,-.70],[1.08,-1.06,-.73],[1.32,-1.45,-.58],[1.63,-1.65,-.43],[1.94,-1.63,-.43],[2.09,-1.44,-.48],[2.04,-1.31,-.50]] },
  { radius: .28, underside: [-.81, .10, .45], path: [[-.17,-.20,-.32],[-.35,-.67,-.77],[-.38,-1.16,-.83],[-.21,-1.61,-.77],[-.31,-1.97,-.59],[-.63,-2.14,-.47],[-.84,-2.01,-.40],[-.81,-1.83,-.35]] },
  { radius: .27, underside: [.15, .95, .53], path: [[-.40,-.20,-.14],[-.87,-.52,-.41],[-1.34,-.65,-.51],[-1.77,-.51,-.47],[-1.96,-.17,-.40],[-1.89,.14,-.32],[-1.65,.27,-.23],[-1.48,.13,-.17],[-1.55,-.03,-.20],[-1.67,-.03,-.24]] },
  { radius: .31, underside: [-.22, -.82, .78], path: [[-.39,-.25,.13],[-.78,-.70,.30],[-1.10,-.97,.41],[-1.61,-1.03,.39],[-2.00,-.84,.32],[-2.31,-.81,.22],[-2.51,-1.02,.16],[-2.46,-1.29,.17],[-2.27,-1.35,.20],[-2.18,-1.21,.22]] },
];

const tau = Math.PI * 2;
const velvet = new THREE.Color('#522a89');
const lilac = new THREE.Color('#a17fc7');
const undersideColor = new THREE.Color('#a588c1');
const cupBase = new THREE.Color('#81619a');
const cupLip = new THREE.Color('#c1a6cf');
const cupWell = new THREE.Color('#462c68');
const boneCount = 6;

function material(options: THREE.MeshPhysicalMaterialParameters) {
  return new THREE.MeshPhysicalMaterial(options);
}

function makeMantle(skin: THREE.MeshPhysicalMaterial, compact: boolean) {
  const stems = arms.map(arm => {
    const curve = new THREE.CatmullRomCurve3(arm.path.map(p => new THREE.Vector3(...p)));
    const underside = new THREE.Vector3(...arm.underside).normalize();
    return Array.from({ length: 10 }, (_, n) => {
      const t = .30 * n / 9;
      const frame = armFrame(curve, underside, t);
      const joint = THREE.MathUtils.clamp((t - .205) / .095, -1, 1);
      const taper = 1 - .32 * joint ** 3;
      return { ...frame, radius: armRadius(arm.radius, t) * taper };
    });
  });
  const geometry = mantleGeometry(stems, compact);
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  const shade = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    const t = THREE.MathUtils.clamp((position.getY(i) + .35) / 2.1, 0, 1);
    const a = Math.atan2(position.getZ(i), position.getX(i));
    const dapple = Math.sin(a * 3 + t * 12) * Math.sin(a * 5 - t * 9) * .039;
    shade.copy(velvet).lerp(lilac, .22 + .39 * t + (.09 * Math.cos(a + .8) + dapple) * t);
    shade.toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return new THREE.Mesh(geometry, skin);
}

function armFrame(curve: THREE.CatmullRomCurve3, underside: THREE.Vector3, t: number) {
  const center = curve.getPointAt(t);
  const tangent = curve.getTangentAt(t);
  const normal = underside.clone().addScaledVector(tangent, -underside.dot(tangent)).normalize();
  const side = tangent.clone().cross(normal).normalize();
  return { center, tangent, normal, side };
}

function armRadius(root: number, t: number) {
  return .003 + root * Math.pow(1 - t, .85) * (1 - .16 * Math.sin(Math.PI * t));
}

function makeArm(arm: Arm, skin: THREE.MeshPhysicalMaterial, compact: boolean) {
  const curve = new THREE.CatmullRomCurve3(arm.path.map(p => new THREE.Vector3(...p)));
  const underside = new THREE.Vector3(...arm.underside).normalize();
  const vertex: number[] = [], color: number[] = [], index: number[] = [];
  const joints: number[] = [], weights: number[] = [];
  const temp = new THREE.Vector3(), tint = new THREE.Color();
  function point(p: THREE.Vector3, c: THREE.Color, t: number) {
    vertex.push(p.x, p.y, p.z);
    color.push(c.r, c.g, c.b);
    const offset = t * (boneCount - 1);
    const left = Math.min(Math.floor(offset), boneCount - 2);
    joints.push(left, left + 1, 0, 0);
    weights.push(1 - (offset - left), offset - left, 0, 0);
  }
  function strip(start: number, sides: number) {
    for (let s = 0; s < sides; s++) {
      const a = start + s, b = start + (s + 1) % sides;
      index.push(a, b, a + sides, b, b + sides, a + sides);
    }
  }
  const sections = compact ? 76 : 96, sides = compact ? 14 : 18;
  for (let row = 0; row <= sections; row++) {
    const t = row / sections;
    const r = armRadius(arm.radius, t) * (.58 + .42 * THREE.MathUtils.smoothstep(t, .05, .155));
    const { center, normal, side } = armFrame(curve, underside, t);
    for (let s = 0; s < sides; s++) {
      const a = s / sides * tau;
      temp.copy(center).addScaledVector(normal, .87 * r * Math.cos(a)).addScaledVector(side, r * Math.sin(a));
      tint.copy(velvet).lerp(lilac, .16 + .34 * t).lerp(undersideColor, .62 * Math.pow(Math.max(0, Math.cos(a)), 3) * THREE.MathUtils.smoothstep(t, .13, .29));
      point(temp, tint, t);
    }
    if (row < sections) strip(row * sides, sides);
  }

  // Recessed cup, rolled lip, and dark well share the arm's skin weights.
  const cupRings: [number, number, THREE.Color][] = [
    [1, -.22, cupBase], [1, .12, cupBase], [.86, .38, cupLip], [.62, .40, cupLip], [.44, .12, cupBase], [.20, .04, cupWell], [.025, .04, cupWell],
  ];
  const cupSides = compact ? 8 : 10;
  for (const sign of [-1, 1]) {
    let t = sign === -1 ? .218 : .239;
    while (t < .91) {
      const { center, tangent, normal, side } = armFrame(curve, underside, t);
      const r = armRadius(arm.radius, t), cup = r * .34;
      const a = sign * .52;
      const seat = center.clone().addScaledVector(normal, r * .85 * Math.cos(a)).addScaledVector(side, r * .98 * Math.sin(a));
      const outward = normal.multiplyScalar(Math.cos(a) / .87).addScaledVector(side, Math.sin(a)).normalize();
      const across = outward.clone().cross(tangent).normalize();
      for (let ring = 0; ring < cupRings.length; ring++) {
        const [radius, rise, c] = cupRings[ring];
        const start = vertex.length / 3;
        for (let s = 0; s < cupSides; s++) {
          const angle = s / cupSides * tau;
          temp.copy(seat).addScaledVector(outward, rise * cup).addScaledVector(tangent, Math.cos(angle) * radius * cup).addScaledVector(across, Math.sin(angle) * radius * cup);
          point(temp, c, t);
        }
        if (ring < cupRings.length - 1) strip(start, cupSides);
      }
      t += (cup * 2.45 + .022) / curve.getLength();
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertex, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(joints, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const mesh = new THREE.SkinnedMesh(geo, skin);
  const bones: THREE.Bone[] = [];
  let previous = new THREE.Vector3();
  for (let n = 0; n < boneCount; n++) {
    const bone = new THREE.Bone();
    const bindPosition = curve.getPointAt(n / (boneCount - 1));
    bone.position.copy(bindPosition).sub(previous);
    (n === 0 ? mesh : bones[n - 1]).add(bone);
    bones.push(bone);
    previous = bindPosition;
  }
  mesh.bind(new THREE.Skeleton(bones));
  mesh.frustumCulled = false;
  return mesh;
}

export function sculptPolpo(compact: boolean) {
  const root = new THREE.Group();
  const skin = material({ vertexColors: true, metalness: .48, roughness: .29, clearcoat: .55, clearcoatRoughness: .23, iridescence: .18, iridescenceIOR: 1.34, iridescenceThicknessMinimum: 130, iridescenceThicknessMaximum: 300 });
  root.add(makeMantle(skin, compact));
  const limbs = arms.map(arm => makeArm(arm, skin, compact));
  root.add(...limbs);

  const socket = material({ color: '#76519b', metalness: .42, roughness: .36 });
  const eye = material({ color: '#9b91ad', metalness: .38, roughness: .21, clearcoat: .7 });
  const iris = material({ color: '#7b8264', metalness: .54, roughness: .24, clearcoat: .5 });
  const pupil = material({ color: '#140f24', roughness: .13, metalness: .14, clearcoat: .9 });
  const eyeGeometry = new THREE.SphereGeometry(1, 28, 20);
  function oval(parent: THREE.Object3D, mat: THREE.Material, position: Coordinates, scale: Coordinates) {
    const mesh = new THREE.Mesh(eyeGeometry, mat);
    mesh.position.set(...position);
    mesh.scale.set(...scale);
    parent.add(mesh);
  }
  for (const sign of [-1, 1]) {
    const brow = new THREE.Group();
    brow.position.set(-.075 + sign * .50, .13, .355);
    brow.rotation.set(-.05, sign * .67, sign * .045);
    root.add(brow);
    oval(brow, socket, [0,0,0], [.225,.135,.119]);
    oval(brow, eye, [0,-.005,.047], [.181,.097,.100]);
    oval(brow, iris, [-.009,-.007,.119], [.115,.074,.036]);
    oval(brow, pupil, [-.014,-.008,.147], [.095,.027,.014]);
  }

  function pose(time: number, pointerX: number, pointerY: number) {
    root.rotation.set(-.052 + pointerY * .075 + .014 * Math.sin(time * .39), -.26 + pointerX * .21 + .036 * Math.sin(time * .32), -.105 + .018 * Math.sin(time * .41));
    root.position.y = .056 * Math.sin(time * .65);
    for (let n = 0; n < limbs.length; n++) {
      const bones = limbs[n].skeleton.bones;
      for (let k = 1; k < bones.length; k++) {
        const phase = n * 1.84 - k * .76;
        const weight = k / (bones.length - 1);
        bones[k].rotation.set(.086 * weight * Math.sin(time * .91 + phase), .072 * weight * Math.sin(time * .73 + phase), .12 * weight * Math.sin(time * .87 + phase));
      }
    }
  }
  function dispose() {
    const geometries = new Set<THREE.BufferGeometry>();
    root.traverse(object => {
      if (object instanceof THREE.Mesh) geometries.add(object.geometry);
      if (object instanceof THREE.SkinnedMesh) object.skeleton.dispose();
    });
    geometries.forEach(geometry => geometry.dispose());
    [skin, socket, eye, iris, pupil].forEach(mat => mat.dispose());
  }
  return { root, pose, dispose };
}
