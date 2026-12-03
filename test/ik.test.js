import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../js/render/three.js';
import { makeIK } from '../js/render/ik.js';

// 엉덩이-무릎-발목 꼴의 세 마디 사슬. 모델처럼 뿌리는 cm 를 m 로 줄이고 가로세로 비율도 다르다
function chain() {
  const root = new THREE.Group();
  root.scale.set(0.011, 0.0098, 0.011); root.rotation.y = 0.4; root.position.set(0.3, 0, -0.2);
  const hip = new THREE.Object3D(), knee = new THREE.Object3D(), foot = new THREE.Object3D();
  hip.position.set(10, 90, 0); hip.rotation.z = 0.1;
  knee.position.set(0, -45, 0); knee.rotation.x = 0.2;
  foot.position.set(0, -42, 0);
  root.add(hip); hip.add(knee); knee.add(foot);
  const ik = makeIK(root);
  ik.begin();
  return { root, hip, knee, foot, ik };
}
const world = o => o.getWorldPosition(new THREE.Vector3());

test('닿을 수 있는 목표에 끝 마디가 1mm 안으로 닿는다', () => {
  for (const [x, y, z] of [[10, 30, 40], [-20, 20, 10], [40, 50, 30], [10, 10, 0]]) {
    const c = chain(), target = new THREE.Vector3(x, y, z);
    c.ik.solveTwoBone(c.hip, c.knee, c.foot, target, new THREE.Vector3(0, 0, 1), 1);
    const want = target.clone().applyMatrix4(c.root.matrixWorld);
    assert.ok(world(c.foot).distanceTo(want) < 0.001, `(${x},${y},${z}) 에서 ${world(c.foot).distanceTo(want)}`);
  }
});

test('가운데 관절은 가리킨 쪽으로 굽는다', () => {
  const c = chain(), p = new THREE.Vector3();
  c.ik.solveTwoBone(c.hip, c.knee, c.foot, new THREE.Vector3(10, 30, 0), new THREE.Vector3(0, 0, 1), 1);
  assert.ok(c.ik.pos(c.knee, p).z > 20);
  c.ik.solveTwoBone(c.hip, c.knee, c.foot, new THREE.Vector3(10, 30, 0), new THREE.Vector3(1, 0, 0), 1);
  assert.ok(c.ik.pos(c.knee, p).x > 30);
});

test('닿지 못할 만큼 먼 목표로는 곧게 뻗는다', () => {
  const c = chain(), target = new THREE.Vector3(10, 90, 300), a = new THREE.Vector3(), b = new THREE.Vector3();
  c.ik.solveTwoBone(c.hip, c.knee, c.foot, target, new THREE.Vector3(0, 1, 0), 1);
  const reach = c.ik.pos(c.foot, a).distanceTo(c.ik.pos(c.hip, b));
  assert.ok(reach > 86.5 && reach <= 87.01, `뻗은 길이 ${reach}`);
  assert.ok(Number.isFinite(c.knee.quaternion.x));
});

test('세기 0 이면 그대로 두고 0.5 면 절반만 간다', () => {
  const c = chain(), before = world(c.foot), target = new THREE.Vector3(10, 30, 40);
  const q = c.hip.quaternion.clone();
  c.ik.solveTwoBone(c.hip, c.knee, c.foot, target, new THREE.Vector3(0, 0, 1), 0);
  assert.ok(c.hip.quaternion.angleTo(q) < 1e-9);
  assert.ok(world(c.foot).distanceTo(before) < 1e-9);
  c.ik.solveTwoBone(c.hip, c.knee, c.foot, target, new THREE.Vector3(0, 0, 1), 0.5);
  const want = target.clone().applyMatrix4(c.root.matrixWorld), d = world(c.foot).distanceTo(want);
  assert.ok(d > 0.05 && d < before.distanceTo(want), `남은 거리 ${d}`);
});

test('뼈를 돌려 뼈에 붙은 점이 목표를 향하게 한다', () => {
  const c = chain(), p = new THREE.Vector3(), o = new THREE.Vector3();
  const point = c.ik.pos(c.knee, new THREE.Vector3()), target = new THREE.Vector3(60, 90, 0);
  c.ik.aim(c.hip, point, target, 1);
  const dir = c.ik.pos(c.knee, p).sub(c.ik.pos(c.hip, o)).normalize();
  assert.ok(dir.distanceTo(target.clone().sub(o).normalize()) < 1e-6);
});
