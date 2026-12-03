// 선수의 움직임. 바탕(서 있기·옆걸음) 위에, 누를 때마다 그 부위의 실제 동작을 닿는 순간에 맞춰 틀고,
// 관절 풀이로 닿는 부위를 공 자리에 정확히 가져간다. 공의 앞뒤 자리(z)는 규칙에 없으므로 닿는 부위에 맞춰 여기서 정한다.
import * as THREE from './three.js';
import { createBody, HEAD_R, SCALE } from './player-model.js';
import { makeIK } from './ik.js';
import { loadFace, photoHead } from './heads.js';
import { FACE_COLORS } from '../data/face-colors.js';
import { DELAY, R, partAt, reachTop } from '../sim/lifting.js';

const cm = m => m / SCALE;   // m → 모델 좌표
const smooth = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

// 부위 → [동작, 닿는 순간(초)]. 쪽 +1 은 화면 오른쪽(선수의 왼다리), -1 은 왼쪽
const KNEE = { 1: ['kneeA', 0.53], '-1': ['kneeB', 0.3] }, KICK = { 1: ['kickA', 0.33], '-1': ['kickB', 0.27] };
const CLIP = {
  head: () => ['headA', 0.8], chest: () => ['headB', 0.8], shoulder: () => ['headA', 0.62],
  knee: s => KNEE[s], instep: s => KICK[s], inside: s => KICK[s], outside: s => KICK[s], toe: s => KICK[s],
};
const TOUCHES = ['headA', 'headB', 'kneeA', 'kneeB', 'kickA', 'kickB'];
const LEAD = 0.16;      // 닿기 전 이만큼의 동작을 누른 뒤의 짧은 시간에 당겨서 튼다
const OUT = 0.42;       // 닿은 뒤 동작이 바탕으로 풀리는 시간
const READY = 0.35;     // 공이 내려올 때 그 부위의 준비 자세를 미리 섞는 정도
const BALL_Z = 0.3;     // 닿지 않을 때 공이 떠 있는 앞뒤 자리(m)
const RM = cm(R);
const PEAK = { shoulder: 0.6, head: 0.85, chest: 0.85 };   // 몸을 크게 젖히는 동작은 조금 덜어 쓴다: 짧은 시간에 움직일 거리가 준다
const START = ['kickUp', 0.63, 0.13];   // 시작: 동작, 발이 공을 띄우는 순간, 누른 뒤 그때까지

// 발을 쉬는 자세(바닥에 평평하게, 앞을 봄)에서 돌려 놓는 각: [옆으로 틀기, 옆날 세우기, 발끝 들기] (도)
const FOOT_TURN = { inside: s => [s * 40, -s * 75, 0], outside: s => [-s * 15, s * 65, 0], toe: () => [0, 0, -28] };
const D2R = Math.PI / 180;

export function createLifter(loaded) {
  const body = createBody(loaded), ik = makeIK(body.root), mixer = new THREE.AnimationMixer(body.root);
  const group = new THREE.Group();
  group.add(body.root, body.holder);
  const bone = body.bone, act = {};
  for (const [name, clip] of body.clips) { const a = mixer.clipAction(clip); a.play(); a.setEffectiveWeight(0); act[name] = a; }
  const leg = side => { const s = side > 0 ? 'Left' : 'Right'; return { up: bone(s + 'UpLeg'), mid: bone(s + 'Leg'), foot: bone(s + 'Foot'), arm: bone(s + 'Arm'), collar: bone(s + 'Shoulder') }; };
  const legs = { 1: leg(1), '-1': leg(-1) };
  const hips = bone('Hips'), spine = bone('Spine1'), chest = bone('Spine2'), neck = bone('Neck'), head = body.head;
  // 쉬는 자세에서 뼈가 가진 회전. 여기서 얼마나 돌았는지로 몸의 앞과 위를 안다
  ik.begin();
  const rest = new Map([hips, chest, head, legs[1].foot, legs[-1].foot].map(b => [b, ik.quat(b, new THREE.Quaternion())]));
  const restInv = new Map([...rest].map(([b, q]) => [b, q.clone().invert()]));

  const v = new THREE.Vector3(), H = new THREE.Vector3(), S = new THREE.Vector3(), F = new THREE.Vector3(), T = new THREE.Vector3(), tm = new THREE.Vector3();
  const fwd = new THREE.Vector3(), upv = new THREE.Vector3(), n = new THREE.Vector3(), pole = new THREE.Vector3();
  const q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), e = new THREE.Euler();
  const keep = { 1: { p: new THREE.Vector3(), q: new THREE.Quaternion() }, '-1': { p: new THREE.Vector3(), q: new THREE.Quaternion() } };
  const AXIS_Z = new THREE.Vector3(0, 0, 1);

  let touches = [];              // 지금 틀고 있는 닿는 동작들. 마지막 것이 가장 새것
  let idleT = 0, stepT = 0, strafeW = 0, cheerW = 0, cheerT = 0, cheering = false;
  let ballZ = BALL_Z, zFrom = BALL_Z, zTo = BALL_Z;
  const readyW = Object.fromEntries(TOUCHES.map(k => [k, 0]));

  // 뼈가 쉬는 자세에서 돈 만큼 돌린 방향(모델 좌표)
  const dirOf = (b, x, y, z, out) => out.set(x, y, z).applyQuaternion(ik.quat(b, q).multiply(restInv.get(b)));

  // 엉덩이를 옮기고, 디딘 발은 제자리에 다시 놓는다. skip 은 차는 다리(풀지 않는다). 발뒤꿈치를 들 만큼을 넘게 올라가면 두 발이 같이 뜬다
  function shiftHips(dx, dy, skip = 0) {
    for (const s of [1, -1]) { ik.pos(legs[s].foot, keep[s].p); ik.quat(legs[s].foot, keep[s].q); }
    hips.position.x += dx; hips.position.y += dy;
    hips.updateWorldMatrix(false, true);
    const lift = Math.max(0, dy - 4);
    for (const s of [1, -1]) {
      if (s === skip) continue;
      const L = legs[s];
      ik.solveTwoBone(L.up, L.mid, L.foot, T.copy(keep[s].p).setY(keep[s].p.y + lift), pole.set(s * 0.15, 0, 1), 1);
      ik.setQuat(L.foot, keep[s].q);
    }
  }

  // 무릎: 허벅지를 돌려 무릎 위쪽이 공 밑에 오게 한다. 닿는 자리는 엉덩이에서 허벅지 길이만큼 떨어진 곳이라 앞뒤 자리는 저절로 정해진다
  function fixKnee(t, k) {
    const L = legs[t.side];
    ik.pos(L.up, H); ik.pos(L.mid, F);
    const len = H.distanceTo(F), kx = tm.x, ky = tm.y - (RM + 7.5);
    let dx = kx - H.x, dy = ky - H.y;
    const far = Math.hypot(dx, dy), max = len * 0.97;
    if (far > max) { const s = (far - max) / far * k; shiftHips(dx * s, dy * s, t.side); ik.pos(L.up, H); ik.pos(L.mid, F); dx = kx - H.x; dy = ky - H.y; }
    const kz = H.z + Math.sqrt(Math.max(0, len * len - dx * dx - dy * dy));
    ik.aim(L.up, F, T.set(kx, ky, kz), k);
    // 정강이는 무릎 밑으로 늘어뜨린다. 허벅지만 낮추면 동작의 정강이가 뒤로 들린 채 남는다
    ik.pos(L.mid, S); ik.pos(L.foot, F);
    const shin = S.distanceTo(F);
    ik.aim(L.mid, F, T.set(S.x, S.y - shin * 0.93, S.z - shin * 0.37), k * 0.75);
    return kz - (kz - H.z) * 0.25;
  }

  // 발: 발목을 공 밑에 놓는다. 인사이드·아웃사이드·발끝은 무릎이 굽는 쪽과 발의 방향도 바꾼다
  function fixFoot(t, k) {
    const L = legs[t.side], s = t.side;
    ik.pos(L.foot, F);
    let z;
    if (t.part === 'instep') { T.set(tm.x, tm.y - RM + 2, Math.min(F.z, 42)); pole.set(s * 0.1, 0.2, 1); z = T.z + 6; }
    else if (t.part === 'inside') { T.set(tm.x + s * 2, tm.y - (RM + 4.5), 30); pole.set(s, 0.1, 0.45); z = 32; }
    else if (t.part === 'outside') { T.set(tm.x - s * 3, tm.y - (RM + 4.5), 14); pole.set(-s * 0.35, 0, 1); z = 17; }
    else { T.set(tm.x, Math.max(9.5, tm.y - 5), 38); pole.set(s * 0.1, 0.3, 1); z = 54; }
    ik.solveTwoBone(L.up, L.mid, L.foot, T, pole, k);
    const turn = FOOT_TURN[t.part];
    if (turn) {
      const [yaw, roll, pitch] = turn(s);
      q2.setFromEuler(e.set(pitch * D2R, yaw * D2R, roll * D2R, 'YXZ')).multiply(rest.get(L.foot));
      ik.setQuat(L.foot, q2, k * 0.9);
    }
    return z;
  }

  // 가슴·머리·어깨: 엉덩이를 옮겨(무릎을 굽히거나 발돋움해) 닿는 자리를 공에 맞춘다
  function fixUpper(t, k) {
    if (t.part === 'shoulder') {
      // 공 쪽 어깨를 올리고 몸통을 그쪽으로 기울인다. 고개는 반대로 비킨다
      ik.turn(spine, q2.setFromAxisAngle(AXIS_Z, t.side * 0.2 * k));
      ik.turn(legs[t.side].collar, q2.setFromAxisAngle(AXIS_Z, t.side * 0.3 * k));
      ik.turn(neck, q2.setFromAxisAngle(AXIS_Z, -t.side * 0.42 * k));
      ik.pos(legs[t.side].arm, S); S.y += 7.5; n.set(0, 1, 0);
    } else if (t.part === 'chest') {
      ik.pos(chest, S); dirOf(chest, 0, 0, 1, fwd); dirOf(chest, 0, 1, 0, upv);
      S.addScaledVector(fwd, 12).addScaledVector(upv, 5); n.copy(fwd).addScaledVector(upv, 0.25).normalize();
    } else {
      ik.pos(head, S); dirOf(head, 0, 0, 1, fwd); dirOf(head, 0, 1, 0, upv);
      S.addScaledVector(upv, 15).addScaledVector(fwd, 8.5); n.copy(upv).addScaledVector(fwd, 0.7).normalize();
    }
    shiftHips(clamp(tm.x - n.x * RM - S.x, -22, 22) * k, clamp(tm.y - n.y * RM - S.y, -34, 24) * k);
    return S.z + n.z * RM;
  }
  const FIX = { knee: fixKnee, instep: fixFoot, inside: fixFoot, outside: fixFoot, toe: fixFoot, chest: fixUpper, head: fixUpper, shoulder: fixUpper };

  // 고개를 공 쪽으로. 0.35 라디안까지만 돌린다: 사진 얼굴은 많이 숙이면 납작해 보인다
  function look(ball, w) {
    ik.pos(head, S); dirOf(head, 0, 0, 1, fwd);
    ik.toModel(T.set(ball.x, ball.y, ballZ)).sub(S);
    const angle = fwd.angleTo(T);
    if (w <= 0 || angle < 1e-3) return;
    ik.aim(head, v.copy(S).add(fwd), T.add(S), w * Math.min(1, 0.35 / angle));
  }

  function add(part, side, x, y, [name, tc, wait = DELAY]) {
    touches.push({ part, side, x, y, name, tc, wait, age: 0, w: 0, lead: part === 'start' ? wait : LEAD, peak: PEAK[part] || 1 });
    zFrom = ballZ;
  }

  return {
    group, body,
    get ballZ() { return ballZ; },
    // 선수와 유니폼을 입힌다. 사진이 오기 전까지는 앞 선수의 얼굴을 그대로 두고, 못 받으면 모델의 얼굴로 돌아간다
    dress({ player, kit }) {
      const look = FACE_COLORS[player.no] || {};
      body.dress({ kit, skin: look.skin, hair: look.hair, cm: player.cm, kg: player.kg });
      const no = player.no;
      this.no = no;
      loadFace(no).then(img => { if (this.no === no) body.setFace(photoHead(no, img, HEAD_R, look.hair || '#16171b')); }, () => { if (this.no === no) body.setFace(null); });
    },
    reset() { touches = []; cheering = false; cheerW = 0; ballZ = zFrom = zTo = BALL_Z; for (const k of TOUCHES) readyW[k] = 0; },
    onStart() { add('start', 1, 0, 0, START); },
    onTap(ev) { add(ev.part, ev.side, ev.x, ev.y, CLIP[ev.part](ev.side)); },
    // 실제로 닿은 자리로 고친다(누를 때 어림한 자리와 벽 때문에 조금 다를 수 있다)
    onTouch(ev) { const t = touches[touches.length - 1]; if (t && t.part === ev.part) { t.x = ev.x; t.y = ev.y; } },
    cheer() { cheering = true; cheerT = 0; },

    // s: { px, pv, ball: {x,y,vx,vy}, phase, tall, alt }
    update(dt, s) {
      group.position.x = s.px;
      // ---- 동작 섞기 ----
      let sum = 0;
      const now = touches[touches.length - 1];
      for (const t of touches) {
        t.age += dt;
        if (t !== now) { t.w *= Math.exp(-dt * 22); continue; }
        const after = t.age - t.wait, dur = body.clips.get(t.name).duration;
        t.time = Math.min(dur - 0.01, after < 0 ? t.tc - t.lead * (-after / t.wait) : t.tc + after);
        t.w = t.peak * Math.min(smooth(t.age / t.wait), 1 - smooth((after - 0.08) / (OUT - 0.08)), smooth((dur - t.time) / 0.12));
        t.k = after < 0 ? smooth(t.age / t.wait) : 1 - smooth((after - 0.02) / 0.15);
      }
      touches = touches.filter(t => t === now ? t.age - t.wait < OUT : t.w > 0.01);
      for (const k of Object.keys(act)) act[k].setEffectiveWeight(0);
      for (const t of touches) { const a = act[t.name]; a.time = t.time; a.setEffectiveWeight(a.getEffectiveWeight() + t.w); sum += t.w; }
      const busy = Math.min(1, sum);

      // 준비 자세: 내려오는 공이 닿을 부위의 동작 앞머리를 조금 섞어 둔다
      const b = s.ball, falling = s.phase === 'play' && b.vy < 0 && b.y < reachTop(s.tall) + 0.6;
      const next = falling ? partAt(Math.max(R, b.y - 0.3), b.x - s.px, s.tall, s.alt) : null;
      const [want, wantAt] = next ? CLIP[next.part](next.side) : [null, 0];
      for (const k of TOUCHES) {
        readyW[k] += ((k === want ? READY : 0) - readyW[k]) * Math.min(1, dt * 9);
        const w = readyW[k] * (1 - busy);
        if (w < 0.005 || act[k].getEffectiveWeight() > 0) continue;
        if (k === want) act[k].time = Math.max(0, wantAt - LEAD - 0.06);
        act[k].setEffectiveWeight(w); sum += w;
      }

      cheerW += ((cheering ? 1 : 0) - cheerW) * Math.min(1, dt * 6);
      if (cheerW > 0.005) { cheerT += dt; act.cheer.time = cheerT % act.cheer.getClip().duration; act.cheer.setEffectiveWeight(cheerW); sum += cheerW; }

      // 옆걸음: 따라가는 속도만큼. 닿는 동안에는 줄인다
      const speed = Math.abs(s.pv);
      strafeW += (smooth((speed - 0.25) / 1.0) * (1 - 0.7 * busy) * (1 - cheerW) - strafeW) * Math.min(1, dt * 10);
      const walk = act[s.pv > 0 ? 'strafeL' : 'strafeR'], wS = Math.min(strafeW, Math.max(0, 1 - sum));
      stepT += dt * clamp(speed / 2.4, 0.6, 1.3);
      if (wS > 0.005) { walk.time = stepT % walk.getClip().duration; walk.setEffectiveWeight(wS); sum += wS; }

      idleT += dt * 0.8;
      act.idle2.time = idleT % act.idle2.getClip().duration;
      act.idle2.setEffectiveWeight(Math.max(0, 1 - sum));
      mixer.update(0);

      // ---- 공에 맞추기 ----
      ik.begin();
      look(b, 0.8 * (1 - busy) * (1 - cheerW));
      if (now && now.part !== 'start' && now.k > 0) {
        ik.toModel(tm.set(now.x, now.y, 0));
        zTo = FIX[now.part](now, now.k) * body.root.scale.z;
      }
      // 공의 앞뒤 자리: 닿을 때는 그 부위가 닿는 자리로 가고, 떠 있는 동안 천천히 제자리로 돌아온다
      if (now && now.part !== 'start' && now.age <= now.wait) ballZ = zFrom + (zTo - zFrom) * smooth(now.age / now.wait);
      else ballZ += (BALL_Z - ballZ) * Math.min(1, dt * 2.5);
      body.placeFace();
    },
  };
}
