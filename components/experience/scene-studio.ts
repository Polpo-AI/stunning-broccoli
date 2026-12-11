import * as THREE from 'three';
import { sculptPolpo } from './scene-model';

// A small wrapped studio panorama gives the glazed surface long, soft reflections.
function softboxes(renderer: THREE.WebGLRenderer) {
  const width = 256, height = 128;
  const pixels = new Uint16Array(width * height * 4);
  const panels = [
    { x: .70, y: .32, w: .074, h: .19, color: [3.4, 3.2, 4.1] },
    { x: .91, y: .48, w: .024, h: .24, color: [1.50, 1.82, .93] },
    { x: .27, y: .35, w: .052, h: .26, color: [2.4, 1.4, 3.5] },
    { x: .53, y: .13, w: .17, h: .044, color: [2.4, 2.2, 2.8] },
    { x: .05, y: .72, w: .11, h: .063, color: [.42, .27, .61] },
  ];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = x / width, v = 1 - y / height;
      let r = .052, g = .037, b = .089;
      for (const panel of panels) {
        const distance = Math.abs(u - panel.x);
        const dx = Math.min(distance, 1 - distance) / panel.w;
        const dy = Math.abs(v - panel.y) / panel.h;
        const intensity = Math.exp(-1.6 * (dx ** 4 + dy ** 4));
        r += panel.color[0] * intensity;
        g += panel.color[1] * intensity;
        b += panel.color[2] * intensity;
      }
      const i = (y * width + x) * 4;
      pixels[i] = THREE.DataUtils.toHalfFloat(r);
      pixels[i + 1] = THREE.DataUtils.toHalfFloat(g);
      pixels[i + 2] = THREE.DataUtils.toHalfFloat(b);
      pixels[i + 3] = 0x3c00;
    }
  }
  const source = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
  source.mapping = THREE.EquirectangularReflectionMapping;
  source.needsUpdate = true;
  const generator = new THREE.PMREMGenerator(renderer);
  try {
    return generator.fromEquirectangular(source);
  } finally {
    generator.dispose();
    source.dispose();
  }
}

export function createStudio(canvas: HTMLCanvasElement, compact: boolean) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  const scene = new THREE.Scene();
  let model: ReturnType<typeof sculptPolpo> | undefined;
  let environment: THREE.WebGLRenderTarget | undefined;
  function dispose() {
    model?.dispose();
    environment?.dispose();
    renderer.dispose();
  }
  try {
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.07;
    environment = softboxes(renderer);
    scene.environment = environment.texture;
    scene.environmentIntensity = .90;
    const camera = new THREE.OrthographicCamera(-3, 3, 3, -3, .1, 24);
    camera.position.set(0, .35, 9);
    camera.lookAt(0, -.13, 0);
    model = sculptPolpo(compact);
    scene.add(model.root);
    scene.add(new THREE.HemisphereLight('#e9dbff', '#393049', .55));
    const light = (color: string, intensity: number, x: number, y: number, z: number) => {
      const lamp = new THREE.DirectionalLight(color, intensity);
      lamp.position.set(x, y, z);
      scene.add(lamp);
    };
    light('#fff0ff', 1.9, -3, 5, 5);
    light('#ab76ff', 2.35, -3, 2, -3);
    light('#d4ff76', 1.95, 4, 1, -2);
    light('#8375d4', .49, 2, -2, 3);
    const sculpture = model;
    return {
      resize(width: number, height: number) {
        const aspect = width / height;
        const halfHeight = Math.max(2.22, 2.85 / aspect);
        camera.left = -halfHeight * aspect;
        camera.right = -camera.left;
        camera.top = halfHeight;
        camera.bottom = -halfHeight;
        camera.updateProjectionMatrix();
        const cap = compact ? 1.25 : 1.5;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cap));
        renderer.setSize(width, height, false);
      },
      draw(time: number, pointerX: number, pointerY: number) {
        sculpture.pose(time, pointerX, pointerY);
        renderer.render(scene, camera);
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
