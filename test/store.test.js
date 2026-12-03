import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createStore } from '../js/ui/store.js';
import { PLAYERS, START_PLAYER, byNo } from '../js/data/players.js';
import { KITS, GK_KITS, kitById } from '../js/data/kits.js';

const memory = (init = {}) => { const m = new Map(Object.entries(init)); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), m }; };

test('처음에는 기본값이고, 바꾼 값은 다시 열어도 남는다', () => {
  const box = memory(), s = createStore(box);
  assert.deepEqual(s.state, { best: 0, player: START_PLAYER, kit: 'home', gkKit: 'gk26h', sound: true });
  s.set({ best: 47, player: 21, kit: 'retro', sound: false });
  assert.deepEqual(createStore(box).state, { best: 47, player: 21, kit: 'retro', gkKit: 'gk26h', sound: false });
});

test('깨졌거나 없는 값은 기본값으로 돌아간다', () => {
  assert.equal(createStore(memory({ 'uhd-lifting': '{깨짐' })).state.best, 0);
  const s = createStore(memory({ 'uhd-lifting': JSON.stringify({ best: -3, player: 999, kit: 'gk26h', gkKit: 'home', sound: 'yes' }) })).state;
  assert.deepEqual(s, { best: 0, player: START_PLAYER, kit: 'home', gkKit: 'gk26h', sound: true });
  assert.equal(createStore(memory({ 'uhd-lifting': JSON.stringify({ best: 12.7 }) })).state.best, 12);
});

test('저장소가 막혀 있어도 그 자리에서는 그대로 쓴다', () => {
  const broken = { getItem() { throw new Error('막힘'); }, setItem() { throw new Error('막힘'); } };
  const s = createStore(broken);
  s.set({ best: 9 });
  assert.equal(s.state.best, 9);
  assert.equal(createStore(undefined).state.player, START_PLAYER);
});

test('입을 유니폼은 선수 자리에 따라 필드 것과 골키퍼 것으로 갈린다', () => {
  const s = createStore(memory());
  assert.equal(s.kitOf(byNo(10)).id, 'home');
  assert.equal(s.kitOf(byNo(21)).id, 'gk26h');
  s.wear(byNo(21), 'gk25a'); s.wear(byNo(10), 'third');
  assert.deepEqual([s.state.kit, s.state.gkKit], ['third', 'gk25a']);
  s.wear(byNo(10), 'gk25a');   // 필드 선수에게 골키퍼 옷은 입히지 않는다
  assert.equal(s.state.kit, 'third');
});

test('선수마다 얼굴 사진과 카드 사진이 있고 유니폼 이름은 겹치지 않는다', () => {
  assert.equal(PLAYERS.length, 33);
  for (const p of PLAYERS) for (const f of [`img/head/${p.no}.png`, `img/card/${p.no}.jpg`]) assert.ok(fs.existsSync(new URL(`../${f}`, import.meta.url)), f);
  const ids = [...KITS, ...GK_KITS].map(k => k.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(kitById('home') && kitById('gk26h'));
});
