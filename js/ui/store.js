// 기기에 남기는 것: 최고 기록, 고른 선수와 유니폼, 소리.
// 저장소가 막힌 브라우저(사생활 보호 모드 등)에서는 저장 없이 그 자리에서만 쓴다.
import { START_PLAYER, byNo } from '../data/players.js';
import { KITS, GK_KITS } from '../data/kits.js';

const KEY = 'uhd-lifting';
const has = (list, id) => list.some(k => k.id === id);

// 읽어 온 값에서 쓸 수 있는 것만 남기고 나머지는 기본값으로 채운다
function clean(v) {
  const s = v && typeof v === 'object' ? v : {};
  return {
    best: Number.isFinite(s.best) && s.best > 0 ? Math.floor(s.best) : 0,
    player: byNo(s.player) ? s.player : START_PLAYER,
    kit: has(KITS, s.kit) ? s.kit : KITS[0].id,
    gkKit: has(GK_KITS, s.gkKit) ? s.gkKit : GK_KITS[0].id,
    sound: typeof s.sound === 'boolean' ? s.sound : true,
  };
}

export function createStore(storage) {
  let state;
  try { state = clean(JSON.parse(storage.getItem(KEY))); } catch { state = clean(null); }
  const set = patch => {
    state = clean({ ...state, ...patch });
    try { storage.setItem(KEY, JSON.stringify(state)); } catch { /* 저장하지 못해도 이번 방문에는 쓴다 */ }
  };
  // 골키퍼는 골키퍼 유니폼, 나머지는 필드 유니폼을 입는다
  const listOf = player => (player.pos === 'GK' ? GK_KITS : KITS);
  return {
    get state() { return state; },
    set, listOf,
    kitOf: player => listOf(player).find(k => k.id === (player.pos === 'GK' ? state.gkKit : state.kit)),
    wear(player, id) { if (has(listOf(player), id)) set(player.pos === 'GK' ? { gkKit: id } : { kit: id }); },
  };
}
