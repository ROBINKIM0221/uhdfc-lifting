// 게임을 엮는 곳: 규칙을 고정 틱으로 돌리고, 사건을 선수 움직임·장면·소리·화면에 나눠 준다.
import { TICK, R, WALL, createGame, start, tap, step, drain } from './sim/lifting.js';
import { botStep } from './sim/bot.js';
import { byNo } from './data/players.js';
import { createScene } from './render/scene.js';
import { loadPlayer } from './render/player-model.js';
import { createLifter } from './render/lifter.js';
import { createSound, soundOf } from './ui/sound.js';
import { createStore } from './ui/store.js';
import { createScreens } from './ui/screens.js';
import { makeShareFile, sendShare } from './ui/share.js';

// 점검용 주소: ?debug=1 이면 window.__game 을 내놓고, &auto=1 은 자동으로 누르며(&stop=개수 에서 그만 누른다), &seed= 로 같은 판을 다시 돈다
const q = new URLSearchParams(location.search), debug = q.has('debug'), auto = debug && q.has('auto');
const WANTS = [0.5, 0.9, 1.25, 1.5, 1.8, 0.7];   // 자동으로 누를 때 돌려 쓰는 높이
const stopAt = Number(q.get('stop') || Infinity);
const canvas = document.getElementById('game'), ui = document.getElementById('ui');
let storage;
try { storage = window.localStorage; } catch { /* 저장소를 못 쓰는 브라우저 */ }
const store = createStore(storage), sound = createSound();
if (!store.state.sound) sound.setOn(false);

let scene, lifter, game;
let mode = 'load', paused = false, best = store.state.best, passed = false, timer = 0;
let dead = null;   // 떨어뜨린 뒤 화면에서만 튀다 멎는 공. 규칙의 공은 닿은 자리에서 멈춘다
const player = () => byNo(store.state.player);

const screens = createScreens(ui, {
  store,
  on: {
    start: play, again: play, home: goHome,
    resume() { paused = false; screens.show('play'); },
    sound() { store.set({ sound: !store.state.sound }); sound.setOn(store.state.sound); },
    player(no) { store.set({ player: no }); dress(); fresh(); },
    kit(id) { store.wear(player(), id); dress(); },
    share() { makeShareFile({ count: game.count, player: player() }).then(sendShare).catch(() => {}); },
    reload() { location.reload(); },
  },
});

function dress() {
  const p = player();
  lifter.dress({ player: p, kit: store.kitOf(p) });
}
// 새 판: 공은 발 앞에 놓여 있고 아직 시작하지 않았다
function fresh() {
  game = createGame({ seed: debug && q.has('seed') ? Number(q.get('seed')) : (Math.random() * 2 ** 32) >>> 0, tall: lifter.body.tall });
  lifter.reset();
  passed = false; dead = null;
}
function goHome() {
  clearTimeout(timer);
  mode = 'home'; paused = false;
  fresh();
  scene.frame('home');
  screens.clearConfetti();
  screens.home();
}
function play() {
  clearTimeout(timer);
  sound.unlock();
  mode = 'play'; paused = false;
  fresh();
  scene.frame('play');
  screens.clearConfetti();
  screens.play(best);
  // 카메라가 내려온 뒤에 공을 띄운다
  timer = setTimeout(() => { start(game); lifter.onStart(); }, 450);
}
function over() {
  mode = 'over';
  const count = game.count, isBest = count > best;
  if (isBest) { best = count; store.set({ best }); }
  timer = setTimeout(() => {
    scene.frame('over');
    screens.result({ count, best, isBest, parts: game.parts });
    if (isBest) { lifter.cheer(); sound.play('cheer'); }
  }, 900);
}

function onEvent(e) {
  if (e.type === 'tap') lifter.onTap(e);
  else if (e.type === 'start') { sound.play('foot'); scene.spin(0); }
  else if (e.type === 'touch') {
    lifter.onTouch(e);
    scene.ring(e.x, e.y, lifter.ballZ);
    scene.spin(game.ball.vx);
    sound.play(soundOf(e.part));
    screens.setCount(e.n);
    if (!passed && best > 0 && e.n > best) { passed = true; sound.play('best'); screens.flash('새 기록', true); }
    else if (e.n % 10 === 0) sound.play('ten');
  } else if (e.type === 'drop') { dead = { x: e.x, y: R, vx: e.vx * 0.5, vy: -e.vy * 0.42 }; sound.play('drop'); over(); }
}

let last = 0, acc = 0;
const slow = { n: 0, sum: 0 };
function frame(ts) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, Math.max(0, (ts - last) / 1000));
  last = ts;
  if (!paused) {
    // 탭이 가려졌다 돌아온 긴 공백은 여덟 틱에서 자른다: 공이 한 번에 멀리 가지 않는다
    acc = Math.min(acc + dt, TICK * 8);
    while (acc >= TICK) {
      acc -= TICK;
      if (auto && mode === 'play' && game.count < stopAt) botStep(game, WANTS[game.count % WANTS.length]);
      step(game);
      for (const e of drain(game)) onEvent(e);
    }
    if (dead) {
      dead.vy -= 9.8 * dt; dead.x = Math.max(-WALL, Math.min(WALL, dead.x + dead.vx * dt)); dead.y += dead.vy * dt;
      if (dead.y < R) { dead.y = R; dead.vy = dead.vy < -0.7 ? -dead.vy * 0.5 : 0; dead.vx *= 0.7; }
    }
    lifter.update(dt, { px: game.px, pv: game.pv, ball: dead || game.ball, phase: game.phase, tall: game.tall, alt: game.alt });
    // 느린 기기에서는 그리는 점의 수를 줄인다: 처음 2초를 지난 뒤 90장의 평균이 초당 42장에 못 미치면 한 단계 내린다
    if (ts > 2000 && dt > 0 && (slow.n++, slow.sum += dt, slow.n >= 90)) { if (slow.sum / slow.n > 1 / 42) scene.slower(); slow.n = slow.sum = 0; }
  }
  const b = dead || game.ball;
  scene.setBall(b.x, b.y, lifter.ballZ, paused ? 0 : dt);
  if (mode === 'play') { const s = scene.toScreen(b.x, b.y, lifter.ballZ); screens.arrow(s.y < -8 ? s.x : null); }
  scene.render(dt);
}

canvas.addEventListener('pointerdown', e => {
  sound.unlock();
  if (mode !== 'play' || paused) return;
  const w = scene.toWorld(e.clientX, e.clientY, lifter.ballZ), result = w ? tap(game, w.x, w.y) : 'far';
  screens.ripple(e.clientX, e.clientY, result === 'hit');
  if (result === 'high') screens.flash('아직 높아요');
});
// 가려지면 멈춘다. 돌아와서 직접 눌러야 이어진다
document.addEventListener('visibilitychange', () => {
  if (document.hidden && mode === 'play' && game.phase === 'play') { paused = true; screens.show('pause'); }
});
window.addEventListener('resize', () => scene && scene.resize());

(async () => {
  try {
    scene = createScene(canvas);
    scene.resize();
    lifter = createLifter(await loadPlayer());
    scene.scene.add(lifter.group);
    dress();
    goHome();
    if (debug) window.__game = { get game() { return game; }, get mode() { return mode; }, scene, lifter, play, tapBall: (dx = 0) => tap(game, game.ball.x + dx, game.ball.y) };
    window.ready = true;
    requestAnimationFrame(t => { last = t; requestAnimationFrame(frame); });
  } catch (e) {
    console.error(e);
    screens.fail('게임을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.');
  }
})();
