import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../js/render/three.js';
import { fit, VIEW_W, PLANE_Z } from '../js/render/fit.js';

// 화면 크기(w × h)에서 세상의 점이 화면의 어디에 오는지: x 는 -1(왼쪽 끝)~1, y 는 0(아래 끝)~1
function project(w, h, x, y) {
  const f = fit(w, h), cam = new THREE.PerspectiveCamera(f.fov, w / h, 0.5, 200);
  cam.position.set(...f.eye); cam.lookAt(...f.look); cam.updateMatrixWorld(true);
  const p = new THREE.Vector3(x, y, PLANE_Z).project(cam);
  return { x: p.x, y: (p.y + 1) / 2 };
}
const SCREENS = [[390, 844], [360, 640], [412, 915], [600, 1000]];

test('공이 노는 폭 2.5m 가 화면 폭에 꼭 맞는다', () => {
  for (const [w, h] of SCREENS) {
    const y = fit(w, h).look[1];
    assert.ok(Math.abs(project(w, h, VIEW_W / 2, y).x - 1) < 0.01, `${w}x${h}`);
    assert.ok(Math.abs(fit(w, h).pxPerM - w / 2.5) < 1e-9);
  }
});

test('땅은 화면 아래 8~16% 에 오고, 선수 머리 위로 1.8m 넘게 보인다', () => {
  for (const [w, h] of SCREENS) {
    const ground = project(w, h, 0, 0).y, above = project(w, h, 0, 1.75 + 1.8).y;
    assert.ok(ground > 0.08 && ground < 0.16, `${w}x${h} 땅 ${ground}`);
    assert.ok(above < 1, `${w}x${h} 머리 위 ${above}`);
  }
});
