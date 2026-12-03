// 관절 풀이. 모델 뿌리(root) 안의 좌표(모델 좌표)로 셈한다:
// 뿌리가 가로와 세로를 다르게 줄여 놓아도 뼈 길이와 회전이 틀어지지 않는다.
import * as THREE from './three.js';

export function makeIK(root) {
  const inv = new THREE.Matrix4();
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), K = new THREE.Vector3();
  const u = new THREE.Vector3(), w = new THREE.Vector3(), from = new THREE.Vector3(), to = new THREE.Vector3();
  const q = new THREE.Quaternion(), qp = new THREE.Quaternion(), part = new THREE.Quaternion(), arc = new THREE.Quaternion();
  const keepA = new THREE.Quaternion(), keepB = new THREE.Quaternion(), solved = new THREE.Quaternion();

  // 뼈의 자리(모델 좌표). 뼈를 돌린 뒤에는 turn 이 세상 행렬을 고쳐 두므로 바로 다시 물어도 된다
  const pos = (bone, out) => out.setFromMatrixPosition(bone.matrixWorld).applyMatrix4(inv);
  // 뼈의 회전(모델 좌표): 뿌리 밑에서 뼈까지 제 회전을 차례로 곱한다
  function quat(bone, out) {
    out.identity();
    for (let o = bone; o !== root; o = o.parent) out.premultiply(o.quaternion);
    return out;
  }
  // 뼈의 회전을 모델 좌표의 값 world 로 맞춘다
  function setQuat(bone, world, weight = 1) {
    if (bone.parent === root) solved.copy(world); else solved.copy(quat(bone.parent, qp).invert()).multiply(world);
    bone.quaternion.slerp(solved, weight);
    bone.updateWorldMatrix(false, true);
  }
  // 뼈를 제 자리에서 delta(모델 좌표의 회전)만큼 더 돌린다
  function turn(bone, delta, weight = 1) {
    quat(bone, q).premultiply(weight < 1 ? part.identity().slerp(delta, weight) : delta);
    setQuat(bone, q);
  }

  return {
    pos, quat, setQuat, turn,
    // 프레임마다 뼈를 다 놓은 뒤, 풀이를 시작하기 전에 부른다
    begin() { root.updateWorldMatrix(true, true); inv.copy(root.matrixWorld).invert(); },
    toModel: v => v.applyMatrix4(inv),
    toWorld: v => v.applyMatrix4(root.matrixWorld),

    // 두 마디(a-b, b-c)를 돌려 끝 마디 c 를 target 에 놓는다. 가운데 관절은 pole 쪽으로 굽는다.
    // 닿지 못할 만큼 멀면 그쪽으로 곧게 뻗는다. weight 는 원래 자세에서 풀이 쪽으로 가는 정도
    solveTwoBone(a, b, c, target, pole, weight = 1) {
      if (weight <= 0) return;
      keepA.copy(a.quaternion); keepB.copy(b.quaternion);
      pos(a, A); pos(b, B); pos(c, C);
      const l1 = A.distanceTo(B), l2 = B.distanceTo(C);
      u.subVectors(target, A);
      const d = Math.max(Math.abs(l1 - l2) + 1e-3, Math.min(u.length(), (l1 + l2) * 0.9999));
      u.normalize();
      const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d), out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
      w.copy(pole).addScaledVector(u, -pole.dot(u));
      // 굽는 쪽이 뻗는 쪽과 나란하면 지금 굽어 있는 쪽을 그대로 쓴다
      if (w.lengthSq() < 1e-8) { w.subVectors(B, A); w.addScaledVector(u, -w.dot(u)); }
      w.normalize();
      K.copy(A).addScaledVector(u, along).addScaledVector(w, out);
      turn(a, arc.setFromUnitVectors(from.subVectors(B, A).normalize(), to.subVectors(K, A).normalize()));
      pos(b, B); pos(c, C);
      K.copy(A).addScaledVector(u, d);
      turn(b, arc.setFromUnitVectors(from.subVectors(C, B).normalize(), to.subVectors(K, B).normalize()));
      if (weight < 1) {
        solved.copy(a.quaternion); a.quaternion.copy(keepA).slerp(solved, weight);
        solved.copy(b.quaternion); b.quaternion.copy(keepB).slerp(solved, weight);
        a.updateWorldMatrix(false, true);
      }
    },

    // 뼈를 제 자리에서 돌려, 뼈에 붙어 움직이는 점 point 가 target 쪽을 향하게 한다
    aim(bone, point, target, weight = 1) {
      pos(bone, A);
      turn(bone, arc.setFromUnitVectors(from.subVectors(point, A).normalize(), to.subVectors(target, A).normalize()), weight);
    },
  };
}
