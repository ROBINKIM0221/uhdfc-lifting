import test from 'node:test';
import assert from 'node:assert/strict';
import { TICK, R, WALL, DELAY, PARTS, createGame, start, tap, step, drain, partAt, level, hitRadius, reachTop } from '../js/sim/lifting.js';
import { botStep } from '../js/sim/bot.js';

const run = (g, sec) => { for (let i = 0; i < Math.round(sec / TICK); i++) step(g); };
// 공이 떠서 내려오기 시작할 때까지 돌린 판
function falling(seed = 1) {
  const g = createGame({ seed });
  start(g);
  for (let i = 0; i < 2000 && !(g.phase === 'play' && g.ball.vy < 0); i++) step(g);
  drain(g);
  return g;
}

test('부위는 닿는 높이와 몸 가운데에서 벗어난 거리로 정해진다', () => {
  const at = (y, off, tall = 1) => partAt(y, off, tall, 1).part;
  assert.equal(at(1.7, 0), 'head');
  assert.equal(at(1.55, 0.02), 'head');
  assert.equal(at(1.45, 0.02), 'chest');
  assert.equal(at(1.45, 0.12), 'shoulder');
  assert.equal(at(1.2, 0.2), 'chest');
  assert.equal(at(0.8, 0.1), 'knee');
  assert.equal(at(0.4, 0.03), 'inside');
  assert.equal(at(0.4, 0.15), 'instep');
  assert.equal(at(0.4, 0.35), 'outside');
  assert.equal(at(0.15, 0.1), 'toe');
  // 키가 큰 선수는 같은 높이의 공을 더 아래 부위로 받는다
  assert.equal(at(1.15, 0), 'chest');
  assert.equal(at(1.15, 0, 1.1), 'knee');
  assert.equal(at(1.4, 0.12, 1.1), 'chest');
});

test('옆으로 벗어난 공은 그쪽 다리와 어깨로 받고, 한가운데 공은 발을 번갈아 쓴다', () => {
  assert.equal(partAt(0.8, 0.1, 1, 1).side, 1);
  assert.equal(partAt(0.8, -0.1, 1, 1).side, -1);
  assert.equal(partAt(1.45, -0.2, 1, 1).side, -1);
  assert.equal(partAt(0.4, 0.01, 1, 1).side, 1);
  assert.equal(partAt(0.4, 0.01, 1, -1).side, -1);
});

test('시작하면 공이 떠오르고 그 한 번은 세지 않는다', () => {
  const g = createGame({ seed: 3 });
  assert.equal(g.phase, 'ready');
  assert.equal(tap(g, g.ball.x, g.ball.y), 'idle');
  start(g);
  run(g, 0.3);
  assert.equal(g.phase, 'play');
  assert.ok(g.ball.y > 0.3 && g.ball.vy > 0);
  assert.equal(g.count, 0);
  assert.deepEqual(drain(g).map(e => e.type), ['start']);
});

test('내려오는 공을 누르면 0.05초 뒤에 떠오르고 하나를 센다', () => {
  const g = falling();
  while (g.ball.y > 0.9) step(g);
  assert.equal(tap(g, g.ball.x, g.ball.y), 'hit');
  const tapped = drain(g);
  assert.equal(tapped[0].type, 'tap');
  assert.equal(g.count, 0);
  run(g, DELAY + TICK);
  const [touch] = drain(g).filter(e => e.type === 'touch');
  assert.equal(touch.n, 1);
  assert.equal(touch.part, tapped[0].part);
  assert.equal(g.count, 1);
  assert.equal(g.parts[touch.part], 1);
  assert.ok(g.ball.vy > 2);
});

test('공에서 먼 곳, 올라가는 공, 손이 안 닿는 높이는 눌러도 소용없다', () => {
  const g = falling();
  assert.equal(tap(g, g.ball.x + 0.5, g.ball.y), 'far');
  g.ball.y = reachTop(1) + 0.1; g.ball.vy = -1;
  assert.equal(tap(g, g.ball.x, g.ball.y), 'high');
  g.ball.y = 1; g.ball.vy = 3;
  assert.equal(tap(g, g.ball.x, g.ball.y), 'rising');
  assert.equal(g.count, 0);
  assert.equal(g.pending, null);
});

test('동시에 두 번 눌러도 한 번만 센다', () => {
  const g = falling();
  while (g.ball.y > 0.9) step(g);
  assert.equal(tap(g, g.ball.x, g.ball.y), 'hit');
  assert.equal(tap(g, g.ball.x, g.ball.y), 'busy');
  run(g, 0.2);
  assert.equal(g.count, 1);
});

test('가운데를 누르면 곧게, 왼쪽을 누르면 오른쪽으로 간다', () => {
  const vx = dx => {
    const g = falling(5);
    while (g.ball.y > 0.9) step(g);
    tap(g, g.ball.x + dx, g.ball.y);
    run(g, DELAY + TICK);
    return g.ball.vx;
  };
  assert.ok(Math.abs(vx(0)) < 0.2);
  assert.ok(vx(-0.2) > 0.5);
  assert.ok(vx(0.2) < -0.5);
});

test('벽에 닿으면 튕겨 돌아온다', () => {
  const g = falling();
  g.ball.x = WALL - 0.01; g.ball.vx = 2; g.ball.y = 2;
  run(g, 0.05);
  assert.ok(g.ball.vx < 0);
  assert.ok(g.ball.x <= WALL);
  assert.ok(drain(g).some(e => e.type === 'wall'));
});

test('땅에 닿으면 끝나고 더는 움직이지 않는다', () => {
  const g = falling();
  run(g, 3);
  assert.equal(g.phase, 'over');
  const drops = drain(g).filter(e => e.type === 'drop');
  assert.equal(drops.length, 1);
  assert.ok(drops[0].vy < -1, '땅에 닿을 때의 빠르기를 알려 준다');
  const y = g.ball.y;
  assert.ok(Math.abs(y - R) < 1e-9);
  assert.equal(tap(g, g.ball.x, g.ball.y), 'idle');
  run(g, 0.5);
  assert.equal(g.ball.y, y);
});

test('닿기 직전에 땅에 닿을 공은 발끝으로 살린다', () => {
  const g = falling();
  g.ball.y = R + 0.08; g.ball.vy = -4;
  assert.equal(tap(g, g.ball.x, g.ball.y), 'hit');
  run(g, 0.1);
  assert.equal(g.phase, 'play');
  assert.equal(g.parts.toe, 1);
});

test('선수는 공 밑을 따라가고 벽 밖으로 나가지 않는다', () => {
  const g = falling();
  g.ball.x = 0.8; g.ball.vx = 0; g.ball.y = 3; g.ball.vy = 0;
  run(g, 0.6);
  assert.ok(Math.abs(g.px - 0.8) < 0.1, `px ${g.px}`);
  g.ball.x = WALL; g.ball.y = 3; g.ball.vy = 0;
  run(g, 0.6);
  assert.ok(g.px <= WALL);
});

test('개수가 늘수록 어려워진다', () => {
  assert.equal(level(0), 0);
  assert.equal(level(150), 1);
  assert.equal(level(999), 1);
  assert.ok(Math.abs(hitRadius(0) - 0.3) < 1e-9);
  assert.ok(Math.abs(hitRadius(150) - 0.2) < 1e-9);
  for (let n = 1; n <= 150; n++) assert.ok(hitRadius(n) <= hitRadius(n - 1));
});

test('같은 씨앗과 같은 입력이면 결과가 같고, 자동으로 누르면 서른 개를 넘긴다', () => {
  const play = seed => {
    const g = createGame({ seed });
    start(g);
    for (let i = 0; i < 120 * 60 && g.phase !== 'over'; i++) { botStep(g); step(g); }
    g.events.length = 0;
    return g;
  };
  const a = play(11), b = play(11);
  assert.deepEqual(a, b);
  assert.ok(a.count >= 30, `개수 ${a.count}`);
  assert.equal(Object.values(a.parts).reduce((x, y) => x + y, 0), a.count);
  assert.deepEqual(Object.keys(a.parts), PARTS);
});

test('여덟 부위 모두 그 자리의 공을 누르면 그 부위로 받는다', () => {
  // [부위, 닿을 높이, 몸 가운데에서 벗어난 거리]
  const spots = [['head', 1.8, 0], ['shoulder', 1.5, 0.15], ['chest', 1.25, 0.02], ['knee', 0.85, 0.1], ['instep', 0.4, 0.15], ['inside', 0.4, 0.02], ['outside', 0.4, 0.4], ['toe', 0.14, 0.1]];
  assert.deepEqual(spots.map(s => s[0]), PARTS);
  for (const [part, y, off] of spots) {
    const g = falling();
    Object.assign(g.ball, { x: g.px + off, y: y + 0.05, vx: 0, vy: -1 });
    assert.equal(tap(g, g.ball.x, g.ball.y), 'hit');
    run(g, DELAY + TICK);
    assert.equal(g.parts[part], 1, part);
  }
});
