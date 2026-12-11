const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createRequire } = require('node:module');
const path = require('node:path');
const { compileFunction } = require('node:vm');
const ts = require('typescript');

let sculptPolpo;
test.before(async () => {
  const esmNames = ['three', 'three/examples/jsm/objects/MarchingCubes.js'];
  const modules = new Map(await Promise.all(esmNames.map(async name => [name, await import(name)])));

  function loadTypeScript(filename) {
    if (modules.has(filename)) return modules.get(filename);
    const source = ts.transpileModule(readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const localRequire = createRequire(filename);
    function load(specifier) {
      if (modules.has(specifier)) return modules.get(specifier);
      if (!specifier.startsWith('.')) return localRequire(specifier);
      const file = path.extname(specifier) ? specifier : specifier + '.ts';
      return loadTypeScript(localRequire.resolve(file));
    }
    const exports = {};
    modules.set(filename, exports);
    compileFunction(source, ['exports', 'require'], { filename })(exports, load);
    return exports;
  }
  const model = loadTypeScript(path.resolve(__dirname, '../components/experience/scene-model.ts'));
  sculptPolpo = model.sculptPolpo;
});

for (const compact of [false, true]) {
  const size = compact ? 'mobile' : 'desktop';

  test(`Geometria e articolazioni valide su ${size}`, t => {
    const started = performance.now();
    const model = sculptPolpo(compact);
    t.diagnostic(`Creazione geometria ${size} sulla CPU di test: ${Math.round(performance.now() - started)} ms`);
    t.after(() => model.dispose());
    const samples = [];

    model.pose(0, 0, 0);
    model.root.updateMatrixWorld(true);
    model.root.traverse(mesh => {
      if (!mesh.isMesh) return;
      const { position, normal, skinIndex, skinWeight } = mesh.geometry.attributes;
      assert.ok(position.count > 0);
      assert.ok(position.array.every(Number.isFinite));
      assert.equal(normal.count, position.count);
      assert.ok(normal.array.every(Number.isFinite));
      const indices = mesh.geometry.getIndex();
      if (indices) assert.ok(indices.array.every(i => i >= 0 && i < position.count));
      if (!mesh.isSkinnedMesh) return;

      assert.equal(skinIndex.count, position.count);
      assert.equal(skinWeight.count, position.count);
      for (let i = 0; i < position.count; i++) {
        let total = 0;
        for (let channel = 0; channel < skinWeight.itemSize; channel++) {
          const bone = skinIndex.getComponent(i, channel);
          const weight = skinWeight.getComponent(i, channel);
          assert.ok(Number.isInteger(bone) && bone >= 0 && bone < mesh.skeleton.bones.length);
          assert.ok(weight >= 0 && weight <= 1);
          total += weight;
        }
        assert.ok(Math.abs(total - 1) < 1e-5);
      }

      // I punti sono in coordinate locali. Il solo movimento del modello intero
      // non può far passare il controllo della deformazione delle braccia.
      const stride = Math.max(1, Math.floor(position.count / 20));
      for (let i = 0; i < position.count; i += stride) {
        samples.push({ mesh, i, start: mesh.getVertexPosition(i, mesh.position.clone()) });
      }
    });

    assert.ok(samples.length > 0);
    model.pose(7.5, 1, -1);
    model.root.updateMatrixWorld(true);
    model.root.traverse(object => assert.ok(object.matrixWorld.elements.every(Number.isFinite)));
    let moved = false;
    for (const { mesh, i, start } of samples) {
      const end = mesh.getVertexPosition(i, start.clone());
      assert.ok(start.toArray().every(Number.isFinite) && end.toArray().every(Number.isFinite));
      if (start.distanceToSquared(end) > 1e-8) moved = true;
    }
    assert.ok(moved, 'Il cambio di posa deve deformare la geometria articolata');
  });

  test(`Rilascio di geometrie e materiali su ${size}`, () => {
    const model = sculptPolpo(compact);
    const pending = new Set();
    model.root.traverse(mesh => {
      if (!mesh.isMesh) return;
      pending.add(mesh.geometry);
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of materials) pending.add(material);
    });
    assert.ok(pending.size > 0);
    for (const resource of pending) {
      resource.addEventListener('dispose', () => pending.delete(resource));
    }
    model.dispose();
    assert.equal(pending.size, 0, 'Ogni risorsa del modello deve aver emesso dispose');
  });
}
