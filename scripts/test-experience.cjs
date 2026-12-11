const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { compileFunction } = require('node:vm');
const ts = require('typescript');

const filename = path.resolve(__dirname, '../components/experience/scroll-math.ts');
const source = ts.transpileModule(readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const math = {};
compileFunction(source, ['exports'], { filename })(math);
const { clampWorldProgress, sampleWorldCamera, worldTransition } = math;

test('Gli estremi della corsa restano raggiungibili anche con overscroll o misure non finite', () => {
  for (const [value, expected] of [[-.5, 0], [0, 0], [.35, .35], [1, 1], [1.25, 1]]) {
    assert.equal(clampWorldProgress(value), expected);
    assert.deepEqual(sampleWorldCamera(value), sampleWorldCamera(expected));
  }
  for (const invalid of [NaN, Infinity, -Infinity]) {
    const progress = clampWorldProgress(invalid);
    assert.ok(Number.isFinite(progress) && progress >= 0 && progress <= 1);
    assert.deepEqual(sampleWorldCamera(invalid), sampleWorldCamera(progress));
  }
});

test('La transizione di luce si satura prima e dopo la sua finestra e procede senza inversioni', () => {
  const start = .26, finish = .76;
  assert.equal(worldTransition(start, finish, 0), 0);
  assert.equal(worldTransition(start, finish, start), 0);
  assert.equal(worldTransition(start, finish, finish), 1);
  assert.equal(worldTransition(start, finish, 1), 1);
  let previous = 0;
  for (let i = 1; i < 100; i++) {
    const light = worldTransition(start, finish, start + (finish - start) * i / 100);
    assert.ok(light > previous && light < 1);
    previous = light;
  }
});

for (const [layout, aspect] of [['desktop', 1440 / 900], ['mobile', 390 / 844]]) {
  test(`La camera mantiene una proiezione valida e ripercorre le sue pose su ${layout}`, () => {
    const poses = [];
    for (let frame = 0; frame <= 500; frame++) {
      const pose = sampleWorldCamera(frame / 500, aspect);
      assert.equal(pose.position.length, 3);
      assert.equal(pose.target.length, 3);
      const { position, target, roll, fov, paper } = pose;
      assert.ok([...position, ...target, roll, fov, paper].every(Number.isFinite));
      assert.ok(0 < fov && fov < 180);
      assert.ok(paper >= 0 && paper <= 1);
      const view = target.map((value, i) => value - position[i]);
      assert.ok(Math.hypot(...view) > 0);
      poses.push(pose);
    }
    assert.notDeepEqual(poses[0].position, poses.at(-1).position);
    assert.ok(poses.at(-1).paper > poses[0].paper);
    for (let frame = poses.length - 1; frame >= 0; frame--) {
      assert.deepEqual(sampleWorldCamera(frame / 500, aspect), poses[frame]);
    }
  });
}
