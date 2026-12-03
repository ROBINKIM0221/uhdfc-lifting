// 리프팅 규칙. 화면을 모르는 순수 계산이라 node 에서 검사한다.
// 단위는 m 와 초. x 는 좌우(화면 오른쪽이 +), y 는 높이. 선수는 x 축 위에 서서 공 밑을 따라간다.
import { rand } from './rng.js';

export const TICK = 1 / 120;
export const R = 0.11;          // 공 반지름
export const WALL = 1.05;       // 공 중심이 갈 수 있는 좌우 끝
export const DELAY = 0.05;      // 누른 뒤 몸이 공에 닿기까지
export const PARTS = ['head', 'shoulder', 'chest', 'knee', 'instep', 'inside', 'outside', 'toe'];

const G = 9.81;
const START_DELAY = 0.13;       // 시작할 때 발이 공을 떠 올리기까지
const START_X = 0.14, START_UP = 1.3;
const RISING = 0.6;             // 이보다 빨리 올라가는 공은 받을 수 없다
const BOUNCE = 0.55;            // 벽에서 남는 속도
const FULL = 150;               // 이 개수에서 가장 어렵다
const FOLLOW = { k: 60, d: 15, max: 3.2 };   // 선수가 공 밑으로 가는 스프링과 최고 속도
// 부위마다 공이 닿은 자리에서 더 올라가는 높이의 범위
const UP = {
  head: [0.7, 1.0], shoulder: [0.55, 0.8], chest: [0.45, 0.65], knee: [0.85, 1.2],
  instep: [1.1, 1.6], inside: [1.1, 1.5], outside: [1.0, 1.4], toe: [1.2, 1.6],
};
const LEGS = ['knee', 'instep', 'inside', 'outside', 'toe'];

export const level = count => Math.min(1, count / FULL);
export const hitRadius = count => 0.3 - 0.1 * level(count);
export const reachTop = tall => 1.95 * tall;
const gravity = count => G * (0.78 + 0.77 * level(count));

// 닿는 높이 y 와 몸 가운데에서 벗어난 거리 off 로 부위와 쪽(+1 화면 오른쪽)을 정한다.
// 높이 기준은 키 1.78m 일 때의 값이고 tall(키의 비)을 곱해 쓴다. alt 는 한가운데 공을 받을 발
export function partAt(y, off, tall, alt) {
  const h = y / tall, a = Math.abs(off), side = off >= 0 ? 1 : -1;
  if (h >= 1.62) return { part: 'head', side };
  if (h >= 1.36) return { part: a >= 0.1 ? 'shoulder' : h >= 1.5 ? 'head' : 'chest', side };
  if (h >= 1.1) return { part: 'chest', side };
  if (h >= 0.62) return { part: 'knee', side: a < 0.03 ? alt : side };
  if (h >= 0.2) return a < 0.06 ? { part: 'inside', side: alt } : { part: a < 0.3 ? 'instep' : 'outside', side };
  return { part: 'toe', side: a < 0.03 ? alt : side };
}

export function createGame({ seed, tall = 1 }) {
  return {
    tick: 0, t: 0, phase: 'ready', tall,
    ball: { x: START_X, y: R, vx: 0, vy: 0 },
    px: 0, pv: 0, count: 0,
    parts: Object.fromEntries(PARTS.map(p => [p, 0])),
    pending: null, alt: 1, rng: { s: seed >>> 0 }, events: [],
  };
}

export function start(g) {
  if (g.phase === 'ready' && !g.pending) g.pending = { at: g.t + START_DELAY };
}

// 화면에서 누른 자리(세상 좌표). 돌려주는 말로 왜 안 됐는지 알 수 있다
export function tap(g, x, y) {
  if (g.phase !== 'play') return 'idle';
  if (g.pending) return 'busy';
  const b = g.ball, r = hitRadius(g.count);
  if (Math.hypot(x - b.x, y - b.y) > r) return 'far';
  if (b.vy > RISING) return 'rising';
  if (b.y > reachTop(g.tall)) return 'high';
  // 몸이 닿을 때 공이 있을 자리로 부위를 정해 둔다. 그리는 쪽이 그 부위의 동작을 바로 시작한다
  const cx = b.x + b.vx * DELAY, cy = Math.max(R, b.y + b.vy * DELAY - 0.5 * gravity(g.count) * DELAY * DELAY);
  const { part, side } = partAt(cy, cx - g.px, g.tall, g.alt);
  g.pending = { at: g.t + DELAY, dx: Math.max(-1, Math.min(1, (x - b.x) / r)), part, side };
  g.events.push({ type: 'tap', part, side, x: cx, y: cy });
  return 'hit';
}

function touch(g) {
  const { dx, part, side } = g.pending, b = g.ball, lv = level(g.count), [lo, hi] = UP[part];
  g.pending = null;
  b.y = Math.max(b.y, R);
  b.vy = Math.sqrt(2 * gravity(g.count) * (lo + (hi - lo) * rand(g.rng)));
  // 공의 왼쪽을 누르면 오른쪽으로 간다. 개수가 늘수록 빗맞은 만큼 더 멀리 가고 저절로도 흔들린다
  b.vx = -dx * (1 + 1.4 * lv) + (rand(g.rng) * 2 - 1) * (0.15 + 0.55 * lv);
  g.count++;
  g.parts[part]++;
  if (LEGS.includes(part)) g.alt = -side;
  g.events.push({ type: 'touch', part, side, x: b.x, y: b.y, n: g.count });
}

export function step(g) {
  if (g.phase === 'over') return;
  g.t = ++g.tick * TICK;
  const b = g.ball;
  if (g.phase === 'ready') {
    if (g.pending && g.t >= g.pending.at - 1e-9) {
      g.pending = null; g.phase = 'play';
      b.vy = Math.sqrt(2 * gravity(0) * START_UP);
      g.events.push({ type: 'start' });
    }
    return;
  }
  b.vy -= gravity(g.count) * TICK;
  b.x += b.vx * TICK; b.y += b.vy * TICK;
  if (Math.abs(b.x) > WALL) { b.x = Math.sign(b.x) * WALL; b.vx *= -BOUNCE; g.events.push({ type: 'wall', x: b.x, y: b.y }); }
  if (g.pending && (g.t >= g.pending.at - 1e-9 || b.y <= R)) touch(g);
  else if (b.y <= R) { g.events.push({ type: 'drop', x: b.x, vx: b.vx, vy: b.vy }); b.y = R; b.vx = b.vy = 0; g.phase = 'over'; }
  // 선수: 공 밑으로 가는 스프링. 늦게 따라가는 만큼 공이 몸 가운데에서 벗어난다
  const lim = WALL - 0.05;
  g.pv += (FOLLOW.k * (Math.max(-lim, Math.min(lim, b.x)) - g.px) - FOLLOW.d * g.pv) * TICK;
  g.pv = Math.max(-FOLLOW.max, Math.min(FOLLOW.max, g.pv));
  g.px += g.pv * TICK;
}

// 쌓인 사건을 꺼내고 비운다
export function drain(g) {
  return g.events.splice(0);
}
